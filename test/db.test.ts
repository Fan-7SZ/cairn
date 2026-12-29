import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Db, initDb, openDb, openProjectDb } from "../src/store/db/db.ts";
import { t } from "../src/utils/i18n.ts";

const TABLES = [
  "blocks",
  "cards",
  "counters",
  "epics",
  "flags",
  "history",
  "links",
  "tasks",
  "versions",
];

describe("initDb", () => {
  let dir: string;
  let file: string;
  let db: Db | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-db-"));
    file = join(dir, "cairn.db");
  });

  afterEach(() => {
    db?.close();
    db = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  it("creates the nine tables", () => {
    db = initDb(file);
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")
      .pluck()
      .all();
    expect(names).toEqual(TABLES);
  });

  it("fills counters with next = 1", () => {
    db = initDb(file);
    const rows = db.prepare("SELECT kind, next FROM counters ORDER BY kind").all();
    expect(rows).toEqual([
      { kind: "card", next: 1 },
      { kind: "epic", next: 1 },
      { kind: "task", next: 1 },
      { kind: "version", next: 1 },
    ]);
  });

  it("sets the schema version and the connection pragmas", () => {
    db = initDb(file);
    expect(db.pragma("user_version", { simple: true })).toBe(6);
    expect(db.pragma("journal_mode", { simple: true })).toBe("wal");
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
  });

  it("leaves an existing database untouched", () => {
    db = initDb(file);
    db.prepare("UPDATE counters SET next = 5 WHERE kind = 'card'").run();
    db.close();

    db = initDb(file);
    const rows = db.prepare("SELECT kind, next FROM counters ORDER BY kind").all();
    expect(rows).toEqual([
      { kind: "card", next: 5 },
      { kind: "epic", next: 1 },
      { kind: "task", next: 1 },
      { kind: "version", next: 1 },
    ]);
  });

  it("enforces foreign keys", () => {
    db = initDb(file);
    const now = new Date().toISOString();
    const insert = db.prepare(
      "INSERT INTO tasks (id, card_id, state, created_at, updated_at) VALUES ('T1', 'C999', 'todo', ?, ?)",
    );
    expect(() => insert.run(now, now)).toThrow(/FOREIGN KEY/);
  });

  it("rejects a database newer than the code", () => {
    const newer = openDb(file);
    newer.pragma("user_version = 99");
    newer.close();
    expect(() => initDb(file)).toThrow(
      new Error(t("common.store.schemaTooNew", { current: 99, latest: 6 })),
    );
  });
});

describe("openProjectDb", () => {
  let dir: string;
  let file: string;
  let db: Db | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-db-"));
    file = join(dir, "cairn.db");
  });

  afterEach(() => {
    db?.close();
    db = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  it("opens an existing database with the connection pragmas", () => {
    initDb(file).close();
    db = openProjectDb(file);
    expect(db.pragma("user_version", { simple: true })).toBe(6);
    expect(db.pragma("foreign_keys", { simple: true })).toBe(1);
    expect(db.pragma("busy_timeout", { simple: true })).toBe(5000);
  });

  it("refuses a missing file and does not create it", () => {
    expect(() => openProjectDb(file)).toThrow(
      new Error(t("common.store.databaseNotFound", { file })),
    );
    expect(existsSync(file)).toBe(false);
  });

  it("rejects a database newer than the code", () => {
    const newer = openDb(file);
    newer.pragma("user_version = 99");
    newer.close();
    expect(() => openProjectDb(file)).toThrow(
      new Error(t("common.store.schemaTooNew", { current: 99, latest: 6 })),
    );
  });
});

