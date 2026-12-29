import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createEpic } from "../src/store/create.ts";
import { type Db, initDb } from "../src/store/db/db.ts";
import { findEpic, isEpicId, listEpics, setEpicDescription } from "../src/store/db/epics.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";

describe("epics", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-epics-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  describe("isEpicId", () => {
    it("accepts E plus digits in either case", () => {
      expect(isEpicId("E1")).toBe(true);
      expect(isEpicId("e12")).toBe(true);
    });

    it("rejects anything else", () => {
      expect(isEpicId("E")).toBe(false);
      expect(isEpicId("E1 数据")).toBe(false);
      expect(isEpicId("视图")).toBe(false);
      expect(isEpicId("C1")).toBe(false);
    });
  });

  describe("findEpic", () => {
    it("finds by name and by id, in either case", () => {
      createEpic(db, "视图");
      const row = findEpic(db, "视图");
      expect(row).toMatchObject({ id: "E1", name: "视图" });
      expect(findEpic(db, "E1")).toEqual(row);
      expect(findEpic(db, "e1")).toEqual(row);
    });

    it("returns undefined when nothing matches", () => {
      createEpic(db, "视图");
      expect(findEpic(db, "E2")).toBeUndefined();
      expect(findEpic(db, "存储")).toBeUndefined();
    });

    it("treats an id-shaped input as an id even when an epic has that name", () => {
      createEpic(db, "E3");
      expect(findEpic(db, "E3")).toBeUndefined();
      expect(findEpic(db, "E1")).toMatchObject({ id: "E1", name: "E3" });
    });
  });

  describe("setEpicDescription", () => {
    it("overwrites the description and bumps updated_at", () => {
      const id = createEpic(db, "视图", "旧的");
      const before = findEpic(db, id)?.updated_at;
      setEpicDescription(db, id, "status、表格和分组");
      const row = findEpic(db, id);
      expect(row?.description).toBe("status、表格和分组");
      expect((row?.updated_at ?? "") >= (before ?? "")).toBe(true);
    });

    it("throws when the id does not exist", () => {
      expect(() => setEpicDescription(db, "E9", "x")).toThrow(
        new Error(t("epic.notFound", { id: "E9" })),
      );
    });
  });

  describe("listEpics", () => {
    it("returns an empty list on a fresh database", () => {
      expect(listEpics(db)).toEqual([]);
    });

    it("orders by the number in the id", () => {
      for (let i = 0; i < 12; i++) {
        createEpic(db, `组${i}`);
      }
      const ids = listEpics(db).map((row) => row.id);
      expect(ids.slice(0, 2)).toEqual(["E1", "E2"]);
      expect(ids.slice(-3)).toEqual(["E10", "E11", "E12"]);
    });
  });
});
