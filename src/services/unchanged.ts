import { isDeepStrictEqual } from "node:util";
import type { CardState } from "../domain/card.ts";
import { type Item, itemNoOf } from "../domain/items.ts";
import type { TaskAssignment, TaskFlag, TaskState } from "../domain/task.ts";
import { listOpenBlockers } from "../store/db/blocks.ts";
import { getRowById } from "../store/db/cards.ts";
import { flagsOf } from "../store/db/flags.ts";
import { type HistoryKind, listHistory } from "../store/db/history.ts";
import { getTaskById, listTasks, type TaskRow } from "../store/db/tasks.ts";
import { queryCardsByVersion, type VersionRow } from "../store/db/versions.ts";
import { versionPaths } from "../store/paths.ts";
import { readVersion } from "../store/schemas/version.ts";
import type { Ctx } from "./context.ts";
import { startedDependents } from "./tasks.ts";
import { getVersion, nextRelease, uncheckedGates } from "./versions.ts";

// 先比对: 现在的样子和页面看到的一样才执行

/** 描述版本的状态, 由发布时间和确认时间推出 */
export type VersionState = "open" | "verified" | "released";

/** 描述页面看到的卡片下面一个 Task 的样子 */
export type TaskSeen = { id: string; state: TaskState; assignment: TaskAssignment | null };

/** 描述页面看到的版本里一张卡片的样子 */
export type CardSeen = { id: string; state: CardState };

/** 描述页面看到的一张卡片、一个 Task 或一个版本的样子 */
export type Seen = {
  state: CardState | TaskState | VersionState;
  flags: TaskFlag[];
  /** 谁在做的标记, 没标过是 null; 只有 Task 会带 worktree */
  assignment: TaskAssignment | null;
  /** 最近一条状态历史的编号, 没有历史是 null */
  historyId: number | null;
  /** 下面的每个 Task, 只有卡片带 */
  tasks?: TaskSeen[];
  /** 所属卡片的状态, 只有 Task 带 */
  cardState?: CardState;
  /** 挡着它、还没结束的编号, 只有 Task 带 */
  blockedBy?: string[];
  /** 依赖它、已经开工的编号, 只有 Task 带 */
  startedDependents?: string[];
  /** 目标, 没写是 null, 只有版本带 */
  goal?: string | null;
  /** 怎样算达成, 只有版本带 */
  criteria?: Item[];
  /** 版本里的每张卡片, 只有版本带 */
  cards?: CardSeen[];
  /** 现在发布给的版本号, 只有已确认的版本带 */
  number?: string;
  /** 还没发布过版本, 只有已确认的版本带 */
  firstRelease?: boolean;
  /** 没勾的检查点, 只有已确认的版本带 */
  uncheckedGates?: string[];
  /** 构建号, 没填是 null, 只有已确认的版本带 */
  build?: string | null;
  /** git 标签, 没填是 null, 只有已确认的版本带 */
  tag?: string | null;
};

/** 描述执行了的结果 */
export type Done<T> = { kind: "done"; value: T };

/** 描述没执行的结果: 和页面看到的不一样, 带上现在的样子 */
export type Changed<N> = { kind: "changed"; now: N };

/** 描述没执行的结果: 要改的那一条已经不在列表里, 带上现在的列表 */
export type Gone<N> = { kind: "gone"; now: N };

/** 推出版本的状态 */
export function versionState(row: VersionRow): VersionState {
  if (row.released_at !== null) return "released";
  return row.verified_at === null ? "open" : "verified";
}

/** 按编号读出状态和谁在做的标记, 不存在就抛错 */
function readRow(ctx: Ctx, kind: HistoryKind, id: string) {
  switch (kind) {
    case "card": {
      const row = getRowById(ctx.db, id);
      return { ...row, worktree: null };
    }
    case "task":
      return getTaskById(ctx.db, id);
    case "version": {
      const row = getVersion(ctx, id);
      return { ...row, state: versionState(row), worktree: null };
    }
  }
}

