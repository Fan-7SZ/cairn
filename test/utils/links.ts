import type { Db } from "../../src/store/db/db.ts";

// 造旧版留下的关联数据

/** 直接写一条关联, 不查另一边加过没有: 旧版能从两边各加一次 */
export function insertLink(db: Db, objectId: string, target: string): void {
  db.prepare("INSERT INTO links (object_id, target, created_at) VALUES (?, ?, ?)").run(
    objectId,
    target,
    "2026-01-01T00:00:00.000Z",
  );
}
