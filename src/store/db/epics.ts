import { t } from "../../utils/i18n.ts";
import { now } from "../../utils/time.ts";
import type { Db } from "./db.ts";

// epics 表的查询和改动

/** 描述 epics 表的一行 */
export type EpicRow = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  updated_at: string;
};

const EPIC_ID = /^E\d+$/i;

/** 判断输入是不是分组编号的形状 */
export function isEpicId(ref: string): boolean {
  return EPIC_ID.test(ref);
}

/** 按名称或编号找分组, 找不到返回 undefined */
export function findEpic(db: Db, ref: string): EpicRow | undefined {
  const column = isEpicId(ref) ? "id" : "name";
  const value = isEpicId(ref) ? ref.toUpperCase() : ref;
  return db.prepare(`SELECT * FROM epics WHERE ${column} = ?`).get(value) as EpicRow | undefined;
}

/** 修改分组的描述, null 是去掉, 分组不存在就抛错 */
export function setEpicDescription(db: Db, id: string, description: string | null): void {
  const changed = db
    .prepare("UPDATE epics SET description = ?, updated_at = ? WHERE id = ?")
    .run(description, now(), id).changes;
  if (changed === 0) {
    throw new Error(t("epic.notFound", { id }));
  }
}

/** 修改分组的名称, 重名或不存在就抛错 */
export function setEpicName(db: Db, id: string, name: string): void {
  const changed = db
    .prepare("UPDATE epics SET name = ?, updated_at = ? WHERE id = ?")
    .run(name, now(), id).changes;
  if (changed === 0) {
    throw new Error(t("epic.notFound", { id }));
  }
}

/** 删掉一个分组 */
export function deleteEpic(db: Db, id: string): void {
  db.prepare("DELETE FROM epics WHERE id = ?").run(id);
}

/** 列出全部分组 */
export function listEpics(db: Db): EpicRow[] {
  return db
    .prepare("SELECT * FROM epics ORDER BY CAST(substr(id, 2) AS INTEGER)")
    .all() as EpicRow[];
}
