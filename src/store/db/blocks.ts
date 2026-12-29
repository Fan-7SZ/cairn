import type { CardState } from "../../domain/card.ts";
import type { TaskState } from "../../domain/task.ts";
import { t } from "../../utils/i18n.ts";
import { now } from "../../utils/time.ts";
import type { Db } from "./db.ts";

// blocks 表 (依赖) 的查询和改动

/** 找从 start 沿依赖走到 target 的路径, 走不到返回 null */
function reaches(db: Db, start: string, target: string): string[] | null {
  const parent = new Map<string, string | null>([[start, null]]);
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const next of listBlockers(db, current)) {
      if (parent.has(next)) continue;
      parent.set(next, current);
      if (next === target) {
        // 把路径拼出来, 从 start 到 target; 调用方再把 blocker 接在末尾, 读作 "X ← Y" = X 被 Y 挡住
        const path = [next];
        for (let at: string | null = current; at !== null; at = parent.get(at) ?? null)
          path.push(at);
        return path.reverse();
      }
      queue.push(next);
    }
  }
  return null;
}

/** 返回让 blocker 挡住 blocked 为什么会成环, 不会成环返回 undefined */
export function blockCycleReason(db: Db, blockedId: string, blockerId: string): string | undefined {
  const chain = reaches(db, blockerId, blockedId);
  if (chain === null) return undefined;
  return t("common.store.blockCycle", {
    blocked: blockedId,
    blocker: blockerId,
    chain: [...chain, blockerId].join(" ← "),
  });
}

/** 加一条依赖, 重复或成环就抛错 */
export function addBlock(db: Db, blockedId: string, blockerId: string): void {
  if (listBlockers(db, blockedId).includes(blockerId)) {
    throw new Error(t("common.store.alreadyBlocked", { blocked: blockedId, blocker: blockerId }));
  }
  const cycle = blockCycleReason(db, blockedId, blockerId);
  if (cycle !== undefined) throw new Error(cycle);
  db.prepare("INSERT INTO blocks (blocked_id, blocker_id, created_at) VALUES (?, ?, ?)").run(
    blockedId,
    blockerId,
    now(),
  );
}

/** 删一条依赖, 没有就抛错 */
export function removeBlock(db: Db, blockedId: string, blockerId: string): void {
  const { changes } = db
    .prepare("DELETE FROM blocks WHERE blocked_id = ? AND blocker_id = ?")
    .run(blockedId, blockerId);
  if (changes === 0) {
    throw new Error(t("common.store.notBlocked", { blocked: blockedId, blocker: blockerId }));
  }
}

/** 列出直接挡住某个对象的编号 */
export function listBlockers(db: Db, blockedId: string): string[] {
  return db
    .prepare("SELECT blocker_id FROM blocks WHERE blocked_id = ? ORDER BY rowid")
    .pluck()
    .all(blockedId) as string[];
}

/** 查卡片或 Task 结束了没有, 没结束返回 null */
export function endedState(db: Db, id: string): "done" | "dropped" | null {
  const table = id.startsWith("T") ? "tasks" : "cards";
  const row = db.prepare(`SELECT state FROM ${table} WHERE id = ?`).get(id) as
    | { state: CardState | TaskState }
    | undefined;
  return row?.state === "done" || row?.state === "dropped" ? row.state : null;
}

/** 列出挡住某个对象、还没结束的直接依赖 */
export function listOpenBlockers(db: Db, blockedId: string): string[] {
  return listBlockers(db, blockedId).filter((b) => endedState(db, b) === null);
}

/** 列出被某个对象直接挡住的编号 */
export function listBlocked(db: Db, blockerId: string): string[] {
  return db
    .prepare("SELECT blocked_id FROM blocks WHERE blocker_id = ? ORDER BY rowid")
    .pluck()
    .all(blockerId) as string[];
}

/** 列出被某个对象直接挡住、还没结束的编号 */
export function listOpenBlocked(db: Db, blockerId: string): string[] {
  return listBlocked(db, blockerId).filter((b) => endedState(db, b) === null);
}

/** 描述依赖树的一个节点 */
export type DependencyNode = { id: string; children: DependencyNode[] };

/** 返回从 start 沿 step 能走到的全部编号 */
function reachable(db: Db, start: string, step: (db: Db, id: string) => string[]): Set<string> {
  const seen = new Set<string>();
  const queue = [start];
  while (queue.length > 0) {
    const current = queue.shift() as string;
    for (const next of step(db, current)) {
      if (next === start || seen.has(next)) continue;
      seen.add(next);
      queue.push(next);
    }
  }
  return seen;
}

/** 把某个对象所在的依赖链整理成树 */
export function dependencyTree(db: Db, id: string): DependencyNode[] {
  const upstream = reachable(db, id, listBlockers);
  const downstream = reachable(db, id, listBlocked);
  if (upstream.size === 0 && downstream.size === 0) return [];
  let selfShown = false;
  const build = (node: string, path: Set<string>): DependencyNode => {
    const inPath = new Set(path).add(node);
    let next: string[];
    if (node === id) {
      next = selfShown ? [] : listBlocked(db, node).filter((b) => downstream.has(b));
      selfShown = true;
    } else {
      const pool = upstream.has(node)
        ? (b: string) => b === id || upstream.has(b)
        : downstream.has.bind(downstream);
      next = listBlocked(db, node).filter((b) => pool(b));
    }
    return {
      id: node,
      children: next.filter((b) => !inPath.has(b)).map((b) => build(b, inPath)),
    };
  };
  // 根按编号排: 卡片在前, 各自按数字
  const key = (x: string) => [x.startsWith("T") ? 1 : 0, Number(x.slice(1))] as const;
  const roots = [...upstream]
    .filter((a) => listBlockers(db, a).length === 0)
    .sort((a, b) => key(a)[0] - key(b)[0] || key(a)[1] - key(b)[1]);
  return (roots.length === 0 ? [id] : roots).map((r) => build(r, new Set()));
}
