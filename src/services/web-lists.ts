import type { Assignment } from "../domain/assignee.ts";
import { type CardState, type CardType, TERMINAL_STATES } from "../domain/card.ts";
import {
  TASK_STATES,
  TASK_TERMINAL_STATES,
  type TaskAssignment,
  type TaskFlag,
  type TaskState,
} from "../domain/task.ts";
import type { VersionType } from "../domain/version.ts";
import { listOpenBlockers } from "../store/db/blocks.ts";
import { type CardFilter, type CardRow, listCards } from "../store/db/cards.ts";
import { listEpics } from "../store/db/epics.ts";
import { listLinks } from "../store/db/links.ts";
import { listTasks, type TaskRow } from "../store/db/tasks.ts";
import { listVersions, queryCardsByVersion } from "../store/db/versions.ts";
import { cardPaths, taskPaths, versionPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { readTask } from "../store/schemas/task.ts";
import { readVersion } from "../store/schemas/version.ts";
import { type CardBrief, cardBrief } from "./briefs.ts";
import { checkRecordsOf, type ListedCheckRecord } from "./check-records.ts";
import type { Ctx } from "./context.ts";
import { hiddenVersionIds } from "./focus.ts";
import { POOL_STATES, poolOrder } from "./pool.ts";
import { listObjects, type ObjectBrief } from "./related.ts";
import { delayedCardIds, isDeveloping, shownAssignment, taskFlag, taskGaps } from "./tasks.ts";
import { type VersionState, versionState } from "./unchanged.ts";
import { getVersion, nextRelease } from "./versions.ts";

// 网页的卡片列表页、Task 页、版本页、侧栏的数字和搜索要的数据

/** 描述一行里的版本, 没有版本是 null */
export type RowVersion =
  | { kind: "product" }
  | { kind: "unreleased"; id: string; type: VersionType }
  | { kind: "released"; id: string; number: string }
  | null;

/** 查好全部版本, 返回按卡片取版本的函数 */
export function versionLookup({ db }: Ctx): (card: CardRow) => RowVersion {
  const versions = new Map<string, RowVersion>(
    listVersions(db).map(({ id, number, type }) => [
      id,
      number === null ? { kind: "unreleased", id, type } : { kind: "released", id, number },
    ]),
  );
  return (card) => {
    if (card.product_bound === 1) return { kind: "product" };
    return card.version === null ? null : (versions.get(card.version) ?? null);
  };
}

/** 列出卡片, 去掉没聚焦的版本里的 */
export function shownCards(ctx: Ctx, filter?: CardFilter): CardRow[] {
  const hidden = hiddenVersionIds(ctx);
  return listCards(ctx.db, filter).filter(
    ({ version }) => version === null || !hidden.has(version),
  );
}

/** 列出卡片列表页看得到的卡片 */
function poolCards(ctx: Ctx, withEnded: boolean): CardRow[] {
  return shownCards(ctx, {
    state: POOL_STATES.filter((state) => withEnded || !TERMINAL_STATES.includes(state)),
  });
}

/** 列出 Task 页看得到的 Task 和所属卡片 */
export function shownTasks(ctx: Ctx, withEnded: boolean): { task: TaskRow; card: CardRow }[] {
  const cards = new Map(shownCards(ctx).map((card) => [card.id, card]));
  const states = TASK_STATES.filter((state) => withEnded || !TASK_TERMINAL_STATES.includes(state));
  return listTasks(ctx.db, { state: states }).flatMap((task) => {
    const card = cards.get(task.card_id);
    return card === undefined ? [] : [{ task, card }];
  });
}

// ---------- 卡片列表页 ----------

/** 描述卡片列表页的一行 */
export type PoolListRow = {
  id: string;
  title: string;
  type: CardType | null;
  state: CardState;
  /** 推迟过, 还没挑回版本 */
  delayed: boolean;
  /** 谁在核的标记, 没标过是 null */
  assignment: Assignment | null;
  /** 分组, 未分组是 null */
  epic: { id: string; name: string } | null;
  version: RowVersion;
  /** 挡着它、还没结束的编号 */
  blockers: string[];
  /** 关联的目标 */
  links: string[];
};

/** 列出卡片列表页的行: 按分组的先后, 未分组的在最后, 组里和 pool ls 一样排 */
export function listPoolRows(ctx: Ctx, withEnded: boolean): PoolListRow[] {
  const { db, root } = ctx;
  const cards = poolCards(ctx, withEnded).toSorted(poolOrder(db));
  const versionOf = versionLookup(ctx);
  const delayedCards = delayedCardIds(ctx);
  const epics = listEpics(db).map(({ id, name }) => ({ id, name }));
  return [...epics, null].flatMap((epic) =>
    cards
      .filter((card) => card.epic_id === (epic?.id ?? null))
      .map((card) => ({
        id: card.id,
        title: readCard(cardPaths(root, card.id).json).title,
        type: card.type,
        state: card.state,
        delayed: delayedCards.has(card.id),
        assignment:
          card.assignee === null ? null : { assignee: card.assignee, result: card.check_result },
        epic,
        version: versionOf(card),
        blockers: listOpenBlockers(db, card.id),
        links: listLinks(db, card.id),
      })),
  );
}

// ---------- Task 页 ----------

/** 描述待开始的 Task 现在为什么开始不了, 两样都没有就是能开始 */
export type StartGaps = {
  /** 挡着它、还没结束的编号 */
  blockedBy: string[];
  /** 所属卡片不在开发中 */
  cardNotDeveloping: boolean;
};

/** 描述 Task 页的一行 */
export type TaskListRow = {
  id: string;
  title: string;
  state: TaskState;
  /** 随卡片推迟或待审查, 没有是 undefined */
  flag: TaskFlag | undefined;
  /** 要显示的谁在做的标记, 没有是 undefined */
  assignment: TaskAssignment | undefined;
  card: { id: string; title: string; state: CardState; version: RowVersion };
  /** 只有待开始的带 */
  startGaps?: StartGaps;
};

/** 查出待开始的 Task 现在为什么开始不了 */
function startGapsOf(ctx: Ctx, id: string): StartGaps {
  const { card, blockedBy } = taskGaps(ctx, id);
  return { blockedBy, cardNotDeveloping: !isDeveloping(card) };
}

/** 列出 Task 页的行, 按编号 */
export function listTaskRows(ctx: Ctx, withEnded: boolean): TaskListRow[] {
  const { root } = ctx;
  const versionOf = versionLookup(ctx);
  // 同一张卡的几个 Task 只读一次 card.json
  const owners = new Map<string, TaskListRow["card"]>();
  const ownerOf = (card: CardRow) => {
    let owner = owners.get(card.id);
    if (owner === undefined) {
      const { title } = readCard(cardPaths(root, card.id).json);
      owner = { id: card.id, title, state: card.state, version: versionOf(card) };
      owners.set(card.id, owner);
    }
    return owner;
  };
  return shownTasks(ctx, withEnded).map(({ task, card }) => ({
    id: task.id,
    title: readTask(taskPaths(root, card.id, task.id).json).title,
    state: task.state,
    flag: taskFlag(ctx, task.id),
    assignment: shownAssignment(task),
    card: ownerOf(card),
    ...(task.state === "todo" && { startGaps: startGapsOf(ctx, task.id) }),
  }));
}

// ---------- 版本页 ----------

/** 描述版本页在版本详情之外要的内容 */
export type VersionPageData = {
  /** 版本里的卡片, 已发布的也有 */
  cards: CardBrief[];
  /** 核对记录, 自己的在前, 合并进来的在后 */
  checkRecords: ListedCheckRecord[];
  /** 现在发布给的版本号和上一个版本号, 没发布过时 previous 是 null; 只有已确认的带 */
  release?: { number: string; previous: string | null };
};

/** 算出版本现在发布给的版本号和上一个版本号 */
function releaseOf(ctx: Ctx, type: VersionType): { number: string; previous: string | null } {
  const { base, number, first } = nextRelease(ctx, type);
  return { number, previous: first ? null : base };
}

/** 读出版本页在版本详情之外要的内容, 版本不存在就抛错 */
export function versionPageData(ctx: Ctx, ref: string): VersionPageData {
  const row = getVersion(ctx, ref);
  return {
    cards: queryCardsByVersion(ctx.db, row.id).map((card) => cardBrief(ctx, card)),
    checkRecords: checkRecordsOf(ctx, "version", row.id),
    ...(versionState(row) === "verified" && { release: releaseOf(ctx, row.type) }),
  };
}

// ---------- 侧栏的数字 ----------

/** 描述侧栏的数字 */
export type SidebarCounts = { inbox: number; pool: number; tasks: number };

/** 数出收件箱、卡片列表页、Task 页没结束的行; 不读卡片和 Task 的 JSON, 坏了也数得出 */
export function sidebarCounts(ctx: Ctx): SidebarCounts {
  return {
    inbox: listCards(ctx.db, { state: "inbox" }).length,
    pool: poolCards(ctx, false).length,
    tasks: shownTasks(ctx, false).length,
  };
}

// ---------- 搜索 ----------

/** 描述搜索里的一个版本, 没发布的版本号是 null */
export type VersionBrief = {
  id: string;
  number: string | null;
  goal?: string;
  state: VersionState;
};

/** 描述搜索的数据 */
export type SearchData = {
  /** 卡片和 Task */
  objects: ObjectBrief[];
  versions: VersionBrief[];
};

/** 列出全部卡片、Task 和版本, 新加的在前 */
export function searchData(ctx: Ctx): SearchData {
  const versions = listVersions(ctx.db).toSorted(
    (a, b) => Number(b.id.slice(1)) - Number(a.id.slice(1)),
  );
  return {
    objects: listObjects(ctx),
    versions: versions.map((version) => ({
      id: version.id,
      number: version.number,
      goal: readVersion(versionPaths(ctx.root, version.id).json).goal,
      state: versionState(version),
    })),
  };
}
