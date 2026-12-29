import type { Assignee, Assignment, CheckResult } from "../../domain/assignee.ts";
import type { VersionType } from "../../domain/version.ts";
import { t } from "../../utils/i18n.ts";
import { now } from "../../utils/time.ts";
import type { CardRow } from "./cards.ts";
import type { Db } from "./db.ts";
import { normalizeId } from "./ids.ts";

// versions 表的查询和改动

/** 描述 versions 表的一行 */
export type VersionRow = {
  /** 编号, V 加数字 */
  id: string;
  /** 版本号, 发布时写, 没发布是 null */
  number: string | null;
  type: VersionType;
  released_at: string | null;
  created_at: string;
  updated_at: string;
  /** 版本确认的时间 */
  verified_at: string | null;
  /** 谁在核, 没在核对是空 */
  assignee: Assignee | null;
  /** 核对的结果, 没说是空 */
  check_result: CheckResult | null;
};

/** 按编号找版本, 找不到再按已发布的版本号找 */
export function findVersion(db: Db, ref: string): VersionRow | undefined {
  return (db.prepare("SELECT * FROM versions WHERE id = ?").get(normalizeId(ref)) ??
    db.prepare("SELECT * FROM versions WHERE number = ?").get(ref)) as VersionRow | undefined;
}

/** 列出全部版本, 不排序 */
export function listVersions(db: Db): VersionRow[] {
  return db.prepare("SELECT * FROM versions").all() as VersionRow[];
}

/** 插入一行没发布的版本 */
export function insertVersion(db: Db, id: string, type: VersionType): void {
  const time = now();
  db.prepare(
    "INSERT INTO versions (id, number, type, released_at, created_at, updated_at) VALUES (?, NULL, ?, NULL, ?, ?)",
  ).run(id, type, time, time);
}

export function removeVersion(db: Db, id: string): void {
  const result = db.prepare("DELETE FROM versions WHERE id = ?").run(id);
  if (result.changes === 0) {
    throw new Error(t("common.store.versionNotFound", { version: id }));
  }
}

/** 把版本标为已发布并写上版本号, 已经发布就抛错 */
export function releaseVersion(db: Db, id: string, number: string): void {
  const time = now();
  const { changes } = db
    .prepare(
      "UPDATE versions SET number = ?, released_at = ?, updated_at = ? WHERE id = ? AND released_at IS NULL",
    )
    .run(number, time, time, id);
  if (changes === 0) {
    throw new Error(t("common.store.notUnreleasedVersion", { version: id }));
  }
}

/** 改没发布的版本的类型, 改不到就抛错 */
export function updateVersionType(db: Db, id: string, type: VersionType): void {
  const { changes } = db
    .prepare("UPDATE versions SET type = ?, updated_at = ? WHERE id = ? AND released_at IS NULL")
    .run(type, now(), id);
  if (changes === 0) {
    throw new Error(t("common.store.notUnreleasedVersion", { version: id }));
  }
}

/** 设置或撤掉版本的确认, 改不到就抛错 */
export function updateVersionVerified(db: Db, id: string, verified: boolean): void {
  const time = now();
  const { changes } = db
    .prepare(
      "UPDATE versions SET verified_at = ?, updated_at = ? WHERE id = ? AND released_at IS NULL",
    )
    .run(verified ? time : null, time, id);
  if (changes === 0) {
    throw new Error(t("common.store.notUnreleasedVersion", { version: id }));
  }
}

/** 修改版本上谁在核的标记, 给 null 就清掉; 改不到就抛错 */
export function updateVersionAssignment(db: Db, id: string, assignment: Assignment | null): void {
  const { changes } = db
    .prepare(
      "UPDATE versions SET assignee = ?, check_result = ?, updated_at = ? WHERE id = ? AND released_at IS NULL",
    )
    .run(assignment?.assignee ?? null, assignment?.result ?? null, now(), id);
  if (changes === 0) {
    throw new Error(t("common.store.notUnreleasedVersion", { version: id }));
  }
}

/** 给版本里的卡片和 Task 上锁 */
export function sealVersion(db: Db, id: string): void {
  db.prepare(
    "UPDATE tasks SET locked = 1 WHERE card_id IN (SELECT id FROM cards WHERE version = ?)",
  ).run(id);
  db.prepare("UPDATE cards SET locked = 1 WHERE version = ?").run(id);
}

export function queryCardsByVersion(db: Db, id: string): CardRow[] {
  return db
    .prepare("SELECT * FROM cards WHERE version = ? ORDER BY CAST(substr(id, 2) AS INTEGER)")
    .all(id) as CardRow[];
}
