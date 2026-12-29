import { existsSync, rmSync } from "node:fs";
import type { Assignment } from "../domain/assignee.ts";
import {
  type BackOption,
  type CardState,
  type CardType,
  cardBackOptions,
  IN_VERSION,
  OUT_OF_VERSION,
  TERMINAL_STATES,
} from "../domain/card.ts";
import {
  applyItemChange,
  type Item,
  type ItemChange,
  type ItemList,
  withOptional,
} from "../domain/items.ts";
import {
  applyMaterialChange,
  type Material,
  type MaterialChange,
  type MaterialList,
} from "../domain/materials.ts";
import { TASK_TERMINAL_STATES, type TaskFlag, type TaskState } from "../domain/task.ts";
import {
  fitsType,
  type PickOption,
  pickOptions,
  type VersionType,
  versionLabel,
} from "../domain/version.ts";
import { listCheckRecords, nextCheckRecord } from "../store/check-records.ts";
import { createCard } from "../store/create.ts";
import { type DependencyNode, dependencyTree, listOpenBlockers } from "../store/db/blocks.ts";
import {
  type CardRow,
  getRowById,
  rmCard,
  updateCardAssignment,
  updateCardConfirmedOn,
  updateCardDupOf,
  updateCardLocked,
  updateCardProductBound,
  updateCardState,
  updateCardVersion,
} from "../store/db/cards.ts";
import type { Db } from "../store/db/db.ts";
import { findEpic } from "../store/db/epics.ts";
import { addFlag, flagsOf, removeFlag } from "../store/db/flags.ts";
import { type HistoryRow, insertHistory, listHistory } from "../store/db/history.ts";
import { normalizeId } from "../store/db/ids.ts";
import { listLinks } from "../store/db/links.ts";
import {
  clearAgentAssignments,
  listTasks,
  type TaskRow,
  updateTaskState,
} from "../store/db/tasks.ts";
import { findVersion, updateVersionAssignment } from "../store/db/versions.ts";
import { cardPaths, taskPaths } from "../store/paths.ts";
import { type Card, readCard, writeCard } from "../store/schemas/card.ts";
import { t } from "../utils/i18n.ts";
import {
  cardVersion,
  type EndedOf,
  endedLookup,
  type TitleOf,
  titleLookup,
  treeIds,
} from "./briefs.ts";
import type { Ctx, EditAccess, EditTarget } from "./context.ts";
import { addEpic, commitEpic, type EpicPlan } from "./epics.ts";
import { RefusedError } from "./errors.ts";
import {
  type AddedRelations,
  addBlocker,
  addLinkTarget,
  createWithRelations,
  type RelationInput,
  type Released,
  releasedBy,
  removeBlocker,
  removeLinkTarget,
} from "./relations.ts";
import type { TaskMove } from "./tasks.ts";
import { createNewVersion, pickVersions, requireAcceptsCards } from "./versions.ts";

// 卡片的用例: 加、看、流转、编辑、关系

/** 描述卡片的一次状态变化 */
export type CardMove = { id: string; from: CardState; to: CardState };

/** 判断卡片的内容现在能改到哪一步 */
export function cardAccess({ locked, state }: CardRow): EditAccess {
  if (locked === 1) return { can: "none", lock: "locked" };
  if (state === "done" || state === "dropped") return { can: "add", lock: state };
  return { can: "all" };
}

/** 按编号取卡片的行, 不存在或封存了就抛错 */
function getUnlocked(db: Db, id: string): CardRow {
  const row = getRowById(db, id);
  if (cardAccess(row).can === "none") throw new Error(t("card.locked", { id: row.id }));
  return row;
}

/** 按编号取卡片的行, 不存在、封存或已结束就抛错 */
export function getEditable(db: Db, id: string): CardRow {
  const row = getUnlocked(db, id);
  if (cardAccess(row).can !== "all") {
    throw new RefusedError({
      kind: "onlyMaterialAdd",
      label: "Card",
      id: row.id,
      state: row.state,
    });
  }
  return row;
}