describe("migrate v3", () => {
  let dir: string;
  let file: string;
  let db: Db | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-db-"));
    file = join(dir, "cairn.db");
  });

  afterEach(() => {
    db?.close();
    db = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  /** 只跑 v1、v2, 摆出一个 v2 的库 */
  function v2Db(): Db {
    const old = openDb(file);
    for (const name of ["v1.sql", "v2.sql"]) {
      old.exec(readFileSync(new URL(`../src/store/db/migrate/${name}`, import.meta.url), "utf8"));
    }
    old.pragma("user_version = 2");
    return old;
  }

  // "待你过目" 去掉了: 库里残留的 imported_by_agent 删掉, delayed 不动
  it("deletes imported_by_agent flags and keeps delayed ones", () => {
    const old = v2Db();
    const insert = old.prepare("INSERT INTO flags VALUES (?, ?, '')");
    insert.run("C1", "imported_by_agent");
    insert.run("T1", "delayed");
    old.close();

    db = openProjectDb(file);
    expect(db.pragma("user_version", { simple: true })).toBe(6);
    expect(db.prepare("SELECT object_id, flag FROM flags").all()).toEqual([
      { object_id: "T1", flag: "delayed" },
    ]);
  });
});

// tasks 加实施方标记的两列, 原来的数据不动
describe("migrate v4", () => {
  let dir: string;
  let file: string;
  let db: Db | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-db-"));
    file = join(dir, "cairn.db");
  });

  afterEach(() => {
    db?.close();
    db = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  /** 读出每张表的全部行 */
  const everyRow = (from: Db): Record<string, unknown[]> =>
    Object.fromEntries(
      TABLES.map((table) => [table, from.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]),
    );

  it("adds two empty columns to tasks and leaves every other value as it was", () => {
    // 只跑 v1 到 v3, 摆出一个 v3 的库: 待开始、实现中、完成 (封存) 的 Task 各一个, 别的表也有数据
    const old = openDb(file);
    for (const name of ["v1.sql", "v2.sql", "v3.sql"]) {
      old.exec(readFileSync(new URL(`../src/store/db/migrate/${name}`, import.meta.url), "utf8"));
    }
    old.pragma("user_version = 3");
    old.exec(`
      INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '2026-10-01', '2026-10-02', NULL);
      INSERT INTO epics VALUES ('E1', '提醒', NULL, '2026-10-01', '2026-10-01');
      INSERT INTO cards (id, type, state, epic_id, version, created_at, updated_at)
        VALUES ('C1', 'story', 'developing', 'E1', 'V1', '2026-10-01', '2026-10-03');
      INSERT INTO tasks VALUES ('T1', 'C1', 'todo', 0, '2026-10-01', '2026-10-01');
      INSERT INTO tasks VALUES ('T2', 'C1', 'doing', 0, '2026-10-02', '2026-10-04');
      INSERT INTO tasks VALUES ('T3', 'C1', 'done', 1, '2026-10-03', '2026-10-05');
      INSERT INTO flags VALUES ('T2', 'delayed', '2026-10-04');
      INSERT INTO blocks VALUES ('T2', 'T1', '2026-10-04');
      INSERT INTO links VALUES ('T3', 'C1', '2026-10-04');
      INSERT INTO history VALUES (1, 'task', 'T2', 'todo', 'doing', NULL, '2026-10-04');
      UPDATE counters SET next = 4 WHERE kind = 'task';
    `);
    const before = everyRow(old);
    old.close();

    db = openProjectDb(file);
    expect(db.pragma("user_version", { simple: true })).toBe(6);
    expect(everyRow(db)).toEqual({
      ...before,
      // cards.assignee 是接着跑的 v5 加的, check_result 和版本的两列是 v6 加的
      cards: before.cards.map((row) => ({
        ...(row as object),
        assignee: null,
        check_result: null,
      })),
      versions: before.versions.map((row) => ({
        ...(row as object),
        assignee: null,
        check_result: null,
      })),
      tasks: [
        {
          id: "T1",
          card_id: "C1",
          state: "todo",
          locked: 0,
          created_at: "2026-10-01",
          updated_at: "2026-10-01",
          assignee: null,
          worktree: null,
          check_result: null,
        },
        {
          id: "T2",
          card_id: "C1",
          state: "doing",
          locked: 0,
          created_at: "2026-10-02",
          updated_at: "2026-10-04",
          assignee: null,
          worktree: null,
          check_result: null,
        },
        {
          id: "T3",
          card_id: "C1",
          state: "done",
          locked: 1,
          created_at: "2026-10-03",
          updated_at: "2026-10-05",
          assignee: null,
          worktree: null,
          check_result: null,
        },
      ],
    });
  });
});