/** 取出一行里谁在做的标记, 没标过是 null */
function assignmentOf(
  row: Pick<TaskRow, "assignee" | "check_result" | "worktree">,
): TaskAssignment | null {
  if (row.assignee === null) return null;
  return { assignee: row.assignee, result: row.check_result, worktree: row.worktree };
}

/** 读出卡片下面每个 Task 现在的样子 */
function tasksSeen({ db }: Ctx, cardId: string): TaskSeen[] {
  return listTasks(db, { cardId }).map((task) => ({
    id: task.id,
    state: task.state,
    assignment: assignmentOf(task),
  }));
}

/** 读出版本比卡片和 Task 多比的几样 */
function versionSeen(ctx: Ctx, row: VersionRow): Partial<Seen> {
  const { goal, criteria, build, tag } = readVersion(versionPaths(ctx.root, row.id).json);
  const seen = {
    // 没写的用 null: 样子经 JSON 从页面回来, undefined 的键会丢
    goal: goal ?? null,
    criteria: criteria ?? [],
    cards: queryCardsByVersion(ctx.db, row.id).map(({ id, state }) => ({ id, state })),
  };
  if (versionState(row) !== "verified") return seen;
  const { number, first } = nextRelease(ctx, row.type);
  return {
    ...seen,
    number,
    // 别的版本先发布了, 算出来的号也可能没变
    firstRelease: first,
    uncheckedGates: uncheckedGates(ctx, row.id),
    build: build ?? null,
    tag: tag ?? null,
  };
}

/** 读出一张卡片、一个 Task 或一个版本现在的样子, 不存在就抛错 */
export function seenOf(ctx: Ctx, kind: HistoryKind, id: string): Seen {
  const { db } = ctx;
  const row = readRow(ctx, kind, id);
  const seen: Seen = {
    state: row.state,
    flags: flagsOf(db, row.id),
    assignment: assignmentOf(row),
    historyId: listHistory(db, kind, row.id).at(-1)?.id ?? null,
  };
  switch (kind) {
    case "card":
      return { ...seen, tasks: tasksSeen(ctx, row.id) };
    case "task":
      return {
        ...seen,
        cardState: getRowById(db, getTaskById(db, row.id).card_id).state,
        blockedBy: listOpenBlockers(db, row.id),
        startedDependents: startedDependents(db, row.id).map((each) => each.id),
      };
    case "version":
      return { ...seen, ...versionSeen(ctx, getVersion(ctx, row.id)) };
  }
}

/** 跟页面看到的一样才执行, 比和执行在同一个事务里 */
export function runIfUnchanged<T>(
  ctx: Ctx,
  kind: HistoryKind,
  id: string,
  seen: Seen,
  run: () => T,
): Done<T> | Changed<Seen> {
  return ctx.db
    .transaction((): Done<T> | Changed<Seen> => {
      const now = seenOf(ctx, kind, id);
      if (!isDeepStrictEqual(now, seen)) return { kind: "changed", now };
      return { kind: "done", value: run() };
    })
    .immediate();
}

/** 正在改的那一项跟页面看到的一样才写 */
export function editIfUnchanged<N, T>(
  read: () => N,
  seen: N,
  write: () => T,
): Done<T> | Changed<N> {
  const now = read();
  if (!isDeepStrictEqual(now, seen)) return { kind: "changed", now };
  return { kind: "done", value: write() };
}

/** 列表跟页面看到的一样才改其中一条, 按这一条的内容找出它现在是第几条交给 write */
export function editItemIfUnchanged<I, T>(
  read: () => I[],
  seen: I[],
  item: I,
  write: (no: number) => T,
): Done<T> | Changed<I[]> | Gone<I[]> {
  const now = read();
  const no = itemNoOf(now, item);
  if (no === undefined) return { kind: "gone", now };
  return editIfUnchanged(
    () => now,
    seen,
    () => write(no),
  );
}
