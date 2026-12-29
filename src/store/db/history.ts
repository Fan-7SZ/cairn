import { now } from "../../utils/time.ts";
import type { Db } from "./db.ts";

// history 表 (状态变化记录) 的写入和查询

export const HISTORY_KINDS = ["card", "task", "version"] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];

/** 描述 history 表的一行 */
export type HistoryRow = {
  id: number;
  kind: HistoryKind;
  object_id: string;
  from_state: string | null;
  to_state: string;
  message: string | null;
  at: string;
};

export type HistoryEntry = {
  kind: HistoryKind;
  objectId: string;
  /** 变化前的状态 */
  from: string | null;
  to: string;
  /** -m 的内容 */
  message?: string;
};

/** 记一条状态变化 */
export function insertHistory(db: Db, entry: HistoryEntry): void {
  db.prepare(
    "INSERT INTO history (kind, object_id, from_state, to_state, message, at) VALUES (?, ?, ?, ?, ?, ?)",
  ).run(entry.kind, entry.objectId, entry.from, entry.to, entry.message ?? null, now());
}

/** 列出一个对象的全部状态变化记录 */
export function listHistory(db: Db, kind: HistoryKind, objectId: string): HistoryRow[] {
  return db
    .prepare("SELECT * FROM history WHERE kind = ? AND object_id = ? ORDER BY id")
    .all(kind, objectId) as HistoryRow[];
}