// cards 加谁在核的标记, 原来的数据不动
describe("migrate v5", () => {
  let dir: string;
  let file: string;
  let db: Db | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-db-"));
    file = join(dir, "cairn.db");
  });

  afterEach(() => {
    db?.close();
    db = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  /** 读出每张表的全部行 */
  const everyRow = (from: Db): Record<string, unknown[]> =>
    Object.fromEntries(
      TABLES.map((table) => [table, from.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]),
    );

  it("adds an empty assignee to cards and leaves every other value as it was, marked tasks included", () => {
    // 只跑 v1 到 v4, 摆出一个 v4 的库: 每种状态的卡片各一张, Task 带着 v4 的标记, 别的表也有数据
    const old = openDb(file);
    for (const name of ["v1.sql", "v2.sql", "v3.sql", "v4.sql"]) {
      old.exec(readFileSync(new URL(`../src/store/db/migrate/${name}`, import.meta.url), "utf8"));
    }
    old.pragma("user_version = 4");
    old.exec(`
      INSERT INTO versions VALUES ('V1', '0.1.0', 'y', '2026-10-09', '2026-10-01', '2026-10-09', '2026-10-08');
      INSERT INTO epics VALUES ('E1', '提醒', '过期提醒', '2026-10-01', '2026-10-01');
      INSERT INTO cards VALUES
        ('C1', NULL, 'inbox', NULL, NULL, 0, 0, NULL, NULL, '2026-10-01', '2026-10-01'),
        ('C2', 'bug', 'pool', 'E1', NULL, 0, 0, NULL, NULL, '2026-10-01', '2026-10-02'),
        ('C3', 'story', 'refining', NULL, NULL, 0, 0, NULL, NULL, '2026-10-01', '2026-10-03'),
        ('C4', 'story', 'ready', NULL, NULL, 0, 0, NULL, NULL, '2026-10-01', '2026-10-04'),
        ('C5', 'spike', 'exploring', NULL, NULL, 1, 0, NULL, NULL, '2026-10-01', '2026-10-05'),
        ('C6', 'debt', 'discussing', NULL, 'V1', 0, 0, NULL, NULL, '2026-10-01', '2026-10-06'),
        ('C7', 'story', 'developing', 'E1', 'V1', 0, 0, NULL, NULL, '2026-10-01', '2026-10-07'),
        ('C8', 'story', 'validating', NULL, 'V1', 0, 0, NULL, NULL, '2026-10-01', '2026-10-08'),
        ('C9', 'bug', 'done', NULL, 'V1', 0, 1, 'b12', NULL, '2026-10-01', '2026-10-09'),
        ('C10', 'bug', 'dropped', NULL, NULL, 0, 0, NULL, 'C9', '2026-10-01', '2026-10-10');
      INSERT INTO tasks (id, card_id, state, locked, created_at, updated_at, assignee, worktree) VALUES
        ('T1', 'C7', 'todo', 0, '2026-10-01', '2026-10-01', NULL, NULL),
        ('T2', 'C7', 'doing', 0, '2026-10-02', '2026-10-04', 'subagent', '/Users/me/wt/t2'),
        ('T3', 'C7', 'verifying', 0, '2026-10-02', '2026-10-04', 'agent', NULL),
        ('T4', 'C9', 'done', 1, '2026-10-03', '2026-10-05', 'subagent', NULL);
      INSERT INTO flags VALUES ('T2', 'delayed', '2026-10-04');
      INSERT INTO blocks VALUES ('T2', 'T1', '2026-10-04');
      INSERT INTO links VALUES ('C8', 'C9', '2026-10-04');
      INSERT INTO history VALUES (1, 'card', 'C8', 'developing', 'validating', NULL, '2026-10-08');
      UPDATE counters SET next = 11 WHERE kind = 'card';
    `);
    const before = everyRow(old);
    old.close();

    db = openProjectDb(file);
    expect(db.pragma("user_version", { simple: true })).toBe(6);
    expect(before.cards).toHaveLength(10);
    expect(everyRow(db)).toEqual({
      ...before,
      cards: before.cards.map((row) => ({
        ...(row as object),
        assignee: null,
        check_result: null,
      })),
      // 下面两处是接着跑的 v6 加的
      tasks: before.tasks.map((row) => ({ ...(row as object), check_result: null })),
      versions: before.versions.map((row) => ({
        ...(row as object),
        assignee: null,
        check_result: null,
      })),
    });
  });
});

