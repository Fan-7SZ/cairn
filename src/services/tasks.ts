import { existsSync, rmSync } from "node:fs";
import writeFileAtomic from "write-file-atomic";
import {
  type BackOption,
  type CardState,
  type CardType,
  cardStateName,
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
  type MaterialChange,
  type MaterialList,
} from "../domain/materials.ts";
import {
  type DevCardStep,
  TASK_TERMINAL_STATES,
  type TaskAssignment,
  type TaskFlag,
  type TaskState,
  taskBackOptions,
  taskBackTargets,
} from "../domain/task.ts";
import { listCheckRecords, nextCheckRecord } from "../store/check-records.ts";
import { createTask } from "../store/create.ts";
import {
  type DependencyNode,
  dependencyTree,
  listBlocked,
  listOpenBlockers,
} from "../store/db/blocks.ts";
import { type CardRow, findCard, getRowById } from "../store/db/cards.ts";
import type { Db } from "../store/db/db.ts";
import { flagsOf, listFlagged, removeFlag } from "../store/db/flags.ts";
import { type HistoryRow, insertHistory, listHistory } from "../store/db/history.ts";
import { normalizeId } from "../store/db/ids.ts";
import { listLinks } from "../store/db/links.ts";
import {
  findTask,
  getTaskById,
  listTasks,
  rmTask,
  type TaskRow,
  updateTaskAssignment,
  updateTaskState,
} from "../store/db/tasks.ts";
import { findVersion } from "../store/db/versions.ts";
import { cardPaths, taskPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { readTask, type Task, writeTask } from "../store/schemas/task.ts";
import { t } from "../utils/i18n.ts";
import {
  cardVersion,
  type EndedOf,
  endedLookup,
  type TitleOf,
  titleLookup,
  treeIds,
  versionRanks,
} from "./briefs.ts";
import { projectLanguage } from "./config.ts";
import type { Ctx, EditAccess, EditTarget } from "./context.ts";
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

// Task 的用例: 看、加、流转、编辑、关系

/** 描述 Task 的一次状态变化 */
export type TaskMove = { id: string; from: TaskState; to: TaskState };

/** 判断 Task 的内容现在能改到哪一步 */
export function taskAccess({ locked, state }: TaskRow): EditAccess {
  if (locked === 1) return { can: "none", lock: "locked" };
  if (state === "done" || state === "dropped") return { can: "add", lock: state };
  return { can: "all" };
}

/** 按编号取 Task 的行, 不存在或封存了就抛错 */
function getUnlocked(db: Db, id: string): TaskRow {
  const row = getTaskById(db, id);
  if (taskAccess(row).can === "none") throw new Error(t("task.locked", { id: row.id }));
  return row;
}

/** 按编号取 Task 的行, 不存在、封存或已结束就抛错 */
export function getEditable(db: Db, id: string): TaskRow {
  const row = getUnlocked(db, id);
  if (taskAccess(row).can !== "all") {
    throw new RefusedError({
      kind: "onlyMaterialAdd",
      label: "Task",
      id: row.id,
      state: row.state,
    });
  }
  return row;
}

/** 列出要先查 Task 状态的操作 */
type TaskAction = "start" | "assign" | "verify" | "finish";

/** 拼出状态不对、做不了这个操作的报错 */
function cannotText(action: TaskAction, values: { id: string; state: string; allowed: string }) {
  switch (action) {
    case "start":
      return t("task.cannot.start", values);
    case "assign":
      return t("task.cannot.assign", values);
    case "verify":
      return t("task.cannot.verify", values);
    case "finish":
      return t("task.cannot.finish", values);
  }
}

/** 检查 Task 现在的状态是允许的起点之一, 不是就抛错 */
function requireState(row: TaskRow, allowed: readonly TaskState[], action: TaskAction): void {
  if (!allowed.includes(row.state)) {
    throw new Error(
      cannotText(action, { id: row.id, state: row.state, allowed: allowed.join(" | ") }),
    );
  }
}

/** 检查所属卡片处于能加 Task 的状态, 不是就抛错 */
function requireCardState(card: CardRow, allowed: readonly CardState[]): void {
  if (!allowed.includes(card.state)) {
    throw new Error(
      t("task.cardCannotAddTasks", {
        id: card.id,
        state: cardStateName(card.state),
        allowed: allowed.map(cardStateName).join(" | "),
      }),
    );
  }
}

/** 描述 Task 往下走差什么, 没有实施文档只在命令行挡住完成 */
export type TaskGaps = {
  /** 所属卡片, 要在开发中 */
  card: { id: string; state: CardState };
  /** 挡着它、还没结束的卡片和 Task */
  blockedBy: string[];
  /** 没有实施文档 */
  noImplementation: boolean;
};

/** 查出 Task 往下走差什么 */
export function taskGaps({ db, root }: Ctx, id: string): TaskGaps {
  const row = getTaskById(db, id);
  const card = getRowById(db, row.card_id);
  return {
    card: { id: card.id, state: card.state },
    blockedBy: listOpenBlockers(db, row.id),
    noImplementation: !existsSync(taskPaths(root, row.card_id, row.id).implementation),
  };
}

/** 判断所属卡片在不在开发中 */
export function isDeveloping(card: TaskGaps["card"]): boolean {
  return card.state === "developing";
}

/** 检查所属卡片在开发中, 不在就抛错 */
function requireDeveloping(card: TaskGaps["card"], step: DevCardStep): void {
  if (!isDeveloping(card)) {
    throw new RefusedError({ kind: "devCardFirst", card: card.id, state: card.state, step });
  }
}

/** 修改 Task 的状态并记一条 history, 没结束的清掉谁在做的标记 */
function move(db: Db, row: TaskRow, to: TaskState, message?: string): TaskMove {
  updateTaskState(db, row.id, to);
  if (!TASK_TERMINAL_STATES.includes(to)) updateTaskAssignment(db, row.id, null);
  insertHistory(db, { kind: "task", objectId: row.id, from: row.state, to, message });
  return { id: row.id, from: row.state, to };
}

// ---------- 看 ----------

/** 描述看板里的一张卡 */
export type BoardCard = {
  id: string;
  title: string;
  type: CardType | null;
  version: string | null;
  /** 下面还有带 delayed 标记的 Task */
  delayed: boolean;
};

export type BoardTask = {
  id: string;
  title: string;
  /** 要显示上谁在做的标记 */
  assignment?: TaskAssignment;
};

/** 描述看板的一列 */
export type BoardColumn = {
  state: TaskState;
  groups: { card: BoardCard; tasks: BoardTask[] }[];
};

/** 列出能标记谁在做的状态 */
const ASSIGNABLE: readonly TaskState[] = ["doing", "verifying"];

/** 返回要显示上谁在做的标记, 没标记或状态不该显示时是 undefined */
export function shownAssignment(row: TaskRow): TaskAssignment | undefined {
  if (row.assignee === null || !ASSIGNABLE.includes(row.state)) return undefined;
  if (row.assignee === "user" && row.state !== "verifying") return undefined;
  return { assignee: row.assignee, result: row.check_result, worktree: row.worktree };
}

/** 返回要显示的 worktree 路径, 没有或 Task 已结束时是 null */
export function shownWorktree({ state, worktree }: TaskRow): string | null {
  return TASK_TERMINAL_STATES.includes(state) ? null : worktree;
}

/** 返回 Task 带的标记, 没有是 undefined */
export function taskFlag({ db }: Ctx, id: string): TaskFlag | undefined {
  return flagsOf(db, id)[0];
}

/** 列出推迟过、还没挑回版本的卡片编号: 下面有 Task 带着随卡片推迟的标记 */
export function delayedCardIds({ db }: Ctx): Set<string> {
  return new Set(listFlagged(db, "delayed").map((taskId) => getTaskById(db, taskId).card_id));
}

/** 把 Task 按状态排成看板, 每一列按卡片归在一起: 卡片先按版本类型, 再按编号 */
export function taskBoard(ctx: Ctx, states: readonly TaskState[], version?: string): BoardColumn[] {
  const { db, root } = ctx;
  const versionId = version === undefined ? undefined : findVersion(db, version)?.id;
  if (version !== undefined && versionId === undefined) {
    throw new Error(t("task.versionNotFound", { version: normalizeId(version) }));
  }
  // 按全部带标记的 Task 算, 不按这次的列筛: 卡片出现在哪一列都要带上
  const delayedCards = delayedCardIds(ctx);
  // 卡片按需读一次: 看板上每张卡要标题、类型、版本
  const cards = new Map<string, BoardCard>();
  const cardOf = (row: CardRow): BoardCard => {
    let card = cards.get(row.id);
    if (!card) {
      card = {
        id: row.id,
        title: readCard(cardPaths(root, row.id).json).title,
        type: row.type,
        version: cardVersion(ctx, row),
        delayed: delayedCards.has(row.id),
      };
      cards.set(row.id, card);
    }
    return card;
  };
  const tasks = listTasks(db, { state: states });
  const rankOf = versionRanks(db);
  const inVersion = (t: TaskRow) =>
    versionId === undefined || getRowById(db, t.card_id).version === versionId;

  return states.map((state) => {
    const own = tasks.filter((t) => t.state === state && inVersion(t));
    const byCard = new Map<string, BoardTask[]>();
    for (const t of own) {
      const list = byCard.get(t.card_id) ?? [];
      list.push({
        id: t.id,
        title: readTask(taskPaths(root, t.card_id, t.id).json).title,
        assignment: shownAssignment(t),
      });
      byCard.set(t.card_id, list);
    }
    const groups = [...byCard.entries()]
      .map(([cardId, list]) => ({ row: getRowById(db, cardId), list }))
      .sort(
        (a, b) =>
          rankOf(a.row) - rankOf(b.row) || Number(a.row.id.slice(1)) - Number(b.row.id.slice(1)),
      )
      .map(({ row, list }) => ({ card: cardOf(row), tasks: list }));
    return { state, groups };
  });
}

/** 描述 Task 详情要显示的内容 */
export type TaskView = {
  row: TaskRow;
  task: Task;
  /** 所属卡片的编号、标题、版本和版本编号 */
  card: { id: string; title: string; version: string | null; versionId: string | null };
  history: HistoryRow[];
  jsonPath: string;
  handoffPath: string;
  implementationPath: string;
  /** 交接单、实施文档不存在 */
  handoffMissing: boolean;
  implementationMissing: boolean;
  /** 每一轮核对记录的路径 */
  checkRecords: string[];
  deps: DependencyNode[];
  links: string[];
  titleOf: TitleOf;
  /** 依赖树里的节点结束了没有 */
  endedOf: EndedOf;
  /** 带的标记, 没有是 undefined */
  flag: TaskFlag | undefined;
  /** 要显示上谁在做的标记, 没有是 undefined */
  assignment: TaskAssignment | undefined;
  /** 要显示的 worktree 路径, 没有是 null */
  worktree: string | null;
};

/** 按编号查一个 Task 的详情, 不存在就抛错 */
export function taskDetail(ctx: Ctx, id: string): TaskView {
  const { db, root } = ctx;
  const row = getTaskById(db, id);
  const cardRow = getRowById(db, row.card_id);
  const paths = taskPaths(root, row.card_id, row.id);
  const deps = dependencyTree(db, row.id);
  const links = listLinks(db, row.id);
  return {
    row,
    task: readTask(paths.json),
    card: {
      id: cardRow.id,
      title: readCard(cardPaths(root, cardRow.id).json).title,
      version: cardVersion(ctx, cardRow),
      versionId: cardRow.version,
    },
    history: listHistory(db, "task", row.id),
    jsonPath: paths.json,
    handoffPath: paths.handoff,
    implementationPath: paths.implementation,
    handoffMissing: !existsSync(paths.handoff),
    implementationMissing: !existsSync(paths.implementation),
    checkRecords: listCheckRecords(paths.checks),
    deps,
    links,
    titleOf: titleLookup(ctx, [...treeIds(deps), ...links]),
    endedOf: endedLookup(ctx, treeIds(deps)),
    flag: taskFlag(ctx, row.id),
    assignment: shownAssignment(row),
    worktree: shownWorktree(row),
  };
}

// ---------- 加、流转、删 ----------

/** 列出能加 Task 的卡片状态 */
export const CAN_ADD_TASKS: readonly CardState[] = ["discussing", "developing"];

/** 新建一个 Task, 连同依赖和关联 */
export function addTask(
  ctx: Ctx,
  cardId: string,
  input: RelationInput & { title: string; desc?: string },
): { id: string; cardId: string; handoff: string; relations: AddedRelations } {
  const { db, root } = ctx;
  const card = getRowById(db, cardId);
  if (card.locked === 1) throw new Error(t("card.locked", { id: card.id }));
  requireCardState(card, CAN_ADD_TASKS);
  const language = projectLanguage(ctx);
  const { id, relations } = createWithRelations(
    db,
    "Task",
    input,
    () =>
      createTask(
        db,
        root,
        { cardId: card.id, title: input.title, description: input.desc },
        language,
      ),
    (t) => taskPaths(root, card.id, t).dir,
  );
  return { id, cardId: card.id, handoff: taskPaths(root, card.id, id).handoff, relations };
}

/** 把 Task 从待开始移进实现中 */
export function startTask(ctx: Ctx, id: string): TaskMove {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  requireState(row, ["todo"], "start");
  const { card, blockedBy } = taskGaps(ctx, row.id);
  requireDeveloping(card, "start");
  if (blockedBy.length > 0) {
    throw new Error(
      [
        t("task.cannotStart", { id: row.id }),
        ...blockedBy.map((b) => t("task.blockedBy", { id: b })),
      ].join("\n"),
    );
  }
  return db.transaction(() => move(db, row, "doing")).immediate();
}

/** 标记 Task 是谁在做, 整个换掉原来的标记 */
export function assignTask(
  ctx: Ctx,
  id: string,
  assignment: TaskAssignment,
): { id: string; state: TaskState } {
  const row = getUnlocked(ctx.db, id);
  requireState(row, ASSIGNABLE, "assign");
  requireDeveloping(getRowById(ctx.db, row.card_id), "assign");
  if (assignment.result !== null && row.state !== "verifying") {
    throw new Error(t("task.resultNeedsVerifying"));
  }
  updateTaskAssignment(ctx.db, row.id, assignment);
  return { id: row.id, state: row.state };
}

/** 把 Task 从实现中移进验证中, 返回验证方式和下一轮核对记录该写的路径 */
export function verifyTask(
  ctx: Ctx,
  id: string,
): { id: string; move: TaskMove | null; verification: Item[]; nextRecord: string } {
  const { db, root } = ctx;
  const row = getUnlocked(db, id);
  requireState(row, ["doing", "verifying"], "verify");
  requireDeveloping(getRowById(db, row.card_id), "verify");
  const m =
    row.state === "doing" ? db.transaction(() => move(db, row, "verifying")).immediate() : null;
  const paths = taskPaths(root, row.card_id, row.id);
  const verification = readTask(paths.json).verification ?? [];
  return { id: row.id, move: m, verification, nextRecord: nextCheckRecord(paths.checks) };
}

/** 描述完成一个 Task 的结果 */
export type FinishTaskResult = {
  move: TaskMove;
  cardId: string;
  /** 卡片的 Task 都结束了 */
  cardFinished: boolean;
};

/** 检查卡片在开发中, 再把 Task 移进完成 */
function moveToDone({ db }: Ctx, row: TaskRow, message: string): FinishTaskResult {
  requireDeveloping(getRowById(db, row.card_id), "finish");
  const m = db.transaction(() => move(db, row, "done", message)).immediate();
  const open = listTasks(db, { cardId: row.card_id }).filter(
    (t) => !TASK_TERMINAL_STATES.includes(t.state),
  );
  return { move: m, cardId: row.card_id, cardFinished: open.length === 0 };
}

/** 读出要完成的 Task, 不在验证中就抛错 */
function getVerifying({ db }: Ctx, id: string): TaskRow {
  const row = getUnlocked(db, id);
  if (row.state === "doing") {
    throw new RefusedError({ kind: "verifyTaskFirst", task: row.id });
  }
  requireState(row, ["verifying"], "finish");
  return row;
}

/** 把验证中的 Task 标为完成, 要有实施文档 */
export function finishTask(ctx: Ctx, id: string, message: string): FinishTaskResult {
  const row = getVerifying(ctx, id);
  const { card, noImplementation } = taskGaps(ctx, row.id);
  // 卡片不在开发中时先报卡片, 不先报缺文档
  requireDeveloping(card, "finish");
  if (noImplementation) {
    const { implementation } = taskPaths(ctx.root, row.card_id, row.id);
    throw new Error(`${t("task.noImplementation", { id: row.id })}\n${implementation}`);
  }
  return moveToDone(ctx, row, message);
}

/** 把验证中的 Task 标为完成, 不要求实施文档 */
export function finishTaskWithoutImplementation(
  ctx: Ctx,
  id: string,
  message: string,
): FinishTaskResult {
  return moveToDone(ctx, getVerifying(ctx, id), message);
}

/** 把实现中的 Task 直接标为完成, 不经过验证, 也不要求实施文档 */
export function finishTaskDirectly(ctx: Ctx, id: string, message: string): FinishTaskResult {
  const row = getUnlocked(ctx.db, id);
  requireState(row, ["doing"], "finish");
  return moveToDone(ctx, row, message);
}

/** 列出算作已开工的 Task 和卡片状态 */
const STARTED_TASK: readonly TaskState[] = ["doing", "verifying", "done"];
const STARTED_CARD: readonly CardState[] = ["developing", "validating", "done"];

/** 描述一个被它挡着、已经开工的对象 */
export type Started = { id: string; state: TaskState | CardState };

/** 列出它挡着的、已经开工的 Task 和卡片 */
export function startedDependents(db: Db, id: string): Started[] {
  return listBlocked(db, id).flatMap((b): Started[] => {
    if (b.startsWith("T")) {
      const t = findTask(db, b);
      return t !== undefined && STARTED_TASK.includes(t.state)
        ? [{ id: t.id, state: t.state }]
        : [];
    }
    const c = findCard(db, b);
    return c !== undefined && STARTED_CARD.includes(c.state) ? [{ id: c.id, state: c.state }] : [];
  });
}

/** 描述退回 Task 前检查的结果 */
export type BackTaskPrep = { row: TaskRow; options: BackOption<TaskState>[] };

/** 检查 Task 能不能退回, 不能就抛错 */
export function prepareBackTask(ctx: Ctx, id: string, to?: TaskState): BackTaskPrep {
  const row = getUnlocked(ctx.db, id);
  const allowed = taskBackTargets(row.state);
  if (allowed.length === 0) {
    throw new Error(t("task.cannotGoBack", { id: row.id, state: row.state }));
  }
  if (to !== undefined && !allowed.includes(to)) {
    throw new Error(
      t("task.canOnlyGoBackTo", { id: row.id, state: row.state, allowed: allowed.join(" | ") }),
    );
  }
  return { row, options: taskBackOptions(row.state) };
}

/** 把 Task 退回到指定状态 */
export function commitBackTask(
  ctx: Ctx,
  row: TaskRow,
  to: TaskState,
  message: string,
): { move: TaskMove; started: Started[] } {
  const { db } = ctx;
  const card = getRowById(db, row.card_id);
  if (TERMINAL_STATES.includes(card.state)) {
    throw new Error(t("task.cardEnded", { id: card.id, state: card.state }));
  }
  if (card.state === "validating") {
    throw new RefusedError({ kind: "backCardFirst", card: card.id });
  }
  return db
    .transaction(() => {
      const m = move(db, row, to, message);
      return { move: m, started: to === "todo" ? startedDependents(db, row.id) : [] };
    })
    .immediate();
}

/** 废弃一个 Task */
export function dropTask(
  ctx: Ctx,
  id: string,
  message: string,
): { move: TaskMove; released: Released[] } {
  const { db } = ctx;
  const row = getUnlocked(db, id);
  if (TASK_TERMINAL_STATES.includes(row.state)) {
    throw new Error(t("task.alreadyEnded", { id: row.id, state: row.state }));
  }
  const allowed: readonly TaskState[] = ["doing", "verifying"];
  if (!allowed.includes(row.state)) {
    throw new RefusedError({ kind: "useTaskRm", task: row.id, state: row.state, allowed });
  }
  return db
    .transaction(() => {
      const m = move(db, row, "dropped", message);
      for (const f of flagsOf(db, row.id)) removeFlag(db, row.id, f);
      return { move: m, released: releasedBy(db, [row.id]) };
    })
    .immediate();
}

/** 删除一个待开始的 Task */
export function removeTask(ctx: Ctx, id: string): { id: string; released: Released[] } {
  const { db, root } = ctx;
  const row = getUnlocked(db, id);
  if (TASK_TERMINAL_STATES.includes(row.state)) {
    throw new Error(t("task.alreadyFinished", { id: row.id, state: row.state }));
  }
  const allowed: readonly TaskState[] = ["todo"];
  if (!allowed.includes(row.state)) {
    throw new RefusedError({ kind: "useTaskDrop", task: row.id, state: row.state, allowed });
  }
  const released = db
    .transaction(() => {
      const released = releasedBy(db, [row.id]);
      rmTask(db, row.id);
      rmSync(taskPaths(root, row.card_id, row.id).dir, { recursive: true, force: true });
      return released;
    })
    .immediate();
  return { id: row.id, released };
}

// ---------- 编辑 task.json ----------

/** 检查 Task 能不能编辑, 不能就抛错 */
export function prepareEditTask(ctx: Ctx, id: string): EditTarget<Task> {
  const row = getEditable(ctx.db, id);
  const jsonPath = taskPaths(ctx.root, row.card_id, row.id).json;
  return { id: row.id, data: readTask(jsonPath), jsonPath };
}

/** 把编辑后的内容写回 task.json */
export function commitEditTask(ctx: Ctx, id: string, task: Task): string {
  const row = getEditable(ctx.db, id);
  const jsonPath = taskPaths(ctx.root, row.card_id, row.id).json;
  writeTask(jsonPath, task);
  return jsonPath;
}

// ---------- 列表字段 ----------

/** 修改 task.json, 返回写回后的内容 */
function rewriteTask(ctx: Ctx, row: TaskRow, fn: (task: Task) => Task): Task {
  const { json } = taskPaths(ctx.root, row.card_id, row.id);
  writeTask(json, fn(readTask(json)));
  return readTask(json);
}

/** 描述 Task 要改的标题和描述 */
export type TaskChange = { title?: string; description?: string };

/** 修改 Task 的标题和描述 */
export function setTask(ctx: Ctx, id: string, change: TaskChange): { id: string; task: Task } {
  const row = getEditable(ctx.db, id);
  const task = rewriteTask(ctx, row, (current) => {
    const titled = change.title === undefined ? current : { ...current, title: change.title };
    if (change.description === undefined) return titled;
    return withOptional(
      titled,
      "description",
      change.description.trim() === "" ? undefined : change.description,
    );
  });
  return { id: row.id, task };
}

/** 读出 Task 的资料列表 */
export function listTaskMaterials(ctx: Ctx, id: string): MaterialList {
  const row = getTaskById(ctx.db, id);
  const task = readTask(taskPaths(ctx.root, row.card_id, row.id).json);
  return { owner: row.id, items: task.materials ?? [] };
}

/** 修改 Task 的资料列表, 已结束的只能加 */
export function changeTaskMaterials(ctx: Ctx, id: string, change: MaterialChange): MaterialList {
  const row = change.kind === "add" ? getUnlocked(ctx.db, id) : getEditable(ctx.db, id);
  const task = rewriteTask(ctx, row, (current) =>
    withOptional(current, "materials", applyMaterialChange(current.materials ?? [], change)),
  );
  return { owner: row.id, items: task.materials ?? [] };
}

/** 读出 Task 的验证方式列表 */
export function listTaskVerification(ctx: Ctx, id: string): ItemList {
  const row = getTaskById(ctx.db, id);
  const task = readTask(taskPaths(ctx.root, row.card_id, row.id).json);
  return { owner: row.id, items: task.verification ?? [] };
}

/** 修改 Task 的验证方式列表 */
export function changeTaskVerification(ctx: Ctx, id: string, change: ItemChange): ItemList {
  const row = getEditable(ctx.db, id);
  const task = rewriteTask(ctx, row, (current) =>
    withOptional(current, "verification", applyItemChange(current.verification ?? [], change)),
  );
  return { owner: row.id, items: task.verification ?? [] };
}

// ---------- 实施文档 ----------

/** 把内容整份写成 Task 的实施文档, 返回编号和路径 */
export function writeTaskImplementation(
  ctx: Ctx,
  id: string,
  text: string,
): { id: string; path: string } {
  const row = getEditable(ctx.db, id);
  const path = taskPaths(ctx.root, row.card_id, row.id).implementation;
  writeFileAtomic.sync(path, text);
  return { id: row.id, path };
}

// ---------- 关系 ----------

/** 给 Task 加一条依赖 */
export function blockTask(ctx: Ctx, id: string, by: string): { id: string; by: string } {
  const row = getTaskById(ctx.db, id);
  return { id: row.id, by: addBlocker(ctx.db, "Task", row.id, by) };
}

/** 删掉 Task 的一条依赖 */
export function unblockTask(ctx: Ctx, id: string, by: string): { id: string; by: string } {
  const row = getTaskById(ctx.db, id);
  return { id: row.id, by: removeBlocker(ctx.db, row.id, by) };
}

/** 给 Task 加一条关联 */
export function linkTask(ctx: Ctx, id: string, target: string): { id: string; target: string } {
  const row = getTaskById(ctx.db, id);
  return { id: row.id, target: addLinkTarget(ctx.db, row.id, target) };
}

/** 删掉 Task 的一条关联 */
export function unlinkTask(ctx: Ctx, id: string, target: string): { id: string; target: string } {
  const row = getTaskById(ctx.db, id);
  return { id: row.id, target: removeLinkTarget(ctx.db, row.id, target) };
}
