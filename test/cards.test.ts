import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dropCard } from "../src/services/cards.ts";
import { createCard, createEpic, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { getRowById, listCards, rmCard, updateCardType } from "../src/store/db/cards.ts";
import { type Db, initDb } from "../src/store/db/db.ts";
import { cairnPaths } from "../src/store/paths.ts";

describe("listCards", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-cards-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("returns every column of a row as stored", () => {
    createCard(db, root, { type: "story", title: "a" });
    const rows = listCards(db);
    expect(rows).toHaveLength(1);
    const row = rows[0];
    expect(row).toEqual({
      id: "C1",
      type: "story",
      state: "inbox",
      epic_id: null,
      version: null,
      product_bound: 0,
      locked: 0,
      confirmed_on: null,
      dup_of: null,
      created_at: row.created_at,
      updated_at: row.updated_at,
      assignee: null,
      check_result: null,
    });
  });

  it("returns an empty list when there are no cards", () => {
    expect(listCards(db)).toEqual([]);
    expect(listCards(db, { state: "inbox" })).toEqual([]);
  });

  it("filters by state", () => {
    createCard(db, root, { type: "bug", title: "a" });
    createCard(db, root, { type: "bug", title: "b" });
    db.prepare("UPDATE cards SET state = 'pool' WHERE id = 'C1'").run();
    expect(listCards(db, { state: "inbox" }).map((row) => row.id)).toEqual(["C2"]);
    expect(listCards(db, { state: "pool" }).map((row) => row.id)).toEqual(["C1"]);
    expect(listCards(db).map((row) => row.id)).toEqual(["C1", "C2"]);
  });

  it("filters by several states at once, and by type, epic and version together", () => {
    const epic = createEpic(db, "视图");
    createCard(db, root, { type: "bug", title: "a" }); // C1 inbox
    createCard(db, root, { type: "story", title: "b", epicId: epic }); // C2 pool
    createCard(db, root, { type: "story", title: "c", epicId: epic }); // C3 refining, V1
    createCard(db, root, { type: "debt", title: "d" }); // C4 done
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.prepare("UPDATE cards SET state = 'pool' WHERE id = 'C2'").run();
    db.prepare("UPDATE cards SET state = 'refining', version = 'V1' WHERE id = 'C3'").run();
    db.prepare("UPDATE cards SET state = 'done' WHERE id = 'C4'").run();

    const ids = (filter: Parameters<typeof listCards>[1]) => listCards(db, filter).map((r) => r.id);
    expect(ids({ state: ["pool", "refining"] })).toEqual(["C2", "C3"]);
    expect(ids({ state: [] })).toEqual([]);
    expect(ids({ type: "story" })).toEqual(["C2", "C3"]);
    expect(ids({ epicId: epic })).toEqual(["C2", "C3"]);
    expect(ids({ epicId: null })).toEqual(["C1", "C4"]);
    expect(ids({ version: "V1" })).toEqual(["C3"]);
    expect(ids({ version: null, state: ["pool", "refining"] })).toEqual(["C2"]);
    expect(ids({ type: "story", epicId: epic, state: "refining" })).toEqual(["C3"]);
  });

  it("orders by the number in the id, not by text", () => {
    for (let i = 0; i < 12; i++) {
      createCard(db, root, { type: "debt", title: `t${i}` });
    }
    const ids = listCards(db).map((row) => row.id);
    expect(ids.slice(0, 3)).toEqual(["C1", "C2", "C3"]);
    expect(ids.slice(-3)).toEqual(["C10", "C11", "C12"]);
  });
});

