import type { Assignment } from "../domain/assignee.ts";
import { CARD_STATES, type CardState, type CardType, TERMINAL_STATES } from "../domain/card.ts";
import { listOpenBlockers } from "../store/db/blocks.ts";
import { type CardFilter, type CardRow, listCards } from "../store/db/cards.ts";
import type { Db } from "../store/db/db.ts";
import { findEpic } from "../store/db/epics.ts";
import { normalizeId } from "../store/db/ids.ts";
import { listLinks } from "../store/db/links.ts";
import { findVersion } from "../store/db/versions.ts";
import { cardPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { t } from "../utils/i18n.ts";
import { cardVersion, versionRanks } from "./briefs.ts";
import type { Ctx } from "./context.ts";
import { type EpicHead, epicHeads } from "./epics.ts";

// 待办池的列表

/** 列出待办池里的状态 */
export const POOL_STATES = CARD_STATES.filter((s) => s !== "inbox");
/** 待办池里还没结束的状态 (去掉dropped和done)*/
const OPEN_STATES = POOL_STATES.filter((s) => !TERMINAL_STATES.includes(s));

/** 描述待办池列表里的一行 */
export type PoolRow = {
  id: string;
  type: CardType | null;
  title: string;
  state: CardState;
  /** 谁在核的标记, 没标过是 null */
  assignment: Assignment | null;
  /** 版本: 已发布的写版本号, 没发布的写编号, 绑定产品层的是 "product" */
  version: string | null;
  /** 挡着它、还没结束的编号 */
  blockers: string[];
  /** 关联的目标 */
  links: string[];
};

/** 描述一个分组下的一段卡片 */
export type PoolGroup = { epic: EpicHead; rows: PoolRow[] };

export type PoolFilter = {
  type?: CardType;
  epic?: string;
  state?: CardState;
  in?: string;
  all?: boolean;
};

/** 查好版本, 返回比较两张卡片的函数: 先按状态, 再按版本类型, 再按编号 */
export function poolOrder(db: Db): (a: CardRow, b: CardRow) => number {
  const rankOf = versionRanks(db);
  return (a, b) =>
    CARD_STATES.indexOf(a.state) - CARD_STATES.indexOf(b.state) ||
    rankOf(a) - rankOf(b) ||
    Number(a.id.slice(1)) - Number(b.id.slice(1));
}

/** 按条件筛出待办池里的卡片, 按分组分段 */
export function poolGroups(ctx: Ctx, options: PoolFilter): PoolGroup[] {
  const { db, root } = ctx;
  const filter: CardFilter = {
    state: options.state ?? (options.all ? POOL_STATES : OPEN_STATES),
    type: options.type,
  };
  if (options.epic !== undefined) {
    const epic = findEpic(db, options.epic);
    if (!epic) throw new Error(t("epic.notFound", { id: options.epic }));
    filter.epicId = epic.id;
  }
  if (options.in !== undefined) {
    const version = findVersion(db, options.in);
    if (!version) throw new Error(t("pool.versionNotFound", { version: normalizeId(options.in) }));
    filter.version = version.id;
  }

  const rows = listCards(db, filter).toSorted(poolOrder(db));
  const toRow = (row: CardRow): PoolRow => ({
    id: row.id,
    type: row.type,
    title: readCard(cardPaths(root, row.id).json).title,
    state: row.state,
    assignment: row.assignee === null ? null : { assignee: row.assignee, result: row.check_result },
    version: cardVersion(ctx, row),
    blockers: listOpenBlockers(db, row.id),
    links: listLinks(db, row.id),
  });
  //将epic与card匹配, 放入一个groups, 允许某个epic下 rows为null
  const section = (epic: EpicHead, own: CardRow[]): PoolGroup => ({
    epic,
    rows: own.map(toRow),
  });
  const groups = epicHeads(db).map((epic) =>
    section(
      epic,
      rows.filter((r) => r.epic_id === epic.id),
    ),
  );
  // 把没有归属 epic 的卡片也作为一个分组
  groups.push(
    section(
      null,
      rows.filter((r) => r.epic_id === null),
    ),
  );
  return groups;
}
