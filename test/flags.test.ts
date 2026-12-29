import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TaskFlag } from "../src/domain/task.ts";
import { type Db, initDb } from "../src/store/db/db.ts";
import { addFlag, flagsOf, listFlagged, removeFlag } from "../src/store/db/flags.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";

// flags 的 object_id 没有外键, 不用先建卡片

/** 查对象有没有某个标记 */
function hasFlag(db: Db, objectId: string, flag: TaskFlag): boolean {
  return (
    db.prepare("SELECT 1 FROM flags WHERE object_id = ? AND flag = ?").get(objectId, flag) !==
    undefined
  );
}

describe("flags", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-flags-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("adds a flag once, even when added twice", () => {
    addFlag(db, "C1", "delayed");
    addFlag(db, "C1", "delayed");
    expect(hasFlag(db, "C1", "delayed")).toBe(true);
    expect(db.prepare("SELECT count(*) FROM flags").pluck().get()).toBe(1);
  });

  it("removes a flag, and throws when there is none to remove", () => {
    addFlag(db, "C1", "delayed");
    removeFlag(db, "C1", "delayed");
    expect(hasFlag(db, "C1", "delayed")).toBe(false);
    expect(() => removeFlag(db, "C1", "delayed")).toThrow(
      new Error(t("common.store.noFlag", { id: "C1" })),
    );
  });

  it("lists the ids with a flag in the order they got it", () => {
    addFlag(db, "C3", "delayed");
    addFlag(db, "C1", "delayed");
    addFlag(db, "T2", "delayed");
    expect(listFlagged(db, "delayed")).toEqual(["C3", "C1", "T2"]);
  });

  it("returns an empty list when nothing has the flag", () => {
    expect(listFlagged(db, "delayed")).toEqual([]);
    expect(hasFlag(db, "C1", "delayed")).toBe(false);
  });

  it("writes and removes review the same way", () => {
    addFlag(db, "T1", "review");
    expect(hasFlag(db, "T1", "review")).toBe(true);
    expect(listFlagged(db, "review")).toEqual(["T1"]);
    expect(listFlagged(db, "delayed")).toEqual([]);
    removeFlag(db, "T1", "review");
    expect(hasFlag(db, "T1", "review")).toBe(false);
    expect(() => removeFlag(db, "T1", "review")).toThrow(
      new Error(t("common.store.noFlag", { id: "T1" })),
    );
  });

  it("flagsOf lists every flag of one object in the order it got them, [] when it has none", () => {
    addFlag(db, "T1", "review");
    addFlag(db, "T2", "delayed");
    addFlag(db, "T1", "delayed");
    expect(flagsOf(db, "T1")).toEqual(["review", "delayed"]);
    expect(flagsOf(db, "T2")).toEqual(["delayed"]);
    expect(flagsOf(db, "T3")).toEqual([]);
  });
});
