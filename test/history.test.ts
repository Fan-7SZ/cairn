import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Db, initDb } from "../src/store/db/db.ts";
import { insertHistory, listHistory } from "../src/store/db/history.ts";
import { cairnPaths } from "../src/store/paths.ts";

// history 的 object_id 没有外键, 不用先建卡片

describe("history", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-history-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("stores a row with every column and lists it back in order", () => {
    insertHistory(db, { kind: "card", objectId: "C1", from: "inbox", to: "pool" });
    insertHistory(db, {
      kind: "card",
      objectId: "C1",
      from: "pool",
      to: "refining",
      message: "开始梳理",
    });
    const rows = listHistory(db, "card", "C1");
    expect(rows.map((r) => [r.from_state, r.to_state, r.message])).toEqual([
      ["inbox", "pool", null],
      ["pool", "refining", "开始梳理"],
    ]);
    expect(rows[0].id).toBeLessThan(rows[1].id);
    expect(rows[0].kind).toBe("card");
    expect(rows[0].at).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("keeps kinds apart even when the ids look alike", () => {
    insertHistory(db, { kind: "card", objectId: "1.0.0", from: "a", to: "b" });
    insertHistory(db, { kind: "version", objectId: "1.0.0", from: null, to: "released" });
    expect(listHistory(db, "version", "1.0.0")).toHaveLength(1);
    expect(listHistory(db, "version", "1.0.0")[0].from_state).toBeNull();
    expect(listHistory(db, "card", "1.0.0")).toHaveLength(1);
  });

  it("returns an empty list for an object with no history", () => {
    expect(listHistory(db, "task", "T9")).toEqual([]);
  });
});
