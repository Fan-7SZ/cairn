import { TERMINAL_STATES } from "../domain/card.ts";
import { createEpic } from "../store/create.ts";
import { type CardRow, getRowById, listCards, updateCardEpic } from "../store/db/cards.ts";
import type { Db } from "../store/db/db.ts";
import {
  deleteEpic,
  type EpicRow,
  findEpic,
  isEpicId,
  listEpics,
  setEpicDescription,
  setEpicName,
} from "../store/db/epics.ts";
import { NotFoundError } from "../store/db/ids.ts";
import { t } from "../utils/i18n.ts";
import { type CardBrief, cardBrief } from "./briefs.ts";
import type { Ctx } from "./context.ts";

// 分组的用例: 建、改、看、删、挪卡片

/** 描述分组段的头, null 是未分组 */
export type EpicHead = { id: string; name: string; description: string | null } | null;

/** 返回全部分组的编号、名称和描述 */
export function epicHeads(db: Db): NonNullable<EpicHead>[] {
  return listEpics(db).map((e) => ({ id: e.id, name: e.name, description: e.description }));
}

// ---------- 加卡片时的 -e ----------

/** 描述用已有的分组还是新建 */
export type EpicPlan = { kind: "found"; id: string } | { kind: "new-name"; name: string };

/** 按输入定下用哪个分组, 编号查不到或名称查不到又不能新建就抛错 */
export function planEpic(db: Db, ref: string, allowNew: boolean): EpicPlan {
  const found = findEpic(db, ref);
  if (found) return { kind: "found", id: found.id };
  if (isEpicId(ref) || !allowNew) throw new Error(t("epic.notFound", { id: ref }));
  return { kind: "new-name", name: ref };
}

/** 新建分组或改已有分组的描述, 返回分组编号 */
export function commitEpic(db: Db, plan: EpicPlan, epicDesc: string | undefined): string {
  if (plan.kind === "new-name") return createEpic(db, plan.name, epicDesc);
  if (epicDesc !== undefined) setEpicDescription(db, plan.id, epicDesc);
  return plan.id;
}

// ---------- epic 命令 ----------

/** 找分组, 找不到抛错 */
function getEpic(db: Db, ref: string): EpicRow {
  const epic = findEpic(db, ref);
  if (!epic) throw new NotFoundError(ref, t("epic.notFound", { id: ref }));
  return epic;
}

/** 检查分组名称不像编号, 像就抛错 */
export function requireEpicName(name: string): void {
  if (isEpicId(name)) throw new Error(t("epic.nameLooksLikeId", { name }));
}

/** 新建分组, 返回编号 */
export function addEpic(ctx: Ctx, name: string, desc?: string): string {
  requireEpicName(name);
  if (findEpic(ctx.db, name)) throw new Error(t("epic.alreadyExists", { name }));
  return createEpic(ctx.db, name, desc);
}

/** 修改分组的名称或描述, desc 是 null 就去掉描述 */
export function updateEpic(
  ctx: Ctx,
  ref: string,
  change: { name?: string; desc?: string | null },
): string {
  const { db } = ctx;
  const epic = getEpic(db, ref);
  if (change.name !== undefined) {
    const taken = findEpic(db, change.name);
    if (taken && taken.id !== epic.id) {
      throw new Error(t("epic.alreadyExists", { name: change.name }));
    }
  }
  db.transaction(() => {
    if (change.name !== undefined) setEpicName(db, epic.id, change.name);
    if (change.desc !== undefined) setEpicDescription(db, epic.id, change.desc);
  }).immediate();
  return epic.id;
}

/** 描述一个分组和它的卡片数 */
export type EpicSummary = { id: string; name: string; description: string | null; cards: number };

export function listEpicSummaries(ctx: Ctx): EpicSummary[] {
  return listEpics(ctx.db).map((e) => ({
    id: e.id,
    name: e.name,
    description: e.description,
    cards: listCards(ctx.db, { epicId: e.id }).length,
  }));
}

/** 描述一个分组和它的全部卡片 */
export type EpicWithCards = NonNullable<EpicHead> & { cards: CardBrief[] };

