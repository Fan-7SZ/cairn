import {
  assignCard,
  type CardView,
  cardAccess,
  commitBackCard,
  commitPick,
  delayCard,
  devCard,
  dropCard,
  finishCard,
  finishCardDirectly,
  type PickTarget,
  prepareBackCard,
  preparePick,
  readyCard,
  refineCard,
  validateCard,
} from "#core/services/cards.ts";
import type { Ctx } from "#core/services/context.ts";
import { epicHeads } from "#core/services/epics.ts";
import { listDependents, listRelated } from "#core/services/related.ts";
import { addTask, delayedCardIds, shownAssignment, taskFlag } from "#core/services/tasks.ts";
import { type Changed, type Done, runIfUnchanged, type Seen } from "#core/services/unchanged.ts";
import type { CardRequest } from "./card-request.ts";
import type { CardVersion } from "./components/state-properties.tsx";
import { writePicked } from "./edit.server.ts";
import { linkedFiles, listMaterials } from "./load.server.ts";

// 读出一张卡片要显示的内容; 在卡片页上做一步操作: 调对应的用例

/** 返回卡片归在哪: 版本带上编号和显示的文字 */
function versionOf({ row, version }: CardView): CardVersion {
  if (row.product_bound === 1) return "product";
  return row.version && version ? { id: row.version, label: version } : null;
}

/** 读出一张卡片显示在哪都要的内容, detail 是它的详情 */
export function cardContent(ctx: Ctx, detail: CardView) {
  const { row, card, epic, tasks, titleOf } = detail;
  return {
    id: row.id,
    type: row.type,
    state: row.state,
    delayed: delayedCardIds(ctx).has(row.id),
    assignment: row.assignee === null ? null : { assignee: row.assignee, result: row.check_result },
    version: versionOf(detail),
    title: card.title,
    description: card.description ?? "",
    materials: listMaterials(card.materials ?? []),
    acceptance: card.acceptance ?? [],
    files: linkedFiles({ items: card.acceptance }),
    tasks: tasks.map((task) => ({
      id: task.id,
      title: titleOf(task.id) ?? "",
      state: task.state,
      flag: taskFlag(ctx, task.id),
      assignment: shownAssignment(task),
    })),
    epic,
    epics: epicHeads(ctx.db).map(({ id, name }) => ({ id, name })),
    blockedBy: listRelated(ctx, row.id, "blockedBy"),
    dependents: listDependents(ctx, row.id),
    links: listRelated(ctx, row.id, "links"),
    access: cardAccess(row),
  };
}

/** 返回挑之前按哪个去处检查, 新建的没有版本要检查 */
function pickCheck(target: PickTarget): Parameters<typeof preparePick>[2] {
  switch (target.kind) {
    case "existing":
      return { in: target.id };
    case "product":
      return { product: true };
    case "new":
      return {};
  }
}

/** 执行一次提交, id 是卡片编号 */
export function applyCardRequest(
  ctx: Ctx,
  id: string,
  request: CardRequest,
): Done<unknown> | Changed<Seen> {
  switch (request.what) {
    case "addTask": {
      const { title, description } = request.task;
      const added = addTask(ctx, id, {
        title: title.trim(),
        desc: description.trim() || undefined,
        link: [],
        blockedBy: [],
      });
      return { kind: "done", value: added.id };
    }
    case "refine":
      return runIfUnchanged(ctx, "card", id, request.seen, () => refineCard(ctx, id));
    case "ready":
      return runIfUnchanged(ctx, "card", id, request.seen, () => readyCard(ctx, id));
    case "pick": {
      const { seen, target } = request;
      return runIfUnchanged(
        ctx,
        "card",
        id,
        seen,
        () => commitPick(ctx, preparePick(ctx, id, pickCheck(target)).row, target).move,
      );
    }
    case "dev":
      return runIfUnchanged(ctx, "card", id, request.seen, () => devCard(ctx, id).move);
    case "validate":
      return runIfUnchanged(ctx, "card", id, request.seen, () => validateCard(ctx, id).move);
    case "check": {
      const { seen, result } = request;
      return runIfUnchanged(ctx, "card", id, seen, () =>
        assignCard(ctx, id, { assignee: "user", result }),
      );
    }
    case "finish": {
      const message = request.conclusion.trim();
      return runIfUnchanged(
        ctx,
        "card",
        id,
        request.seen,
        () => finishCard(ctx, id, { message }).move,
      );
    }
    case "finishDirectly": {
      const message = request.conclusion.trim();
      return runIfUnchanged(ctx, "card", id, request.seen, () =>
        finishCardDirectly(ctx, id, message),
      );
    }
    case "back": {
      const { seen, to, reason } = request;
      return runIfUnchanged(ctx, "card", id, seen, () =>
        commitBackCard(ctx, prepareBackCard(ctx, id, to).row, to, reason.trim()),
      );
    }
    case "delay": {
      const message = request.reason.trim();
      return runIfUnchanged(ctx, "card", id, request.seen, () => delayCard(ctx, id, message).move);
    }
    case "drop": {
      const { seen, drop } = request;
      const reason =
        "duplicateOf" in drop ? { dup: drop.duplicateOf } : { message: drop.reason.trim() };
      return runIfUnchanged(ctx, "card", id, seen, () =>
        writePicked(() => dropCard(ctx, id, reason).move),
      );
    }
  }
}