/** 列出要先检查状态的卡片操作 */
type CardAction = "refine" | "ready" | "pick" | "dev" | "validate" | "assign" | "finish" | "delay";

/** 拼出状态不对、做不了这个操作的报错 */
function cannotText(action: CardAction, values: { id: string; state: string; allowed: string }) {
  switch (action) {
    case "refine":
      return t("card.cannot.refine", values);
    case "ready":
      return t("card.cannot.ready", values);
    case "pick":
      return t("card.cannot.pick", values);
    case "dev":
      return t("card.cannot.dev", values);
    case "validate":
      return t("card.cannot.validate", values);
    case "assign":
      return t("card.cannot.assign", values);
    case "finish":
      return t("card.cannot.finish", values);
    case "delay":
      return t("card.cannot.delay", values);
  }
}

/** 检查卡片现在的状态是允许的起点之一, 不是就抛错 */
function requireState(row: CardRow, allowed: readonly CardState[], action: CardAction): void {
  if (!allowed.includes(row.state)) {
    throw new Error(
      cannotText(action, { id: row.id, state: row.state, allowed: allowed.join(" | ") }),
    );
  }
}

/** 修改卡片的状态并记一条 history, 清掉谁在核的标记 */
function move(db: Db, row: CardRow, to: CardState, message?: string): CardMove {
  updateCardState(db, row.id, to);
  updateCardAssignment(db, row.id, null);
  insertHistory(db, { kind: "card", objectId: row.id, from: row.state, to, message });
  return { id: row.id, from: row.state, to };
}

/** 描述卡片下一个 Task 的编号和状态 */
export type TaskProgress = { id: string; state: TaskState };

/** 描述卡片进入开发还差什么 */
export type DevGaps = {
  /** 没有没废弃的 Task */
  noTasks: boolean;
  /** 没有交接单的 Task */
  noHandoff: string[];
  /** 挡着它、还没结束的卡片和 Task */
  blockedBy: string[];
};

/** 查出卡片进入开发还差什么 */
function devGaps({ db, root }: Ctx, cardId: string): DevGaps {
  const tasks = listTasks(db, { cardId }).filter((t) => t.state !== "dropped");
  return {
    noTasks: tasks.length === 0,
    noHandoff: tasks
      .filter((t) => !existsSync(taskPaths(root, cardId, t.id).handoff))
      .map((t) => t.id),
    blockedBy: listOpenBlockers(db, cardId),
  };
}

/** 列出卡片下还没结束的 Task */
export function openTasks(db: Db, cardId: string): TaskProgress[] {
  return listTasks(db, { cardId })
    .filter((t) => !TASK_TERMINAL_STATES.includes(t.state))
    .map(({ id, state }) => ({ id, state }));
}

/** 列出卡片下没废弃、不在待开始的 Task */
function startedTasks(db: Db, cardId: string): TaskProgress[] {
  return listTasks(db, { cardId })
    .filter((t) => t.state !== "todo" && t.state !== "dropped")
    .map(({ id, state }) => ({ id, state }));
}

/** 描述卡片往下走各差什么 */
export type CardGaps = {
  /** 进入开发 */
  dev: DevGaps;
  /** 进入确认和直接完成: 还没结束的 Task */
  validate: TaskProgress[];
  /** 废弃: 不在待开始的 Task */
  drop: TaskProgress[];
};

/** 查出卡片进入开发、进入确认、废弃各差什么 */
export function cardGaps(ctx: Ctx, id: string): CardGaps {
  const row = getRowById(ctx.db, id);
  return {
    dev: devGaps(ctx, row.id),
    validate: openTasks(ctx.db, row.id),
    drop: startedTasks(ctx.db, row.id),
  };
}

/** 检查卡片下的 Task 都结束了, 不是就抛错 */
function requireTasksEnded(db: Db, row: CardRow): void {
  const open = openTasks(db, row.id);
  if (open.length > 0) {
    const lines = open.map((task) => `${task.id} (${task.state})`);
    throw new Error([t("card.openTasks", { id: row.id }), ...lines].join("\n"));
  }
}