/** 列出全部分组和各自的全部卡片, 没结束的在前, 其次新加的在前 */
export function listEpicsWithCards(ctx: Ctx): EpicWithCards[] {
  const ended = (row: CardRow) => Number(TERMINAL_STATES.includes(row.state));
  return epicHeads(ctx.db).map((epic) => ({
    ...epic,
    cards: listCards(ctx.db, { epicId: epic.id })
      .toReversed()
      .toSorted((a, b) => ended(a) - ended(b))
      .map((row) => cardBrief(ctx, row)),
  }));
}

/** 描述一个分组的名称和描述 */
export type EpicInfo = { name: string; description: string | null };

/** 读出一个分组的名称和描述, 分组不存在就抛错 */
export function epicInfo({ db }: Ctx, ref: string): EpicInfo {
  const { name, description } = getEpic(db, ref);
  return { name, description };
}

/** 列出一个分组里全部卡片的编号, 分组不存在就抛错 */
export function epicCardIds({ db }: Ctx, ref: string): string[] {
  return listCards(db, { epicId: getEpic(db, ref).id }).map(({ id }) => id);
}

/** 描述一张卡片和它现在的分组, 没有分组是 null */
export type CardWithEpic = CardBrief & { epic: { id: string; name: string } | null };

/** 列出全部卡片和各自的分组, 新加的在前 */
export function listCardsWithEpic(ctx: Ctx): CardWithEpic[] {
  const epics = new Map(listEpics(ctx.db).map(({ id, name }) => [id, { id, name }]));
  return listCards(ctx.db)
    .toReversed()
    .map((row) => ({ ...cardBrief(ctx, row), epic: epics.get(row.epic_id ?? "") ?? null }));
}

/** 把卡片加进分组 */
export function attachCards(
  ctx: Ctx,
  ref: string,
  ids: string[],
): { epicId: string; cards: { id: string; from: string | null }[] } {
  const { db } = ctx;
  const epic = getEpic(db, ref);
  const rows: CardRow[] = ids.map((id) => getRowById(db, id));
  for (const row of rows) {
    if (row.epic_id === epic.id) {
      throw new Error(t("epic.alreadyIn", { card: row.id, epic: epic.id }));
    }
  }
  db.transaction(() => {
    for (const row of rows) updateCardEpic(db, row.id, epic.id);
  }).immediate();
  return { epicId: epic.id, cards: rows.map((r) => ({ id: r.id, from: r.epic_id })) };
}

/** 把卡片移出分组 */
export function detachCards(
  ctx: Ctx,
  ref: string,
  ids: string[],
): { epicId: string; cards: string[] } {
  const { db } = ctx;
  const epic = getEpic(db, ref);
  const rows = ids.map((id) => getRowById(db, id));
  for (const row of rows) {
    if (row.epic_id !== epic.id) {
      throw new Error(t("epic.notIn", { card: row.id, epic: epic.id }));
    }
  }
  db.transaction(() => {
    for (const row of rows) updateCardEpic(db, row.id, null);
  }).immediate();
  return { epicId: epic.id, cards: rows.map((r) => r.id) };
}

/** 把一个分组的卡片改成 ids 这几张, 有一张不存在就一张都不改 */
export function changeEpicCards(ctx: Ctx, ref: string, ids: string[]): void {
  ctx.db
    .transaction(() => {
      const now = epicCardIds(ctx, ref);
      const removed = now.filter((id) => !ids.includes(id));
      const added = ids.filter((id) => !now.includes(id));
      detachCards(ctx, ref, removed);
      attachCards(ctx, ref, added);
    })
    .immediate();
}

/** 删除一个分组, 还有卡片就抛错 */
export function removeEpic(ctx: Ctx, ref: string): { id: string; name: string } {
  const { db } = ctx;
  const epic = getEpic(db, ref);
  const cards = epicCardIds(ctx, epic.id);
  if (cards.length > 0) {
    throw new Error(
      t("epic.stillHasCards", {
        id: epic.id,
        total: cards.length,
        cards: cards.join(" "),
      }),
    );
  }
  deleteEpic(db, epic.id);
  return { id: epic.id, name: epic.name };
}
