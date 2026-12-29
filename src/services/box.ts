import type { CardType } from "../domain/card.ts";
import { listOpenBlockers } from "../store/db/blocks.ts";
import {
  type CardRow,
  getRowById,
  listCards,
  updateCardState,
  updateCardType,
} from "../store/db/cards.ts";
import type { Db } from "../store/db/db.ts";
import { listEpics } from "../store/db/epics.ts";
import { insertHistory } from "../store/db/history.ts";
import { listLinks } from "../store/db/links.ts";
import { cardPaths } from "../store/paths.ts";
import { type Card, readCard } from "../store/schemas/card.ts";
import { t } from "../utils/i18n.ts";
import type { Ctx } from "./context.ts";
import { type EpicHead, epicHeads } from "./epics.ts";

// 收件箱的用例: 列出、过目、接收进待办池

/** 描述收件箱列表里的一张卡 */
export type BoxRow = {
  id: string;
  type: CardType | null;
  title: string;
  /** 挡着它、还没结束的编号 */
  blockers: string[];
  /** 关联的目标 */
  links: string[];
};

/** 描述一个分组下的一段卡片 */
export type BoxGroup = { epic: EpicHead; rows: BoxRow[] };

/** 返回收件箱里的卡片, 按分组分段 */
//todo: 需要让其支持更好的排列 (时间排列之类的,加个sort逻辑就行)
export function inboxGroups(ctx: Ctx): BoxGroup[] {
  const { db, root } = ctx;
  const cards = listCards(db, { state: "inbox" });
  const toRow = (card: CardRow): BoxRow => ({
    id: card.id,
    type: card.type,
    title: readCard(cardPaths(root, card.id).json).title,
    blockers: listOpenBlockers(db, card.id),
    links: listLinks(db, card.id),
  });
  const groups: BoxGroup[] = epicHeads(db).map((epic) => ({
    epic,
    rows: cards.filter((c) => c.epic_id === epic.id).map(toRow),
  }));
  groups.push({ epic: null, rows: cards.filter((c) => c.epic_id === null).map(toRow) });
  return groups;
}

/** 把卡片从收件箱移进待办池 */
function moveToPool(db: Db, id: string): void {
  updateCardState(db, id, "pool");
  insertHistory(db, { kind: "card", objectId: id, from: "inbox", to: "pool" });
}

/** 返回收件箱里每张卡的行、内容和分组 */
export function inboxCards(
  ctx: Ctx,
): { row: CardRow; card: Card; epic: { id: string; name: string } | null }[] {
  const epics = new Map(listEpics(ctx.db).map((e) => [e.id, { id: e.id, name: e.name }]));
  return listCards(ctx.db, { state: "inbox" }).map((row) => ({
    row,
    card: readCard(cardPaths(ctx.root, row.id).json),
    epic: row.epic_id === null ? null : (epics.get(row.epic_id) ?? null),
  }));
}

/** 把过目时挑中的卡片移进待办池 */
export function commitTriage(ctx: Ctx, picked: { id: string; type: CardType }[]): void {
  const { db } = ctx;
  db.transaction(() => {
    for (const p of picked) {
      if (getRowById(db, p.id).type !== p.type) updateCardType(db, p.id, p.type);
      moveToPool(db, p.id);
    }
  }).immediate();
}

/** 把卡片接收进待办池, 不能就抛错 */
export function acceptCards(ctx: Ctx, ids: string[]): { id: string; title: string }[] {
  const { db, root } = ctx;
  const rows = ids.map((id) => getRowById(db, id));
  for (const row of rows) {
    if (row.state !== "inbox") throw new Error(t("box.notInInbox", { id: row.id }));
    if (row.type === null) throw new Error(t("box.noType", { id: row.id }));
  }
  db.transaction(() => {
    for (const row of rows) moveToPool(db, row.id);
  }).immediate();
  return rows.map((row) => ({ id: row.id, title: readCard(cardPaths(root, row.id).json).title }));
}