/** 检查卡片下没废弃的 Task 都在待开始, 不是就抛错 */
function requireNoProgress(db: Db, row: CardRow): void {
  const busy = startedTasks(db, row.id);
  if (busy.length > 0) {
    const tasks = busy.map((task) => `${task.id} (${task.state})`).join(", ");
    throw new Error(t("card.tasksChangedCode", { id: row.id, tasks }));
  }
}

/** 把卡片下没废弃的 Task 的标记换成 flag, 给 null 就清掉 */
function setTaskFlags(db: Db, cardId: string, flag: TaskFlag | null): void {
  const tasks = listTasks(db, { cardId }).filter((t) => t.state !== "dropped");
  for (const t of tasks) {
    for (const f of flagsOf(db, t.id)) removeFlag(db, t.id, f);
    if (flag !== null) addFlag(db, t.id, flag);
  }
}

// ---------- 加 ----------

/** 描述新建卡片的输入 */
export type NewCardInput = RelationInput & {
  title: string;
  type?: CardType;
  state?: "inbox" | "pool";
  epic: EpicPlan | null;
  epicDesc?: string;
  desc?: string;
};

/** 新建一张卡片, 连同分组、依赖和关联 */
export function addCard(
  ctx: Ctx,
  input: NewCardInput,
): { id: string; json: string; relations: AddedRelations } {
  const { db, root } = ctx;
  const { id, relations } = createWithRelations(
    db,
    "Card",
    input,
    () =>
      createCard(db, root, {
        title: input.title,
        type: input.type,
        state: input.state,
        epicId: input.epic === null ? undefined : commitEpic(db, input.epic, input.epicDesc),
        description: input.desc,
      }),
    (c) => cardPaths(root, c).dir,
  );
  return { id, json: cardPaths(root, id).json, relations };
}

/** 新建一个分组和放在里面的一张卡片, 有一步失败就都不留 */
export function addCardInNewEpic(
  ctx: Ctx,
  card: Omit<NewCardInput, "epic" | "epicDesc">,
  epic: { name: string; desc?: string },
): ReturnType<typeof addCard> {
  return ctx.db
    .transaction(() => {
      const id = addEpic(ctx, epic.name, epic.desc);
      return addCard(ctx, { ...card, epic: { kind: "found", id } });
    })
    .immediate();
}

// ---------- 看 ----------

/** 描述卡片详情要显示的内容 */
export type CardView = {
  row: CardRow;
  card: Card;
  /** 卡片上显示的版本: 已发布的写版本号, 没发布的写编号, 绑定产品层的是 "product" */
  version: string | null;
  epic: { id: string; name: string } | null;
  history: HistoryRow[];
  jsonPath: string;
  /** 每一轮核对记录的路径 */
  checkRecords: string[];
  /** 这张卡的全部 Task, 含已结束的 */
  tasks: TaskRow[];
  /** 依赖树 */
  deps: DependencyNode[];
  /** 关联的目标 */
  links: string[];
  titleOf: TitleOf;
  /** 依赖树里的节点结束了没有 */
  endedOf: EndedOf;
};

/** 按编号查一张卡片的详情, 不存在就抛错 */
export function cardDetail(ctx: Ctx, id: string): CardView {
  const { db, root } = ctx;
  const row = getRowById(db, id);
  const paths = cardPaths(root, row.id);
  const epic = row.epic_id === null ? undefined : findEpic(db, row.epic_id);
  const tasks = listTasks(db, { cardId: row.id });
  const deps = dependencyTree(db, row.id);
  const links = listLinks(db, row.id);
  return {
    row,
    card: readCard(paths.json),
    version: cardVersion(ctx, row),
    epic: epic === undefined ? null : { id: epic.id, name: epic.name },
    history: listHistory(db, "card", row.id),
    jsonPath: paths.json,
    checkRecords: listCheckRecords(paths.checks),
    tasks,
    deps,
    links,
    titleOf: titleLookup(ctx, [...tasks.map((t) => t.id), ...treeIds(deps), ...links]),
    endedOf: endedLookup(ctx, treeIds(deps)),
  };
}

// ---------- 流转 ----------

