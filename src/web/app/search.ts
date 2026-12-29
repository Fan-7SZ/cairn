import { useState } from "react";
import type { ObjectBrief } from "#core/services/related.ts";
import type { SearchData, VersionBrief } from "#core/services/web-lists.ts";
import { searchObjects } from "./components/object-picker.tsx";
import { checkConnection } from "./connection.tsx";
import type { PageError } from "./page-error.ts";

// 侧栏的搜索: 什么时候读数据, 搜到哪些, 怎么排

/** 描述搜到的一条 */
export type FoundItem = ObjectBrief | (VersionBrief & { kind: "version" });

/** 描述搜到的一组 */
export type FoundGroup = { kind: FoundItem["kind"]; items: FoundItem[] };

const SHOWN = 20;

/** 判断输入的是不是正好是这一条的编号或版本号 */
function isExact(item: FoundItem, word: string): boolean {
  const names = item.kind === "version" ? [item.id, item.number] : [item.id];
  return names.some((name) => name?.toLowerCase() === word);
}

/** 按编号、版本号和目标搜版本, 正好是编号或版本号的排第一, 没发布的在前, 其他的先后不变 */
function searchVersions(versions: VersionBrief[], word: string): FoundItem[] {
  const rank = (version: FoundItem) => {
    if (isExact(version, word)) return 0;
    return version.state === "released" ? 2 : 1;
  };
  return versions
    .filter(({ id, number, goal }) =>
      [id, number, goal].some((text) => text?.toLowerCase().includes(word)),
    )
    .map((version) => ({ ...version, kind: "version" as const }))
    .toSorted((a, b) => rank(a) - rank(b));
}

/** 搜出卡片、Task、版本三组, 正好是编号或版本号的那组在最前; 一共最多列 20 条, rest 是没列出来的几条 */
export function searchAll(
  { objects, versions }: SearchData,
  query: string,
): { groups: FoundGroup[]; rest: number } {
  const word = query.trim().toLowerCase();
  const found = searchObjects(objects, query);
  const all: FoundGroup[] = [
    { kind: "card", items: found.filter(({ kind }) => kind === "card") },
    { kind: "task", items: found.filter(({ kind }) => kind === "task") },
    { kind: "version", items: searchVersions(versions, word) },
  ];
  const hasExact = ({ items }: FoundGroup) => items.some((item) => isExact(item, word));
  const groups: FoundGroup[] = [];
  let left = SHOWN;
  for (const { kind, items } of all.toSorted((a, b) => Number(hasExact(b)) - Number(hasExact(a)))) {
    const shown = items.slice(0, left);
    left -= shown.length;
    if (shown.length > 0) groups.push({ kind, items: shown });
  }
  const total = all.reduce((count, { items }) => count + items.length, 0);
  return { groups, rest: total - (SHOWN - left) };
}

/** 描述读搜索数据的结果 */
export type LoadedSearch =
  | { kind: "data"; data: SearchData }
  | { kind: "error"; error: PageError }
  | { kind: "disconnected" };

/** 读搜索的数据, 连不上时出一行「无法连接」 */
async function readSearch(url: string): Promise<LoadedSearch> {
  if (!(await checkConnection())) return { kind: "disconnected" };
  const response = await fetch(url);
  const body = await response.json();
  return response.ok
    ? { kind: "data", data: body as SearchData }
    : { kind: "error", error: body as PageError };
}

/** 管搜索的数据: 点进搜索框时读一次, 没读成的打字时再读 */
export function useSearchData(url: string) {
  const [loaded, setLoaded] = useState<LoadedSearch>();
  const read = async () => setLoaded(await readSearch(url));
  const retry = async () => {
    if (loaded !== undefined && loaded.kind !== "data") await read();
  };
  return { loaded, onFocus: read, onType: retry };
}
