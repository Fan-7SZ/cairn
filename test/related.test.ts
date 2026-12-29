import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ctx } from "../src/services/context.ts";
import {
  changeRelated,
  dropImpact,
  listCandidates,
  listDependents,
  listObjects,
  listOpenDependents,
  listRelated,
  listStartedDependents,
  type RelationKind,
  type RelationOwner,
  relatedIds,
} from "../src/services/related.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { addLink, listLinks } from "../src/store/db/links.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 一张卡片或一个 Task 的依赖和关联: 列出现在的、能加的, 一次改几条

describe("related objects", () => {
  let fake: FakeProject;
  let db: Db;
  let ctx: Ctx;

  beforeEach(() => {
    fake = fakeInit();
    db = openDb(cairnPaths(fake.root).db);
    ctx = { db, root: fake.root, home: fake.base };
    for (const title of ["一", "二", "三", "四"]) createCard(db, fake.root, { title });
    createTask(db, fake.root, { cardId: "C1", title: "甲" }, "en");
    createTask(db, fake.root, { cardId: "C1", title: "乙" }, "en");
  });

  afterEach(() => {
    db.close();
    fake.cleanup();
  });

  const cycle = (blocked: string, blocker: string, chain: string) =>
    t("common.store.blockCycle", { blocked, blocker, chain });

  it("lists every card and task with its title and state, the newest first", () => {
    const setCreated = (table: "cards" | "tasks", id: string, day: number) =>
      db.prepare(`UPDATE ${table} SET created_at = ? WHERE id = ?`).run(`2026-12-0${day}`, id);
    setCreated("cards", "C1", 1);
    setCreated("tasks", "T1", 2);
    setCreated("cards", "C2", 3);
    setCreated("cards", "C3", 4);
    // 同一时刻加的, 编号大的在前
    setCreated("cards", "C4", 4);
    setCreated("tasks", "T2", 5);
    db.prepare("UPDATE cards SET state = 'done' WHERE id = 'C2'").run();
    expect(listObjects(ctx)).toEqual([
      { kind: "task", id: "T2", title: "乙", state: "todo" },
      { kind: "card", id: "C4", title: "四", state: "inbox" },
      { kind: "card", id: "C3", title: "三", state: "inbox" },
      { kind: "card", id: "C2", title: "二", state: "done" },
      { kind: "task", id: "T1", title: "甲", state: "todo" },
      { kind: "card", id: "C1", title: "一", state: "inbox" },
    ]);
  });

  it("says why a dependency would form a cycle, across several steps, and leaves itself out", () => {
    addBlock(db, "C1", "C2");
    addBlock(db, "C2", "C3");
    const blockedOf = (id: string, kind: RelationKind) =>
      Object.fromEntries(listCandidates(ctx, id, kind).map((each) => [each.id, each.blocked]));
    expect(blockedOf("c3", "blockedBy")).toEqual({
      C1: cycle("C3", "C1", "C1 ← C2 ← C3 ← C1"),
      C2: cycle("C3", "C2", "C2 ← C3 ← C2"),
      C4: undefined,
      T1: undefined,
      T2: undefined,
    });
    expect(blockedOf("C1", "blockedBy")).toEqual({
      C2: undefined,
      C3: undefined,
      C4: undefined,
      T1: undefined,
      T2: undefined,
    });
    expect(Object.keys(blockedOf("C3", "links"))).toHaveLength(5);
    expect(Object.values(blockedOf("C3", "links")).filter(Boolean)).toEqual([]);
  });

  it.each<[string, RelationOwner, RelationKind]>([
    ["dependencies of a card", { kind: "card", id: "C1" }, "blockedBy"],
    ["links of a card", { kind: "card", id: "C1" }, "links"],
    ["dependencies of a task", { kind: "task", id: "T1" }, "blockedBy"],
    ["links of a task", { kind: "task", id: "T1" }, "links"],
  ])("adds two and removes one of the %s at once", (_name, owner, kind) => {
    changeRelated(ctx, owner, kind, ["C2", "C3"]);
    expect(relatedIds(ctx, owner.id, kind)).toEqual(["C2", "C3"]);
    changeRelated(ctx, owner, kind, ["T2", "C3", "C4"]);
    expect(listRelated(ctx, owner.id, kind)).toEqual([
      { kind: "card", id: "C3", title: "三", state: "inbox" },
      { kind: "task", id: "T2", title: "乙", state: "todo" },
      { kind: "card", id: "C4", title: "四", state: "inbox" },
    ]);
  });

  it("changes nothing when one of them would form a cycle", () => {
    addBlock(db, "C1", "C4");
    addBlock(db, "C3", "C1");
    expect(() =>
      changeRelated(ctx, { kind: "card", id: "C1" }, "blockedBy", ["C2", "C3"]),
    ).toThrowError(new Error(cycle("C1", "C3", "C3 ← C1 ← C3")));
    expect(relatedIds(ctx, "C1", "blockedBy")).toEqual(["C4"]);
  });

  it("lists what dropping a card takes along: its todo tasks and what depends on the card itself", () => {
    createTask(db, fake.root, { cardId: "C2", title: "丙" }, "en");
    createTask(db, fake.root, { cardId: "C1", title: "丁" }, "en");
    db.prepare("UPDATE tasks SET state = 'dropped' WHERE id = 'T2'").run();
    db.prepare("UPDATE cards SET state = 'done' WHERE id = 'C4'").run();
    addBlock(db, "C2", "C1");
    addBlock(db, "T3", "C1");
    // 已结束的不列
    addBlock(db, "C4", "C1");
    // 只依赖它下面的 Task, 不列
    addBlock(db, "C3", "T1");
    expect(dropImpact(ctx, "c1")).toEqual({
      tasks: [
        { kind: "task", id: "T1", title: "甲", state: "todo" },
        { kind: "task", id: "T4", title: "丁", state: "todo" },
      ],
      dependents: [
        { kind: "card", id: "C2", title: "二", state: "inbox" },
        { kind: "task", id: "T3", title: "丙", state: "todo" },
      ],
    });
    expect(dropImpact(ctx, "C3")).toEqual({ tasks: [], dependents: [] });
  });

  it("lists the cards and tasks that depend on a card, not on its tasks", () => {
    addBlock(db, "C2", "C1");
    addBlock(db, "T2", "C1");
    addBlock(db, "C3", "T1");
    expect(listDependents(ctx, "c1")).toEqual([
      { kind: "card", id: "C2", title: "二", state: "inbox" },
      { kind: "task", id: "T2", title: "乙", state: "todo" },
    ]);
    expect(listDependents(ctx, "C2")).toEqual([]);
  });

  describe("what depends on a task", () => {
    /** 每种状态各摆一个依赖 T1 的 Task 和卡片, 编号从 T3、C5 起 */
    const dependents = () => {
      const dependOn = (table: "cards" | "tasks", id: string, state: string) => {
        db.prepare(`UPDATE ${table} SET state = ? WHERE id = ?`).run(state, id);
        addBlock(db, id, "T1");
      };
      for (const state of ["todo", "doing", "verifying", "done", "dropped"]) {
        dependOn("tasks", createTask(db, fake.root, { cardId: "C2", title: state }, "en"), state);
      }
      const cardStates = ["pool", "discussing", "developing", "validating", "done", "dropped"];
      for (const state of cardStates) {
        dependOn("cards", createCard(db, fake.root, { title: state }), state);
      }
      // 隔着一层依赖它的, 不列
      db.prepare("UPDATE cards SET state = 'developing' WHERE id = 'C4'").run();
      addBlock(db, "C4", "T4");
    };

    it("all of them: ended ones too, but not what depends on them in turn", () => {
      dependents();
      expect(listDependents(ctx, "t1")).toEqual([
        { kind: "task", id: "T3", title: "todo", state: "todo" },
        { kind: "task", id: "T4", title: "doing", state: "doing" },
        { kind: "task", id: "T5", title: "verifying", state: "verifying" },
        { kind: "task", id: "T6", title: "done", state: "done" },
        { kind: "task", id: "T7", title: "dropped", state: "dropped" },
        { kind: "card", id: "C5", title: "pool", state: "pool" },
        { kind: "card", id: "C6", title: "discussing", state: "discussing" },
        { kind: "card", id: "C7", title: "developing", state: "developing" },
        { kind: "card", id: "C8", title: "validating", state: "validating" },
        { kind: "card", id: "C9", title: "done", state: "done" },
        { kind: "card", id: "C10", title: "dropped", state: "dropped" },
      ]);
      expect(listDependents(ctx, "T2")).toEqual([]);
    });

    it("already started: doing, verifying, done tasks and developing, validating, done cards", () => {
      dependents();
      expect(listStartedDependents(ctx, "t1")).toEqual([
        { kind: "task", id: "T4", title: "doing", state: "doing" },
        { kind: "task", id: "T5", title: "verifying", state: "verifying" },
        { kind: "task", id: "T6", title: "done", state: "done" },
        { kind: "card", id: "C7", title: "developing", state: "developing" },
        { kind: "card", id: "C8", title: "validating", state: "validating" },
        { kind: "card", id: "C9", title: "done", state: "done" },
      ]);
      expect(listStartedDependents(ctx, "T2")).toEqual([]);
    });

    it("still open: everything that is not done or dropped", () => {
      dependents();
      expect(listOpenDependents(ctx, "t1")).toEqual([
        { kind: "task", id: "T3", title: "todo", state: "todo" },
        { kind: "task", id: "T4", title: "doing", state: "doing" },
        { kind: "task", id: "T5", title: "verifying", state: "verifying" },
        { kind: "card", id: "C5", title: "pool", state: "pool" },
        { kind: "card", id: "C6", title: "discussing", state: "discussing" },
        { kind: "card", id: "C7", title: "developing", state: "developing" },
        { kind: "card", id: "C8", title: "validating", state: "validating" },
      ]);
      expect(listOpenDependents(ctx, "T2")).toEqual([]);
    });
  });

  it("shows a link on both sides, and removes it from either", () => {
    addLink(db, "C4", "T1");
    changeRelated(ctx, { kind: "card", id: "C1" }, "links", ["C4"]);
    expect(listLinks(db, "C1")).toEqual(["C4"]);
    // 自己加的在前, 对方加的在后
    expect(listLinks(db, "C4")).toEqual(["T1", "C1"]);
    changeRelated(ctx, { kind: "card", id: "C4" }, "links", ["T1"]);
    expect(listLinks(db, "C1")).toEqual([]);
    expect(listLinks(db, "C4")).toEqual(["T1"]);
  });
});