/** 把卡片从待办池移进梳理中 */
export function refineCard(ctx: Ctx, id: string): CardMove {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  requireState(row, ["pool"], "refine");
  if (row.type === "spike") {
    throw new RefusedError({ kind: "spikeUsePick", card: row.id, step: "refining" });
  }
  return db.transaction(() => move(db, row, "refining")).immediate();
}

/** 把卡片从梳理中移进可以开工 */
export function readyCard(ctx: Ctx, id: string): CardMove {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  if (row.type === "spike") {
    throw new RefusedError({ kind: "spikeUsePick", card: row.id, step: "ready" });
  }
  requireState(row, ["refining"], "ready");
  return db.transaction(() => move(db, row, "ready")).immediate();
}

/** 描述挑卡前检查的结果: 要问去处时 options 是选项, 给了 -i 时 target 是那个版本的编号 */
export type PickPrep = { row: CardRow; options: PickOption[]; target?: string };

/** 检查卡片能不能挑进版本, 不能就抛错 */
export function preparePick(
  ctx: Ctx,
  id: string,
  options: { in?: string; product?: boolean },
): PickPrep {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  requireState(row, row.type === "spike" ? ["pool"] : ["ready"], "pick");
  if (options.product && row.type !== "spike") {
    throw new Error(t("card.productNeedsSpike", { id: row.id, type: `${row.type}` }));
  }
  if (options.product) return { row, options: [] };
  if (options.in === undefined) return { row, options: pickOptions(pickVersions(ctx), row.type) };
  const version = findVersion(db, options.in);
  if (!version) throw new Error(t("card.versionNotFound", { version: normalizeId(options.in) }));
  if (version.released_at !== null) {
    throw new Error(t("card.versionReleased", { version: versionLabel(version) }));
  }
  requireAcceptsCards(version);
  if (!fitsType(row.type, version.type)) {
    throw new Error(t("card.patchTakesNoStory", { version: version.id }));
  }
  return { row, options: [], target: version.id };
}

/** 描述挑卡的去处: 已有的版本、当场新建的版本或产品层 */
export type PickTarget =
  | { kind: "existing"; id: string }
  | { kind: "new"; type: VersionType; goal?: string }
  | { kind: "product" };

/** 把卡片挑进版本或产品层, 清掉已有的版本上谁在核的标记; 新建的版本和挑卡在同一个事务里 */
export function commitPick(
  ctx: Ctx,
  row: CardRow,
  target: PickTarget,
): { move: CardMove; version?: string; created?: string } {
  const { db } = ctx;
  const to: CardState = row.type === "spike" ? "exploring" : "discussing";
  return db
    .transaction(() => {
      setTaskFlags(db, row.id, "review");
      switch (target.kind) {
        case "product":
          updateCardProductBound(db, row.id, 1);
          return { move: move(db, row, to) };
        case "existing": {
          const version = findVersion(db, target.id);
          if (version) requireAcceptsCards(version);
          updateCardVersion(db, row.id, target.id);
          updateVersionAssignment(db, target.id, null);
          return { move: move(db, row, to), version: target.id };
        }
        case "new": {
          const created = createNewVersion(ctx, target.type, target.goal);
          updateCardVersion(db, row.id, created.id);
          return { move: move(db, row, to), version: created.id, created: created.json };
        }
      }
    })
    .immediate();
}

/** 把卡片从技术讨论移进开发中 */
export function devCard(
  ctx: Ctx,
  id: string,
): { move: CardMove; handoffs: { id: string; path: string }[] } {
  const { db, root } = ctx;
  const row = getUnlocked(db, id);
  requireState(row, ["discussing"], "dev");
  const gaps = devGaps(ctx, row.id);
  const problems = [
    ...(gaps.noTasks ? [t("card.noTasks")] : []),
    ...gaps.noHandoff.map((task) => t("card.noHandoff", { task })),
    ...gaps.blockedBy.map((by) => t("card.blockedBy", { id: by })),
  ];
  if (problems.length > 0) {
    throw new Error([t("card.cannotStartDevelopment", { id: row.id }), ...problems].join("\n"));
  }
  const m = db
    .transaction(() => {
      setTaskFlags(db, row.id, null);
      return move(db, row, "developing");
    })
    .immediate();
  const tasks = listTasks(db, { cardId: row.id }).filter((t) => t.state !== "dropped");
  return {
    move: m,
    handoffs: tasks.map((task) => ({
      id: task.id,
      path: taskPaths(root, row.id, task.id).handoff,
    })),
  };
}