describe("rmCard", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-rmcard-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  function count(table: string, column: string, id: string): number {
    return db
      .prepare(`SELECT count(*) FROM ${table} WHERE ${column} = ?`)
      .pluck()
      .get(id) as number;
  }

  it("removes the row and every trace in flags, links, blocks and history, both directions", () => {
    const victim = createCard(db, root, { type: "bug", title: "a" });
    const other = createCard(db, root, { type: "bug", title: "b" });
    const now = new Date().toISOString();
    db.prepare("INSERT INTO flags VALUES (?, 'delayed', ?)").run(victim, now);
    db.prepare("INSERT INTO links VALUES (?, 'https://example.com', ?)").run(victim, now);
    db.prepare("INSERT INTO links VALUES (?, ?, ?)").run(other, victim, now);
    db.prepare("INSERT INTO blocks VALUES (?, ?, ?)").run(victim, other, now);
    db.prepare("INSERT INTO blocks VALUES (?, ?, ?)").run(other, victim, now);
    db.prepare(
      "INSERT INTO history (kind, object_id, from_state, to_state, at) VALUES ('card', ?, 'inbox', 'pool', ?)",
    ).run(victim, now);

    rmCard(db, victim);

    expect(count("cards", "id", victim)).toBe(0);
    expect(count("flags", "object_id", victim)).toBe(0);
    expect(count("links", "object_id", victim)).toBe(0);
    expect(count("links", "target", victim)).toBe(0);
    expect(count("blocks", "blocked_id", victim)).toBe(0);
    expect(count("blocks", "blocker_id", victim)).toBe(0);
    expect(count("history", "object_id", victim)).toBe(0);
    // 另一张卡自己的东西不受影响
    expect(count("cards", "id", other)).toBe(1);
  });

  it("is a no-op for an id that does not exist", () => {
    createCard(db, root, { type: "bug", title: "a" });
    expect(() => rmCard(db, "C9")).not.toThrow();
    expect(listCards(db)).toHaveLength(1);
  });
});

describe("updateCardType", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-cardtype-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("fills in the type of a card that had none and bumps updated_at", () => {
    const id = createCard(db, root, { title: "a" });
    const before = getRowById(db, id);
    expect(before.type).toBeNull();
    updateCardType(db, id, "debt");
    const after = getRowById(db, id);
    expect(after.type).toBe("debt");
    expect(after.updated_at >= before.updated_at).toBe(true);
  });
});

describe("dropCard: released", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-dropcard-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  function card(state: string): string {
    const id = createCard(db, root, { type: "story", title: state });
    db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, id);
    return id;
  }

  it("lists the card first, then its tasks by number; empty ones and tasks dropped with it are left out", () => {
    const c = card("discussing");
    const t1 = createTask(db, root, { cardId: c, title: "t1" }, "en");
    const t2 = createTask(db, root, { cardId: c, title: "t2" }, "en");
    const t3 = createTask(db, root, { cardId: c, title: "t3" }, "en");
    const other = card("pool");
    const ready = card("ready");
    const done = card("done");
    const otherTask = createTask(db, root, { cardId: other, title: "x" }, "en");
    // 先加 T3 挡的, 看 Task 是不是按编号而不是按加入先后
    addBlock(db, ready, t3);
    addBlock(db, other, c);
    addBlock(db, t2, c); // 一起废弃, 不列
    addBlock(db, done, c); // 已完成, 不列
    addBlock(db, otherTask, c);
    addBlock(db, other, t1); // 卡片和 T1 都挡着它, 两项里都有
    // T2 什么都不挡, 不放
    expect(dropCard({ db, root, home: root }, c, { message: "不做了" }).released).toEqual([
      { by: c, ids: [other, otherTask] },
      { by: t1, ids: [other] },
      { by: t3, ids: [ready] },
    ]);
    // 什么都不挡的是空表
    expect(dropCard({ db, root, home: root }, ready, { message: "x" }).released).toEqual([]);
  });

  it("dropping as a duplicate reminds the same way", () => {
    const a = card("pool");
    const b = card("pool");
    const blocked = card("ready");
    addBlock(db, blocked, b);
    expect(dropCard({ db, root, home: root }, b, { dup: a })).toEqual({
      move: { id: b, from: "pool", to: "dropped" },
      dup: a,
      tasks: [],
      released: [{ by: b, ids: [blocked] }],
    });
  });
});
