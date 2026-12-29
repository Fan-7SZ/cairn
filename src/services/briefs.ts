import type { CardState, CardType } from "../domain/card.ts";
import { versionLabel, versionTypeRank } from "../domain/version.ts";
import { type DependencyNode, endedState } from "../store/db/blocks.ts";
import type { CardRow } from "../store/db/cards.ts";
import type { Db } from "../store/db/db.ts";
import { findVersion, listVersions } from "../store/db/versions.ts";
import { cardPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { findTitle } from "../store/titles.ts";
import { t } from "../utils/i18n.ts";
import type { Ctx } from "./context.ts";

// 几个用例共用的卡片简要信息和查表函数

export type CardBrief = { id: string; title: string; state: CardState; type: CardType | null };

export function cardBrief(ctx: Ctx, row: CardRow): CardBrief {
  return {
    id: row.id,
    title: readCard(cardPaths(ctx.root, row.id).json).title,
    state: row.state,
    type: row.type,
  };
}

/** 返回卡片上显示的版本: 已发布的写版本号, 没发布的写编号, 绑定产品层的是 "product" */
export function cardVersion(ctx: Ctx, row: CardRow): string | null {
  if (row.product_bound === 1) return "product";
  if (row.version === null) return null;
  const version = findVersion(ctx.db, row.version);
  if (version === undefined) throw new Error(t("version.notFound", { number: row.version }));
  return versionLabel(version);
}

/** 查好全部版本, 返回按卡片取版本类型排在第几的函数 */
export function versionRanks(db: Db): (card: CardRow) => number {
  const types = new Map(
    listVersions(db)
      .filter((version) => version.released_at === null)
      .map(({ id, type }) => [id, type]),
  );
  return ({ version }) => versionTypeRank(version === null ? null : (types.get(version) ?? null));
}

/** 描述按编号查标题的函数, 找不到返回 null */
export type TitleOf = (id: string) => string | null;

/** 一次查好这些编号的标题, 返回查表函数 */
export function titleLookup(ctx: Ctx, ids: Iterable<string>): TitleOf {
  const titles = new Map<string, string | null>();
  for (const id of ids) {
    if (!titles.has(id)) titles.set(id, findTitle(ctx.db, ctx.root, id));
  }
  return (id) => titles.get(id) ?? null;
}

/** 描述按编号查结束状态的函数, 没结束或找不到返回 null */
export type EndedOf = (id: string) => "done" | "dropped" | null;

/** 一次查好这些编号结束了没有, 返回查表函数 */
export function endedLookup(ctx: Ctx, ids: Iterable<string>): EndedOf {
  const ended = new Map<string, "done" | "dropped" | null>();
  for (const id of ids) {
    if (!ended.has(id)) ended.set(id, endedState(ctx.db, id));
  }
  return (id) => ended.get(id) ?? null;
}

/** 收集依赖树里的全部编号 */
export function treeIds(nodes: DependencyNode[]): string[] {
  return nodes.flatMap((n) => [n.id, ...treeIds(n.children)]);
}