/** 描述确认卡片时要显示的依据 */
export type ValidateResult = {
  id: string;
  /** 这次的状态变化, 已经在确认中时是 null */
  move: CardMove | null;
  tasks: { id: string; state: string }[];
  acceptance: Item[];
  materials: Material[];
  /** 下一轮核对记录该写的路径 */
  nextRecord: string;
};

/** 把卡片从开发中移进确认中, 返回确认的依据 */
export function validateCard(ctx: Ctx, id: string): ValidateResult {
  const { db, root } = ctx;
  const row = getUnlocked(db, id);
  requireState(row, ["developing", "validating"], "validate");
  const tasks = listTasks(db, { cardId: row.id });
  let m: CardMove | null = null;
  if (row.state === "developing") {
    requireTasksEnded(db, row);
    m = db.transaction(() => move(db, row, "validating")).immediate();
  }
  const paths = cardPaths(root, row.id);
  const card = readCard(paths.json);
  return {
    id: row.id,
    move: m,
    tasks: tasks.map((task) => ({ id: task.id, state: task.state })),
    acceptance: card.acceptance ?? [],
    materials: card.materials ?? [],
    nextRecord: nextCheckRecord(paths.checks),
  };
}

/** 标记确认中的卡片是谁在核, 换掉原来的标记 */
export function assignCard(ctx: Ctx, id: string, assignment: Assignment): { id: string } {
  const row = getUnlocked(ctx.db, id);
  requireState(row, ["validating"], "assign");
  updateCardAssignment(ctx.db, row.id, assignment);
  return { id: row.id };
}

/** 把卡片标为完成 */
export function finishCard(
  ctx: Ctx,
  id: string,
  options: { message: string; build?: string },
): { move: CardMove; sealed: boolean } {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  if (row.state === "developing") {
    throw new RefusedError({ kind: "validateCardFirst", card: row.id });
  }
  requireState(row, row.type === "spike" ? ["exploring"] : ["validating"], "finish");
  const sealed = row.product_bound === 1;
  const m = db
    .transaction(() => {
      if (options.build !== undefined) updateCardConfirmedOn(db, row.id, options.build);
      const done = move(db, row, "done", options.message);
      if (sealed) updateCardLocked(db, row.id, 1);
      return done;
    })
    .immediate();
  return { move: m, sealed };
}

/** 把开发中的卡片直接标为完成, 不经过确认 */
export function finishCardDirectly(ctx: Ctx, id: string, message: string): CardMove {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  requireState(row, ["developing"], "finish");
  requireTasksEnded(db, row);
  return db.transaction(() => move(db, row, "done", message)).immediate();
}

/** 描述退回卡片前检查的结果 */
export type BackCardPrep = { row: CardRow; options: BackOption<CardState>[] };

/** 检查卡片能不能退回, 不能就抛错 */
export function prepareBackCard(ctx: Ctx, id: string, to?: CardState): BackCardPrep {
  const row = getUnlocked(ctx.db, id);
  const options = cardBackOptions(row.state);
  const allowed = options.filter((o) => o.allowed).map((o) => o.state);
  const inVersion = IN_VERSION.includes(row.state) || row.state === "exploring";
  const refusal = { kind: "useCardDelay", card: row.id, state: row.state, allowed } as const;
  if (allowed.length === 0) {
    if (inVersion) throw new RefusedError(refusal);
    throw new Error(t("card.cannotGoBack", { id: row.id, state: row.state }));
  }
  if (to !== undefined && !allowed.includes(to)) {
    if (inVersion && OUT_OF_VERSION.includes(to)) throw new RefusedError(refusal);
    throw new Error(
      t("card.canOnlyGoBackTo", { id: row.id, state: row.state, allowed: allowed.join(" | ") }),
    );
  }
  return { row, options };
}

