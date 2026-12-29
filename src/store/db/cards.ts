import type { Assignee, Assignment, CheckResult } from "../../domain/assignee.ts";
import type { CardState, CardType } from "../../domain/card.ts";
import { t } from "../../utils/i18n.ts";
import { now } from "../../utils/time.ts";
import type { Db } from "./db.ts";
import { NotFoundError, normalizeId } from "./ids.ts";

// cards 表的查询和改动

/** 描述 cards 表的一行 */
export type CardRow = {
  id: string;
  type: CardType | null; // 卡片类型, 收件箱里可以为空
  state: CardState;
  epic_id: string | null;
  version: string | null;
  product_bound: 0 | 1;
  locked: 0 | 1;
  confirmed_on: string | null;
  dup_of: string | null;
  created_at: string;
  updated_at: string;
  assignee: Assignee | null; // 谁在核, 没标过是空
  check_result: CheckResult | null; // 核对的结果, 没说是空
};

/** 描述 listCards 的筛选条件 */
export type CardFilter = {
  state?: CardState | readonly CardState[];
  type?: CardType;
  epicId?: string | null;
  version?: string | null;
};

/** 按条件列出卡片 */
export function listCards(db: Db, filter: CardFilter = {}): CardRow[] {
  const clauses: string[] = [];
  const params: (string | null)[] = [];

  if (filter.state !== undefined) {
    const states = typeof filter.state === "string" ? [filter.state] : filter.state;
    if (states.length === 0) {
      return []; // 空数组 = 一个状态都不要, 不发 SQL
    }
    clauses.push(`state IN (${states.map(() => "?").join(", ")})`);
    params.push(...states);
  }
  if (filter.type !== undefined) {
    clauses.push("type = ?");
    params.push(filter.type);
  }
  for (const [column, value] of [
    ["epic_id", filter.epicId],
    ["version", filter.version],
  ] as const) {
    if (value === undefined) continue;
    if (value === null) {
      clauses.push(`${column} IS NULL`);
    } else {
      clauses.push(`${column} = ?`);
      params.push(value);
    }
  }

  const where = clauses.length === 0 ? "" : `WHERE ${clauses.join(" AND ")}`;
  return db
    .prepare(`SELECT * FROM cards ${where} ORDER BY CAST(substr(id, 2) AS INTEGER)`)
    .all(...params) as CardRow[];
}

/** 按编号找卡片, 找不到返回 undefined */
export function findCard(db: Db, cardId: string): CardRow | undefined {
  return db.prepare("SELECT * FROM cards WHERE id = ?").get(normalizeId(cardId)) as
    | CardRow
    | undefined;
}

export function getRowById(db: Db, cardId: string): CardRow {
  const id = normalizeId(cardId);
  const row = db.prepare(`SELECT * FROM cards WHERE id = ?`).get(id) as CardRow | undefined;
  if (!row) {
    throw new NotFoundError(id, t("common.store.cardNotFound", { id }));
  }
  return row;
}

export function updateCardState(db: Db, cardId: string, state: CardState): void {
  const { changes } = db
    .prepare(`UPDATE cards SET state = ?, updated_at = ? WHERE id = ?`)
    .run(state, now(), cardId);

  if (changes === 0) {
    throw new Error(t("common.store.cardNotUpdated", { id: cardId }));
  }
}

/** 修改卡片的类型 */
export function updateCardType(db: Db, cardId: string, type: CardType): void {
  db.prepare(`UPDATE cards SET type = ?, updated_at = ? WHERE id = ?`).run(type, now(), cardId);
}

/** 修改卡片的版本号 */
export function updateCardVersion(db: Db, cardId: string, version: string | null): void {
  db.prepare(`UPDATE cards SET version = ?, updated_at = ? WHERE id = ?`).run(
    version,
    now(),
    cardId,
  );
}

/** 把一个版本的卡片全部改挂到另一个版本 */
export function moveVersionCards(db: Db, from: string, into: string): void {
  db.prepare(`UPDATE cards SET version = ?, updated_at = ? WHERE version = ?`).run(
    into,
    now(),
    from,
  );
}

export function updateCardProductBound(db: Db, cardId: string, product_bound: 0 | 1): void {
  db.prepare(`UPDATE cards SET product_bound = ?, updated_at = ? WHERE id = ?`).run(
    product_bound,
    now(),
    cardId,
  );
}

export function updateCardLocked(db: Db, cardId: string, locked: 0 | 1): void {
  db.prepare(`UPDATE cards SET locked = ?, updated_at = ? WHERE id = ?`).run(locked, now(), cardId);
}

/** 修改卡片的分组 */
export function updateCardEpic(db: Db, cardId: string, epicId: string | null): void {
  db.prepare(`UPDATE cards SET epic_id = ?, updated_at = ? WHERE id = ?`).run(
    epicId,
    now(),
    cardId,
  );
}

/** 写入卡片的确认于 */
export function updateCardConfirmedOn(db: Db, cardId: string, confirmedOn: string): void {
  db.prepare(`UPDATE cards SET confirmed_on = ?, updated_at = ? WHERE id = ?`).run(
    confirmedOn,
    now(),
    cardId,
  );
}

/** 修改卡片上谁在核的标记, 给 null 就清掉 */
export function updateCardAssignment(db: Db, cardId: string, assignment: Assignment | null): void {
  db.prepare(`UPDATE cards SET assignee = ?, check_result = ?, updated_at = ? WHERE id = ?`).run(
    assignment?.assignee ?? null,
    assignment?.result ?? null,
    now(),
    cardId,
  );
}

/** 写入卡片的重复于 */
export function updateCardDupOf(db: Db, cardId: string, dupOf: string): void {
  db.prepare(`UPDATE cards SET dup_of = ?, updated_at = ? WHERE id = ?`).run(dupOf, now(), cardId);
}

/** 删掉一张卡片在库里的全部记录 */
export function rmCard(db: Db, cardId: string): void {
  db.prepare(`DELETE FROM flags WHERE object_id = ?`).run(cardId);
  db.prepare(`DELETE FROM links WHERE object_id = ? OR target = ?`).run(cardId, cardId);
  db.prepare(`DELETE FROM blocks WHERE blocked_id = ? OR blocker_id = ?`).run(cardId, cardId);
  db.prepare(`DELETE FROM history WHERE kind = 'card' AND object_id = ?`).run(cardId);
  db.prepare(`DELETE FROM cards WHERE id = ?`).run(cardId);
}
