import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { dropTask } from "../src/services/tasks.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, initDb } from "../src/store/db/db.ts";
import { findTask, listTasks } from "../src/store/db/tasks.ts";
import { cairnPaths } from "../src/store/paths.ts";

describe("tasks", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-tasks-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("lists every task, or filters by card and by one or more states", () => {
    const a = createCard(db, root, { type: "story", title: "a" });
    const b = createCard(db, root, { type: "story", title: "b" });
    const t1 = createTask(db, root, { cardId: a, title: "t1" }, "en");
    const t2 = createTask(db, root, { cardId: b, title: "t2" }, "en");
    const t3 = createTask(db, root, { cardId: a, title: "t3" }, "en");
    db.prepare(`UPDATE tasks SET state = 'doing' WHERE id = '${t2}'`).run();
    db.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${t3}'`).run();
    const ids = (filter?: Parameters<typeof listTasks>[1]) =>
      listTasks(db, filter).map((t) => t.id);
    expect(ids()).toEqual([t1, t2, t3]);
    expect(ids({ cardId: a })).toEqual([t1, t3]);
    expect(ids({ state: "doing" })).toEqual([t2]);
    expect(ids({ state: ["todo", "done"] })).toEqual([t1, t3]);
    expect(ids({ cardId: a, state: "done" })).toEqual([t3]);
    expect(ids({ state: [] })).toEqual([]);
  });

  it("finds a task by id, undefined otherwise", () => {
    const a = createCard(db, root, { type: "story", title: "a" });
    const t = createTask(db, root, { cardId: a, title: "t" }, "en");
    expect(findTask(db, t)?.card_id).toBe(a);
    expect(findTask(db, "T9")).toBeUndefined();
  });

  it("dropTask returns the move and what it no longer blocks", () => {
    const a = createCard(db, root, { type: "story", title: "a" });
    const b = createCard(db, root, { type: "story", title: "b" });
    db.prepare(`UPDATE cards SET state = 'developing' WHERE id IN ('${a}', '${b}')`).run();
    const t1 = createTask(db, root, { cardId: a, title: "t1" }, "en");
    const t2 = createTask(db, root, { cardId: a, title: "t2" }, "en");
    const t3 = createTask(db, root, { cardId: a, title: "t3" }, "en");
    db.prepare(`UPDATE tasks SET state = 'doing' WHERE id IN ('${t1}', '${t3}')`).run();
    db.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${t2}'`).run();
    addBlock(db, b, t1);
    addBlock(db, t2, t1); // 已完成, 不列
    addBlock(db, t3, t1);
    expect(dropTask({ db, root, home: root }, t1, "方案换了")).toEqual({
      move: { id: t1, from: "doing", to: "dropped" },
      released: [{ by: t1, ids: [b, t3] }],
    });
    // 什么都不挡: 空表
    expect(dropTask({ db, root, home: root }, t3, "x")).toEqual({
      move: { id: t3, from: "doing", to: "dropped" },
      released: [],
    });
  });
});