/** 把卡片退回到指定状态 */
export function commitBackCard(ctx: Ctx, row: CardRow, to: CardState, message: string): CardMove {
  const { db } = ctx;
  return db
    .transaction(() => {
      if (to === "discussing") {
        setTaskFlags(db, row.id, "review");
        clearAgentAssignments(db, row.id);
      }
      return move(db, row, to, message);
    })
    .immediate();
}

/** 推迟卡片, 把它移出版本 */
export function delayCard(
  ctx: Ctx,
  id: string,
  message: string,
): { move: CardMove; outOf: string | null } {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  requireState(row, ["discussing", "developing", "validating", "exploring"], "delay");
  const outOf = row.version === null ? null : cardVersion(ctx, row);
  const m = db
    .transaction(() => {
      updateCardVersion(db, row.id, null);
      updateCardProductBound(db, row.id, 0);
      setTaskFlags(db, row.id, "delayed");
      clearAgentAssignments(db, row.id);
      return move(db, row, row.type === "spike" ? "pool" : "ready", message);
    })
    .immediate();
  return { move: m, outOf };
}

/** 描述废弃的理由 */
export type DropReason = { message: string; dup?: string } | { message?: string; dup: string };

/** 废弃卡片, 连同它待开始的 Task */
export function dropCard(
  ctx: Ctx,
  id: string,
  options: DropReason,
): { move: CardMove; dup?: string; tasks: TaskMove[]; released: Released[] } {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  if (TERMINAL_STATES.includes(row.state))
    throw new Error(t("card.alreadyEnded", { id: row.id, state: row.state }));
  if (row.state === "inbox") throw new RefusedError({ kind: "useCardRm", card: row.id });
  const dup = options.dup === undefined ? undefined : getRowById(db, options.dup).id;
  if (dup === row.id) throw new Error(t("card.duplicateItself", { id: row.id }));
  requireNoProgress(db, row);
  const seal = row.product_bound === 1;
  const m = db
    .transaction(() => {
      if (dup !== undefined) updateCardDupOf(db, row.id, dup);
      const dropped = move(db, row, "dropped", options.message ?? `duplicate of ${dup}`);
      if (seal) updateCardLocked(db, row.id, 1);
      setTaskFlags(db, row.id, null);
      const tasks = listTasks(db, { cardId: row.id, state: "todo" }).map((t): TaskMove => {
        updateTaskState(db, t.id, "dropped");
        insertHistory(db, {
          kind: "task",
          objectId: t.id,
          from: "todo",
          to: "dropped",
          message: `dropped with card ${row.id}`,
        });
        return { id: t.id, from: "todo", to: "dropped" };
      });
      const released = releasedBy(db, [row.id, ...tasks.map((t) => t.id)]);
      return { dropped, tasks, released };
    })
    .immediate();
  return { move: m.dropped, dup, tasks: m.tasks, released: m.released };
}

/** 删除收件箱里的一张卡片 */
export function removeCard(ctx: Ctx, id: string): { id: string; released: Released[] } {
  const { db, root } = ctx;
  const row = getUnlocked(db, id);
  if (TERMINAL_STATES.includes(row.state)) {
    throw new Error(t("card.alreadyFinished", { id: row.id, state: row.state }));
  }
  if (["discussing", "developing", "validating", "exploring"].includes(row.state)) {
    throw new RefusedError({ kind: "useCardDelayOrDrop", card: row.id, state: row.state });
  }
  if (row.state !== "inbox") {
    throw new RefusedError({ kind: "useCardDrop", card: row.id, state: row.state });
  }
  const released = db
    .transaction(() => {
      const released = releasedBy(db, [row.id]);
      rmCard(db, row.id);
      rmSync(cardPaths(root, row.id).dir, { recursive: true, force: true });
      return released;
    })
    .immediate();
  return { id: row.id, released };
}

// ---------- 编辑 card.json ----------

