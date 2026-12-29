import type { TaskFlag } from "../../domain/task.ts";
import { t } from "../../utils/i18n.ts";
import { now } from "../../utils/time.ts";
import type { Db } from "./db.ts";

// flags 表 (标记) 的查询和改动

/** 给对象打标记 */
export function addFlag(db: Db, objectId: string, flag: TaskFlag): void {
  db.prepare("INSERT OR IGNORE INTO flags (object_id, flag, created_at) VALUES (?, ?, ?)").run(
    objectId,
    flag,
    now(),
  );
}

/** 清掉对象的标记, 没有就抛错 */
export function removeFlag(db: Db, objectId: string, flag: TaskFlag): void {
  const { changes } = db
    .prepare("DELETE FROM flags WHERE object_id = ? AND flag = ?")
    .run(objectId, flag);
  if (changes === 0) {
    throw new Error(t("common.store.noFlag", { id: objectId }));
  }
}

/** 列出对象带的全部标记 */
export function flagsOf(db: Db, objectId: string): TaskFlag[] {
  return db
    .prepare("SELECT flag FROM flags WHERE object_id = ? ORDER BY rowid")
    .pluck()
    .all(objectId) as TaskFlag[];
}

/** 列出带某个标记的全部对象编号 */
export function listFlagged(db: Db, flag: TaskFlag): string[] {
  return db
    .prepare("SELECT object_id FROM flags WHERE flag = ? ORDER BY rowid")
    .pluck()
    .all(flag) as string[];
}
