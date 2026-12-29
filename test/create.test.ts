import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard, createEpic, createTask, createVersion } from "../src/store/create.ts";
import { type Db, initDb } from "../src/store/db/db.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnPaths, cardPaths, taskPaths } from "../src/store/paths.ts";
import { readCard } from "../src/store/schemas/card.ts";
import { readTask } from "../src/store/schemas/task.ts";
import { fixedT, initI18n, type Language, t } from "../src/utils/i18n.ts";

/** 拼出这种语言的交接单模板里标题下面的部分 */
function handoffBody(language: Language): string {
  const text = fixedT(language);
  return [
    `## ${text("task.handoff.scope")}`,
    "",
    `## ${text("task.handoff.whatToDo")}`,
    "",
    `## ${text("task.handoff.verification")}`,
    "",
    `## ${text("task.handoff.constraints")}`,
    "",
  ].join("\n");
}

describe("create", () => {
  // 像 init 建好的 .cairn/: 库 + 空的 cards/
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-objects-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  function counter(kind: string): number {
    return db.prepare("SELECT next FROM counters WHERE kind = ?").pluck().get(kind) as number;
  }

  describe("createCard", () => {
    it("writes the row, the directory and card.json", () => {
      const id = createCard(db, root, { type: "story", title: "pool ls" });
      expect(id).toBe("C1");
      const row = db.prepare("SELECT * FROM cards WHERE id = ?").get(id) as Record<string, unknown>;
      expect(row).toMatchObject({ type: "story", state: "inbox", product_bound: 0, locked: 0 });
      expect(row.created_at).toBe(row.updated_at);
      expect(readCard(cardPaths(root, id).json)).toEqual({ title: "pool ls" });
    });

    it("numbers cards in sequence", () => {
      createCard(db, root, { type: "bug", title: "a" });
      expect(createCard(db, root, { type: "spike", title: "b" })).toBe("C2");
    });

    it("rolls back the row, the counter and the directory when the JSON is invalid", () => {
      expect(() => createCard(db, root, { type: "story", title: "   " })).toThrow(
        new JsonFileError(cardPaths(root, "C1").json, [
          { field: "title", message: t("common.json.empty") },
        ]),
      );
      expect(db.prepare("SELECT count(*) FROM cards").pluck().get()).toBe(0);
      expect(counter("card")).toBe(1);
      expect(readdirSync(cairnPaths(root).cards)).toEqual([]);
    });

    it("stores NULL for a card without a type and still writes only the title", () => {
      const id = createCard(db, root, { title: "随手记一句" });
      const row = db.prepare("SELECT type, epic_id FROM cards WHERE id = ?").get(id) as Record<
        string,
        unknown
      >;
      expect(row).toEqual({ type: null, epic_id: null });
      expect(readCard(cardPaths(root, id).json)).toEqual({ title: "随手记一句" });
    });

    it("writes the description into card.json when given", () => {
      const id = createCard(db, root, {
        type: "bug",
        title: "a",
        description: "有 .git/ 时也应该拒绝",
      });
      expect(readCard(cardPaths(root, id).json)).toEqual({
        title: "a",
        description: "有 .git/ 时也应该拒绝",
      });
    });

    it("can create the card straight into the pool", () => {
      const id = createCard(db, root, { type: "story", title: "a", state: "pool" });
      expect(db.prepare("SELECT state FROM cards WHERE id = ?").pluck().get(id)).toBe("pool");
    });

    it("links the card to an existing epic", () => {
      const epicId = createEpic(db, "视图");
      const id = createCard(db, root, { type: "story", title: "a", epicId });
      expect(db.prepare("SELECT epic_id FROM cards WHERE id = ?").pluck().get(id)).toBe(epicId);
    });

    it("refuses an epic that does not exist and leaves nothing behind", () => {
      expect(() => createCard(db, root, { type: "story", title: "a", epicId: "E9" })).toThrow(
        /FOREIGN KEY/,
      );
      expect(db.prepare("SELECT count(*) FROM cards").pluck().get()).toBe(0);
      expect(counter("card")).toBe(1);
      expect(readdirSync(cairnPaths(root).cards)).toEqual([]);
    });
  });

  describe("createTask", () => {
    it("writes the row under its card, task.json and the handoff template", () => {
      const cardId = createCard(db, root, { type: "story", title: "pool ls" });
      const id = createTask(db, root, { cardId, title: "筛选" }, "zh-CN");
      expect(id).toBe("T1");
      const row = db.prepare("SELECT * FROM tasks WHERE id = ?").get(id) as Record<string, unknown>;
      expect(row).toMatchObject({ card_id: cardId, state: "todo", locked: 0 });
      const paths = taskPaths(root, cardId, id);
      expect(readTask(paths.json)).toEqual({ title: "筛选" });
      expect(readFileSync(paths.handoff, "utf8")).toBe(`# T1 筛选\n\n${handoffBody("zh-CN")}`);
      expect(existsSync(paths.implementation)).toBe(false);
      const withDesc = createTask(db, root, { cardId, title: "x", description: "一句话" }, "en");
      expect(readTask(taskPaths(root, cardId, withDesc).json)).toEqual({
        title: "x",
        description: "一句话",
      });
    });

    it("writes the four handoff headings in the language it is given, whatever the output language", () => {
      const cardId = createCard(db, root, { type: "story", title: "pool ls" });
      initI18n("zh-CN");
      try {
        const en = createTask(db, root, { cardId, title: "filter" }, "en");
        expect(readFileSync(taskPaths(root, cardId, en).handoff, "utf8")).toBe(
          `# T1 filter\n\n${handoffBody("en")}`,
        );
      } finally {
        initI18n("en");
      }
      const zh = createTask(db, root, { cardId, title: "筛选" }, "zh-CN");
      expect(readFileSync(taskPaths(root, cardId, zh).handoff, "utf8")).toBe(
        `# T2 筛选\n\n${handoffBody("zh-CN")}`,
      );
    });

    it("refuses a task for a card that does not exist", () => {
      expect(() => createTask(db, root, { cardId: "C9", title: "x" }, "en")).toThrow(/FOREIGN KEY/);
      expect(counter("task")).toBe(1);
      expect(existsSync(cardPaths(root, "C9").dir)).toBe(false);
    });
  });

  describe("createEpic", () => {
    it("writes one row and no directory", () => {
      expect(createEpic(db, "数据与规则核心")).toBe("E1");
      expect(db.prepare("SELECT name FROM epics").pluck().all()).toEqual(["数据与规则核心"]);
      // 库还开着, cairn.db 旁边有 -wal / -shm, 只看目录
      const entries = readdirSync(cairnPaths(root).dir).filter(
        (name) => !name.startsWith("cairn.db"),
      );
      expect(entries).toEqual(["cards"]);
    });

    it("rejects a duplicate name", () => {
      createEpic(db, "视图");
      expect(() => createEpic(db, "视图")).toThrow(/UNIQUE/);
      expect(counter("epic")).toBe(2);
    });

    it("stores the description when given and NULL otherwise", () => {
      createEpic(db, "视图");
      createEpic(db, "初始化与项目", "init、项目描述");
      expect(db.prepare("SELECT id, description FROM epics ORDER BY id").all()).toEqual([
        { id: "E1", description: null },
        { id: "E2", description: "init、项目描述" },
      ]);
    });
  });

  describe("createVersion", () => {
    it("writes created_at as an ISO string and the same updated_at", () => {
      // 这个文件的 beforeEach 没建 versions/, createVersion 的 mkdir 不递归
      mkdirSync(cairnPaths(root).versions);
      createVersion(db, root, { type: "y", goal: "能用", gates: [] });
      const row = db
        .prepare("SELECT created_at, updated_at FROM versions WHERE id = ?")
        .get("V1") as { created_at: string; updated_at: string };
      expect(row.created_at).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      expect(row.updated_at).toBe(row.created_at);
    });
  });
});