/** 检查卡片能不能编辑, 不能就抛错 */
export function prepareEditCard(ctx: Ctx, id: string): EditTarget<Card> {
  const row = getEditable(ctx.db, id);
  const jsonPath = cardPaths(ctx.root, row.id).json;
  return { id: row.id, data: readCard(jsonPath), jsonPath };
}

/** 把编辑后的内容写回 card.json */
export function commitEditCard(ctx: Ctx, id: string, card: Card): string {
  const row = getEditable(ctx.db, id);
  const jsonPath = cardPaths(ctx.root, row.id).json;
  writeCard(jsonPath, card);
  return jsonPath;
}

// ---------- 列表字段 ----------

/** 修改 card.json, 返回写回后的内容 */
function rewriteCard(ctx: Ctx, row: CardRow, fn: (card: Card) => Card): Card {
  const { json } = cardPaths(ctx.root, row.id);
  writeCard(json, fn(readCard(json)));
  return readCard(json);
}

/** 描述卡片要改的标题和描述 */
export type CardChange = { title?: string; description?: string };

/** 修改卡片的标题和描述 */
export function setCard(ctx: Ctx, id: string, change: CardChange): { id: string; card: Card } {
  const row = getEditable(ctx.db, id);
  const card = rewriteCard(ctx, row, (current) => {
    const titled = change.title === undefined ? current : { ...current, title: change.title };
    if (change.description === undefined) return titled;
    return withOptional(
      titled,
      "description",
      change.description.trim() === "" ? undefined : change.description,
    );
  });
  return { id: row.id, card };
}

/** 读出卡片的资料列表 */
export function listCardMaterials(ctx: Ctx, id: string): MaterialList {
  const row = getRowById(ctx.db, id);
  const card = readCard(cardPaths(ctx.root, row.id).json);
  return { owner: row.id, items: card.materials ?? [] };
}

/** 修改卡片的资料列表, 已结束的只能加 */
export function changeCardMaterials(ctx: Ctx, id: string, change: MaterialChange): MaterialList {
  const row = change.kind === "add" ? getUnlocked(ctx.db, id) : getEditable(ctx.db, id);
  const card = rewriteCard(ctx, row, (current) =>
    withOptional(current, "materials", applyMaterialChange(current.materials ?? [], change)),
  );
  return { owner: row.id, items: card.materials ?? [] };
}

/** 读出卡片的验收标准列表 */
export function listCardAcceptance(ctx: Ctx, id: string): ItemList {
  const row = getRowById(ctx.db, id);
  const card = readCard(cardPaths(ctx.root, row.id).json);
  return { owner: row.id, items: card.acceptance ?? [] };
}

/** 修改卡片的验收标准列表 */
export function changeCardAcceptance(ctx: Ctx, id: string, change: ItemChange): ItemList {
  const row = getEditable(ctx.db, id);
  const card = rewriteCard(ctx, row, (current) =>
    withOptional(current, "acceptance", applyItemChange(current.acceptance ?? [], change)),
  );
  return { owner: row.id, items: card.acceptance ?? [] };
}

// ---------- 关系 ----------

/** 给卡片加一条依赖 */
export function blockCard(ctx: Ctx, id: string, by: string): { id: string; by: string } {
  const row = getRowById(ctx.db, id);
  return { id: row.id, by: addBlocker(ctx.db, "Card", row.id, by) };
}

/** 删掉卡片的一条依赖 */
export function unblockCard(ctx: Ctx, id: string, by: string): { id: string; by: string } {
  const row = getRowById(ctx.db, id);
  return { id: row.id, by: removeBlocker(ctx.db, row.id, by) };
}

/** 给卡片加一条关联 */
export function linkCard(ctx: Ctx, id: string, target: string): { id: string; target: string } {
  const row = getRowById(ctx.db, id);
  return { id: row.id, target: addLinkTarget(ctx.db, row.id, target) };
}

/** 删掉卡片的一条关联 */
export function unlinkCard(ctx: Ctx, id: string, target: string): { id: string; target: string } {
  const row = getRowById(ctx.db, id);
  return { id: row.id, target: removeLinkTarget(ctx.db, row.id, target) };
}
