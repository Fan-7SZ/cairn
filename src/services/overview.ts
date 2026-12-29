import type { Assignee, Assignment, CheckResult } from "../domain/assignee.ts";
import type { CardState } from "../domain/card.ts";
import type { TaskState } from "../domain/task.ts";
import { versionTypeRank } from "../domain/version.ts";
import { type CardFilter, type CardRow, listCards } from "../store/db/cards.ts";
import type { TaskRow } from "../store/db/tasks.ts";
import { listVersions, type VersionRow } from "../store/db/versions.ts";
import { cardPaths, taskPaths, versionPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { readTask } from "../store/schemas/task.ts";
import { readVersion } from "../store/schemas/version.ts";
import { versionRanks } from "./briefs.ts";
import { openTasks } from "./cards.ts";
import type { Ctx } from "./context.ts";
import { hiddenVersionIds } from "./focus.ts";
import { hasNewCards } from "./inbox.ts";
import { shownAssignment } from "./tasks.ts";
import { type VersionState, versionState } from "./unchanged.ts";
import { uncheckedGates } from "./versions.ts";
import { type RowVersion, shownCards, shownTasks, versionLookup } from "./web-lists.ts";

// 网页的现状: 需要留意、正在处理各有哪几行; 先只查库选出行, 再读 JSON 补上内容

/** 描述需要留意的一行等着什么: 核对停下来的标记, 或者下一步能做的 */
export type AttentionLabel = Assignment | "needsCheck" | "canRelease" | "canValidate";

type Task = { kind: "task"; row: TaskRow };
type Card = { kind: "card"; row: CardRow };
type Version = { kind: "version"; row: VersionRow };

/** 描述选出来的一个 Task、一张卡片或一个版本 */
type Picked = Task | Card | Version;

type PickedAttention =
  | (Picked & { label: AttentionLabel })
  /** 收件箱里的卡片合成一行 */
  | { kind: "inbox"; count: number };

type PickedActive = Picked & { assignment: Assignment | undefined };

// ---------- 选行 ----------

/** 取出一行上谁在核的标记, 没标过是 undefined */
function assignmentOf(row: {
  assignee: Assignee | null;
  check_result: CheckResult | null;
}): Assignment | undefined {
  return row.assignee === null ? undefined : { assignee: row.assignee, result: row.check_result };
}

/** 判断是不是 agent 或子 agent 正在做、正在核 */
function isWorking(assignment: Assignment | undefined): boolean {
  return assignment !== undefined && assignment.assignee !== "user";
}

/** 列出看得到的卡片, 按版本类型再按编号 */
function cardsByType(ctx: Ctx, filter?: CardFilter): CardRow[] {
  const rankOf = versionRanks(ctx.db);
  return shownCards(ctx, filter).toSorted((a, b) => rankOf(a) - rankOf(b));
}

/** 列出开发中的卡片下没结束的 Task, 按所属卡片的版本类型再按编号 */
function developingTasks(ctx: Ctx): TaskRow[] {
  const rankOf = versionRanks(ctx.db);
  return shownTasks(ctx, false)
    .filter(({ card }) => card.state === "developing")
    .toSorted((a, b) => rankOf(a.card) - rankOf(b.card))
    .map(({ task }) => task);
}

/** 列出聚焦的、没发布的版本, 按类型再按编号 */
function openVersions(ctx: Ctx): VersionRow[] {
  const hidden = hiddenVersionIds(ctx);
  return listVersions(ctx.db)
    .filter((version) => version.released_at === null && !hidden.has(version.id))
    .toSorted(
      (a, b) =>
        versionTypeRank(a.type) - versionTypeRank(b.type) ||
        Number(a.id.slice(1)) - Number(b.id.slice(1)),
    );
}

/** 返回验证中的 Task、确认中的卡片等着什么, agent 在核的是 undefined */
function checkLabel(assignment: Assignment | undefined): AttentionLabel | undefined {
  if (assignment === undefined) return "needsCheck";
  return isWorking(assignment) ? undefined : assignment;
}

/** 返回没发布的版本等着什么, agent 在核的、没标过也没确认的是 undefined */
function versionLabel(version: VersionRow): AttentionLabel | undefined {
  const assignment = assignmentOf(version);
  if (isWorking(assignment)) return undefined;
  const passed = assignment === undefined || assignment.result === "passed";
  return passed && versionState(version) === "verified" ? "canRelease" : assignment;
}

/** 返回卡片等着什么, 不用留意的是 undefined */
function cardLabel({ db }: Ctx, card: CardRow): AttentionLabel | undefined {
  switch (card.state) {
    case "validating":
      return checkLabel(assignmentOf(card));
    case "developing":
      return openTasks(db, card.id).length === 0 ? "canValidate" : undefined;
    default:
      return undefined;
  }
}

/** 返回标签排在第几 */
function labelRank(label: AttentionLabel): number {
  switch (label) {
    case "needsCheck":
      return 3;
    case "canRelease":
      return 4;
    case "canValidate":
      return 5;
    default:
      switch (label.result) {
        case null:
          return 0;
        case "failed":
          return 1;
        case "passed":
          return 2;
      }
  }
}

/** 选出需要留意的行: 按标签, 一样的先 Task、再卡片、再版本, 各自按版本类型再按编号; 收件箱在最后 */
function pickAttention(ctx: Ctx): PickedAttention[] {
  const withLabel = <T extends Picked>(picked: T, label: AttentionLabel | undefined) =>
    label === undefined ? [] : [{ ...picked, label }];
  const rows = [
    ...developingTasks(ctx)
      .filter((row) => row.state === "verifying")
      .flatMap((row) => withLabel({ kind: "task", row }, checkLabel(shownAssignment(row)))),
    ...cardsByType(ctx).flatMap((row) => withLabel({ kind: "card", row }, cardLabel(ctx, row))),
    ...openVersions(ctx).flatMap((row) => withLabel({ kind: "version", row }, versionLabel(row))),
  ].toSorted((a, b) => labelRank(a.label) - labelRank(b.label));
  const count = listCards(ctx.db, { state: "inbox" }).length;
  return count === 0 ? rows : [...rows, { kind: "inbox", count }];
}

/** 选出正在处理的行: agent 在核的版本和卡片, 再是开发中到探索中的卡片, 开发中的后面跟着它的 Task; 状态一样的按版本类型再按编号 */
function pickActive(ctx: Ctx): PickedActive[] {
  const tasks = developingTasks(ctx)
    .map((row) => ({ kind: "task" as const, row, assignment: shownAssignment(row) }))
    .filter(({ row, assignment }) => row.state === "doing" || isWorking(assignment));
  const cardsIn = (state: CardState) =>
    cardsByType(ctx, { state }).map((row) => ({
      kind: "card" as const,
      row,
      assignment: assignmentOf(row),
    }));
  return [
    ...openVersions(ctx)
      .map((row) => ({ kind: "version" as const, row, assignment: assignmentOf(row) }))
      .filter(({ assignment }) => isWorking(assignment)),
    ...cardsIn("validating").filter(({ assignment }) => isWorking(assignment)),
    ...cardsIn("developing")
      .filter(({ row }) => openTasks(ctx.db, row.id).length > 0)
      .flatMap((card) => [card, ...tasks.filter(({ row }) => row.card_id === card.row.id)]),
    ...cardsIn("discussing"),
    ...cardsIn("refining"),
    ...cardsIn("exploring"),
  ];
}

/** 数出需要留意的行; 不读 JSON, 坏了也数得出 */
export function countAttention(ctx: Ctx): number {
  return pickAttention(ctx).length;
}

// ---------- 补内容 ----------

/** 描述一个 Task, card 是所属卡片的编号 */
export type OverviewTask = { kind: "task"; id: string; title: string; card: string };
export type OverviewCard = { kind: "card"; id: string; title: string; version: RowVersion };
/** 描述一个版本, 没写目标是 undefined */
export type OverviewVersion = {
  kind: "version";
  id: string;
  goal: string | undefined;
  state: VersionState;
};

/** 描述需要留意的一行 */
export type AttentionRow =
  | ((OverviewTask | OverviewCard) & { label: AttentionLabel })
  /** uncheckedGates 是没勾的检查点有几个, 只有可以发布的带 */
  | (OverviewVersion & { label: AttentionLabel; uncheckedGates?: number })
  /** hasNew 是上次打开收件箱以后有没有新来的卡片 */
  | { kind: "inbox"; count: number; hasNew: boolean };

/** 描述正在处理的一行, Task 缩进在它的卡片下面 */
export type ActiveRow = (
  | (OverviewTask & { state: TaskState; indented: true })
  | (OverviewCard & { state: CardState })
  | OverviewVersion
) & {
  /** 谁在做的标记, 没有是 undefined */
  assignment: Assignment | undefined;
};

/** 描述现状的两块 */
export type Overview = { attention: AttentionRow[]; active: ActiveRow[] };

/** 列出现状的两块, 都排好了序 */
export function listOverview(ctx: Ctx): Overview {
  const { root } = ctx;
  const versionOf = versionLookup(ctx);

  const readTaskRow = ({ id, card_id }: TaskRow): OverviewTask => ({
    kind: "task",
    id,
    title: readTask(taskPaths(root, card_id, id).json).title,
    card: card_id,
  });
  const readCardRow = (row: CardRow): OverviewCard => ({
    kind: "card",
    id: row.id,
    title: readCard(cardPaths(root, row.id).json).title,
    version: versionOf(row),
  });
  const readVersionRow = (row: VersionRow): OverviewVersion => ({
    kind: "version",
    id: row.id,
    goal: readVersion(versionPaths(root, row.id).json).goal,
    state: versionState(row),
  });

  const attentionRow = (picked: PickedAttention): AttentionRow => {
    switch (picked.kind) {
      case "task":
        return { ...readTaskRow(picked.row), label: picked.label };
      case "card":
        return { ...readCardRow(picked.row), label: picked.label };
      case "version":
        return {
          ...readVersionRow(picked.row),
          label: picked.label,
          ...(picked.label === "canRelease" && {
            uncheckedGates: uncheckedGates(ctx, picked.row.id).length,
          }),
        };
      case "inbox":
        return { ...picked, hasNew: hasNewCards(ctx) };
    }
  };
  const activeRow = (picked: PickedActive): ActiveRow => {
    const { assignment } = picked;
    switch (picked.kind) {
      case "task":
        return { ...readTaskRow(picked.row), state: picked.row.state, indented: true, assignment };
      case "card":
        return { ...readCardRow(picked.row), state: picked.row.state, assignment };
      case "version":
        return { ...readVersionRow(picked.row), assignment };
    }
  };
  return {
    attention: pickAttention(ctx).map(attentionRow),
    active: pickActive(ctx).map(activeRow),
  };
}
