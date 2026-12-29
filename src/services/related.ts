import type { CardState } from "../domain/card.ts";
import type { TaskState } from "../domain/task.ts";
import {
  blockCycleReason,
  listBlocked,
  listBlockers,
  listOpenBlocked,
} from "../store/db/blocks.ts";
import { type CardRow, getRowById, listCards } from "../store/db/cards.ts";
import { getObjectId, listLinks } from "../store/db/links.ts";
import { getTaskById, listTasks, type TaskRow } from "../store/db/tasks.ts";
import { cardPaths, taskPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { readTask } from "../store/schemas/task.ts";
import { blockCard, linkCard, unblockCard, unlinkCard } from "./cards.ts";
import type { Ctx } from "./context.ts";
import { blockTask, linkTask, startedDependents, unblockTask, unlinkTask } from "./tasks.ts";

// 一张卡片或一个 Task 的依赖和关联: 现在有哪些, 能加哪些, 一次改几条

/** 描述一张卡片或一个 Task 的编号、标题和状态 */
export type ObjectBrief = { id: string; title: string } & (
  | { kind: "card"; state: CardState }
  | { kind: "task"; state: TaskState }
);

/** 描述改的是依赖还是关联 */
export type RelationKind = "blockedBy" | "links";

/** 描述有依赖、关联的对象 */
export type RelationOwner = { kind: "card" | "task"; id: string };

function cardObject({ root }: Ctx, { id, state }: CardRow): ObjectBrief {
  return { kind: "card", id, title: readCard(cardPaths(root, id).json).title, state };
}

function taskObject({ root }: Ctx, { id, card_id, state }: TaskRow): ObjectBrief {
  return { kind: "task", id, title: readTask(taskPaths(root, card_id, id).json).title, state };
}

/** 按编号取一张卡片或一个 Task 的标题和状态 */
function objectOf(ctx: Ctx, id: string): ObjectBrief {
  return id.startsWith("T")
    ? taskObject(ctx, getTaskById(ctx.db, id))
    : cardObject(ctx, getRowById(ctx.db, id));
}

/** 列出全部卡片和 Task, 新加的在前 */
export function listObjects(ctx: Ctx): ObjectBrief[] {
  const cards = listCards(ctx.db).map((row) => ({ row, object: cardObject(ctx, row) }));
  const tasks = listTasks(ctx.db).map((row) => ({ row, object: taskObject(ctx, row) }));
  return [...cards, ...tasks]
    .toReversed()
    .toSorted((a, b) => b.row.created_at.localeCompare(a.row.created_at))
    .map(({ object }) => object);
}

/** 列出能给一个对象加成依赖或关联的, blocked 是不能加的原因 */
export function listCandidates(
  ctx: Ctx,
  ref: string,
  kind: RelationKind,
): (ObjectBrief & { blocked?: string })[] {
  const id = getObjectId(ctx.db, ref);
  const others = listObjects(ctx).filter((object) => object.id !== id);
  switch (kind) {
    case "blockedBy":
      return others.map((object) => ({
        ...object,
        blocked: blockCycleReason(ctx.db, id, object.id),
      }));
    case "links":
      return others;
  }
}

/** 列出一个对象现在的依赖或关联的编号, 对象不存在就抛错 */
export function relatedIds({ db }: Ctx, ref: string, kind: RelationKind): string[] {
  const id = getObjectId(db, ref);
  switch (kind) {
    case "blockedBy":
      return listBlockers(db, id);
    case "links":
      return listLinks(db, id);
  }
}

/** 列出一个对象现在的依赖或关联, 带上标题和状态 */
export function listRelated(ctx: Ctx, id: string, kind: RelationKind): ObjectBrief[] {
  return relatedIds(ctx, id, kind).map((each) => objectOf(ctx, each));
}

/** 列出直接依赖一个对象的卡片和 Task */
export function listDependents(ctx: Ctx, ref: string): ObjectBrief[] {
  return listBlocked(ctx.db, getObjectId(ctx.db, ref)).map((id) => objectOf(ctx, id));
}

/** 列出直接依赖一个对象、还没结束的卡片和 Task */
export function listOpenDependents(ctx: Ctx, ref: string): ObjectBrief[] {
  return listOpenBlocked(ctx.db, getObjectId(ctx.db, ref)).map((id) => objectOf(ctx, id));
}

/** 列出直接依赖一个对象、已经开工的卡片和 Task */
export function listStartedDependents(ctx: Ctx, ref: string): ObjectBrief[] {
  return startedDependents(ctx.db, getObjectId(ctx.db, ref)).map(({ id }) => objectOf(ctx, id));
}

/** 描述废弃一张卡片会牵连的 */
export type DropImpact = {
  /** 一起废弃的 Task */
  tasks: ObjectBrief[];
  /** 直接依赖它、还没结束的卡片和 Task */
  dependents: ObjectBrief[];
};

/** 列出废弃一张卡片会牵连的 Task 和依赖它的 */
export function dropImpact(ctx: Ctx, cardId: string): DropImpact {
  const { id } = getRowById(ctx.db, cardId);
  return {
    tasks: listTasks(ctx.db, { cardId: id, state: "todo" }).map((row) => taskObject(ctx, row)),
    dependents: listOpenDependents(ctx, id),
  };
}

/** 返回加一条、删一条要调的函数 */
function relationEdits(owner: RelationOwner["kind"], kind: RelationKind) {
  switch (kind) {
    case "blockedBy":
      return owner === "card"
        ? { add: blockCard, remove: unblockCard }
        : { add: blockTask, remove: unblockTask };
    case "links":
      return owner === "card"
        ? { add: linkCard, remove: unlinkCard }
        : { add: linkTask, remove: unlinkTask };
  }
}

/** 把一个对象的依赖或关联改成 ids 这几个, 有一个加不上就一个都不改 */
export function changeRelated(
  ctx: Ctx,
  owner: RelationOwner,
  kind: RelationKind,
  ids: string[],
): void {
  const { add, remove } = relationEdits(owner.kind, kind);
  ctx.db
    .transaction(() => {
      const now = relatedIds(ctx, owner.id, kind);
      for (const id of now) if (!ids.includes(id)) remove(ctx, owner.id, id);
      for (const id of ids) if (!now.includes(id)) add(ctx, owner.id, id);
    })
    .immediate();
}