// cards、tasks 加核对的结果, versions 加谁在核的标记和核对的结果, 原来的数据不动
describe("migrate v6", () => {
  let dir: string;
  let file: string;
  let db: Db | undefined;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-db-"));
    file = join(dir, "cairn.db");
  });

  afterEach(() => {
    db?.close();
    db = undefined;
    rmSync(dir, { recursive: true, force: true });
  });

  /** 读出每张表的全部行 */
  const everyRow = (from: Db): Record<string, unknown[]> =>
    Object.fromEntries(
      TABLES.map((table) => [table, from.prepare(`SELECT * FROM ${table} ORDER BY rowid`).all()]),
    );

  it("adds the four empty columns and leaves every other value as it was, marks on cards and tasks included", () => {
    // 只跑 v1 到 v5, 摆出一个 v5 的库: 三种标记的卡片和 Task、三种状态的版本
    const old = openDb(file);
    for (const name of ["v1.sql", "v2.sql", "v3.sql", "v4.sql", "v5.sql"]) {
      old.exec(readFileSync(new URL(`../src/store/db/migrate/${name}`, import.meta.url), "utf8"));
    }
    old.pragma("user_version = 5");
    old.exec(`
      INSERT INTO versions VALUES
        ('V1', '0.1.0', 'y', '2026-10-09', '2026-10-01', '2026-10-09', '2026-10-08'),
        ('V2', NULL, 'y', NULL, '2026-10-01', '2026-10-09', '2026-10-08'),
        ('V3', NULL, 'z', NULL, '2026-10-01', '2026-10-01', NULL);
      INSERT INTO cards (id, type, state, version, created_at, updated_at, assignee) VALUES
        ('C1', 'story', 'validating', 'V2', '2026-10-01', '2026-10-02', 'agent'),
        ('C2', 'bug', 'validating', 'V2', '2026-10-01', '2026-10-03', 'subagent'),
        ('C3', 'debt', 'validating', 'V3', '2026-10-01', '2026-10-04', 'user'),
        ('C4', 'story', 'developing', 'V3', '2026-10-01', '2026-10-05', NULL);
      INSERT INTO tasks VALUES
        ('T1', 'C4', 'doing', 0, '2026-10-01', '2026-10-02', 'subagent', '/Users/me/wt/t1'),
        ('T2', 'C4', 'verifying', 0, '2026-10-01', '2026-10-03', 'user', NULL),
        ('T3', 'C4', 'verifying', 0, '2026-10-01', '2026-10-04', NULL, NULL),
        ('T4', 'C1', 'done', 0, '2026-10-01', '2026-10-05', 'agent', NULL);
      INSERT INTO history VALUES (1, 'card', 'C1', 'developing', 'validating', NULL, '2026-10-02');
    `);
    const before = everyRow(old);
    old.close();

    db = openProjectDb(file);
    expect(db.pragma("user_version", { simple: true })).toBe(6);
    expect([before.cards.length, before.tasks.length, before.versions.length]).toEqual([4, 4, 3]);
    expect(everyRow(db)).toEqual({
      ...before,
      cards: before.cards.map((row) => ({ ...(row as object), check_result: null })),
      tasks: before.tasks.map((row) => ({ ...(row as object), check_result: null })),
      versions: before.versions.map((row) => ({
        ...(row as object),
        assignee: null,
        check_result: null,
      })),
    });
  });
});
