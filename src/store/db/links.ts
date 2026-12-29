import { t } from "../../utils/i18n.ts";
import { now } from "../../utils/time.ts";
import { getRowById } from "./cards.ts";
import type { Db } from "./db.ts";
import { normalizeId } from "./ids.ts";
import { getTaskById } from "./tasks.ts";

// links 表 (关联) 的查询和改动

/** 匹配卡片和 Task 编号的形状 */
const CARD_ID = /^C\d+$/i;
const TASK_ID = /^T\d+$/i;

/** 检查引用的编号存在并返回大写编号, 不对就抛错 */
export function getObjectId(db: Db, ref: string): string {
  const id = normalizeId(ref);
  if (CARD_ID.test(id)) {
    getRowById(db, id);
    return id;
  }
  if (TASK_ID.test(id)) {
    getTaskById(db, id);
    return id;
  }
  throw new Error(t("common.store.notCardOrTask", { reference: ref }));
}

/** 加一条关联, 不管从哪边加过, 已经有就抛错 */
export function addLink(db: Db, objectId: string, target: string): void {
  if (listLinks(db, objectId).includes(target)) {
    throw new Error(t("common.store.alreadyLinked", { id: objectId, target }));
  }
  db.prepare("INSERT INTO links (object_id, target, created_at) VALUES (?, ?, ?)").run(
    objectId,
    target,
    now(),
  );
}

/** 删一条关联, 不管是从哪边加的, 没有就抛错 */
export function removeLink(db: Db, objectId: string, target: string): void {
  const { changes } = db
    .prepare(
      "DELETE FROM links WHERE (object_id = ? AND target = ?) OR (object_id = ? AND target = ?)",
    )
    .run(objectId, target, target, objectId);
  if (changes === 0) {
    throw new Error(t("common.store.notLinked", { id: objectId, target }));
  }
}

/** 列出和某个对象关联的编号, 自己加的在前, 对方加的在后 */
export function listLinks(db: Db, objectId: string): string[] {
  const added = db
    .prepare("SELECT target FROM links WHERE object_id = ? ORDER BY rowid")
    .pluck()
    .all(objectId) as string[];
  const addedByOthers = db
    .prepare("SELECT object_id FROM links WHERE target = ? ORDER BY rowid")
    .pluck()
    .all(objectId) as string[];
  // 以前能从两边各加一次, 同一个只列一次
  return [...new Set([...added, ...addedByOthers])];
}
