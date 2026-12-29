import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Item } from "../src/domain/items.ts";
import type { Material } from "../src/domain/materials.ts";
import type { RelationKind, RelationOwner } from "../src/services/related.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createEpic, createTask, createVersion } from "../src/store/create.ts";
import { addBlock, listBlockers } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { listLinks } from "../src/store/db/links.ts";
import {
  cairnPaths,
  cardPaths,
  globalDataPaths,
  taskPaths,
  versionPaths,
} from "../src/store/paths.ts";
import { readCard, writeCard } from "../src/store/schemas/card.ts";
import { t } from "../src/utils/i18n.ts";
import type {
  EditRequest,
  ItemOwner,
  ListEdit,
  Owner,
  TextTarget,
} from "../src/web/app/edit-request.ts";
import { action } from "../src/web/app/routes/edit.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 改内容的共用接口: 四种对象都提交到它, 和页面看到的不一样时不写

const card = { kind: "card", id: "C1" } as const;
const task = { kind: "task", id: "T1" } as const;
const version = { kind: "version", id: "V1" } as const;
const project = { kind: "project" } as const;

describe("the shared edit route", () => {
  let fake: FakeProject;
  let db: Db;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    const home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    db = openDb(cairnPaths(fake.root).db);
    createCard(db, fake.root, { type: "story", title: "旧标题" });
    createTask(db, fake.root, { cardId: "C1", title: "旧标题" }, "en");
    createVersion(db, fake.root, { type: "y", gates: [] });
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const submit = (body: EditRequest) => {
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/edit`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return action({ request, params: { project: FAKE_ID } } as unknown as ActionFunctionArgs);
  };

  const fileOf = (owner: Owner) => {
    switch (owner.kind) {
      case "card":
        return cardPaths(fake.root, owner.id).json;
      case "task":
        return taskPaths(fake.root, "C1", owner.id).json;
      case "version":
        return versionPaths(fake.root, owner.id).json;
      case "project":
        return cairnPaths(fake.root).project;
    }
  };
  const contentOf = (owner: Owner) => JSON.parse(readFileSync(fileOf(owner), "utf8"));

  const setState = (table: "cards" | "tasks", state: string) =>
    db.prepare(`UPDATE ${table} SET state = ?`).run(state);

  describe("text", () => {
    it.each<[string, TextTarget, string]>([
      ["card title", { ...card, field: "title" }, "旧标题"],
      ["card description", { ...card, field: "description" }, ""],
      ["task title", { ...task, field: "title" }, "旧标题"],
      ["task description", { ...task, field: "description" }, ""],
      ["version goal", { ...version, field: "goal" }, ""],
      ["project title", { ...project, field: "title" }, "test"],
      ["project description", { ...project, field: "description" }, "测试项目"],
    ])("writes the %s and nothing else", async (_name, target, seen) => {
      const before = contentOf(target);
      expect(await submit({ what: "text", target, seen, value: "新的" })).toMatchObject({
        kind: "done",
      });
      expect(contentOf(target)).toEqual({ ...before, [target.field]: "新的" });
    });

    it.each<[string, TextTarget]>([
      ["card description", { ...card, field: "description" }],
      ["task description", { ...task, field: "description" }],
      ["version goal", { ...version, field: "goal" }],
    ])("removes the key when the %s is cleared", async (_name, target) => {
      const before = contentOf(target);
      await submit({ what: "text", target, seen: "", value: "先写上" });
      await submit({ what: "text", target, seen: "先写上", value: " " });
      expect(contentOf(target)).toEqual(before);
    });

    it("does not write when it was changed elsewhere, and returns the current text", async () => {
      const file = fileOf(card);
      writeCard(file, { ...readCard(file), title: "别处改的" });
      const target = { ...card, field: "title" } as const;
      expect(await submit({ what: "text", target, seen: "旧标题", value: "新的" })).toEqual({
        kind: "changed",
        now: "别处改的",
      });
      expect(contentOf(card).title).toBe("别处改的");
    });
  });

  const a: Material = { source: "/docs/a.md" };
  const b: Material = { source: "/docs/b.md", tag: "原型" };
  const filled = { source: "/docs/new.md", description: "", tag: "" };

  describe("materials", () => {
    const edit = (owner: Owner, change: ListEdit<Material, typeof filled>) =>
      submit({ what: "materials", owner, edit: change });

    /** 写上 a、b 两条 */
    const addTwo = async (owner: Owner) => {
      await edit(owner, { kind: "add", filled: { ...filled, ...a } });
      await edit(owner, { kind: "add", filled: { ...filled, ...b } });
      expect(contentOf(owner).materials).toEqual([a, b]);
    };

    it.each<[string, Owner]>([
      ["card", card],
      ["task", task],
      ["version", version],
      ["project", project],
    ])("adds, edits, moves and removes one of a %s", async (_name, owner) => {
      await addTwo(owner);
      await edit(owner, { kind: "modify", seen: [a, b], old: b, filled });
      const changed = { source: "/docs/new.md" };
      expect(contentOf(owner).materials).toEqual([a, changed]);
      await edit(owner, { kind: "mv", seen: [a, changed], from: 1, to: 0 });
      expect(contentOf(owner).materials).toEqual([changed, a]);
      await edit(owner, { kind: "rm", seen: [changed, a], old: changed });
      expect(contentOf(owner).materials).toEqual([a]);
    });

    it("does not write when one was added elsewhere, then finds the item by its content", async () => {
      await addTwo(card);
      const file = fileOf(card);
      const c = { source: "/docs/c.md" };
      const now = [c, a, b];
      writeCard(file, { ...readCard(file), materials: now });
      const stale: ListEdit<Material, typeof filled>[] = [
        { kind: "modify", seen: [a, b], old: a, filled },
        { kind: "rm", seen: [a, b], old: a },
        { kind: "mv", seen: [a, b], from: 0, to: 1 },
      ];
      for (const change of stale)
        expect(await edit(card, change)).toEqual({ kind: "changed", now });
      expect(contentOf(card).materials).toEqual(now);

      await edit(card, { kind: "modify", seen: now, old: a, filled });
      expect(contentOf(card).materials).toEqual([c, { source: "/docs/new.md" }, b]);
    });

    it.each([card, task, version])(
      "adds to the end of the current list of $kind when it was changed elsewhere",
      async (owner) => {
        await addTwo(owner);
        const c = { source: "/docs/c.md" };
        // 页面上还是空的那时打开的弹框, 提交的只有新加的这条
        await edit(owner, { kind: "add", filled: { ...filled, ...c } });
        await edit(owner, { kind: "add", filled });
        expect(contentOf(owner).materials).toEqual([a, b, c, { source: "/docs/new.md" }]);
      },
    );

    it("says it was not done when the item is no longer there", async () => {
      await addTwo(card);
      const file = fileOf(card);
      writeCard(file, { ...readCard(file), materials: [b] });
      expect(await edit(card, { kind: "modify", seen: [a, b], old: a, filled })).toEqual({
        kind: "gone",
      });
      expect(await edit(card, { kind: "rm", seen: [a, b], old: a })).toEqual({ kind: "gone" });
      expect(contentOf(card).materials).toEqual([b]);
    });
  });

  describe("items", () => {
    const edit = (owner: ItemOwner, change: ListEdit<Item, { text: string; tag: string }>) =>
      submit({ what: "items", owner, edit: change });

    it.each<[string, ItemOwner, string]>([
      ["card", card, "acceptance"],
      ["task", task, "verification"],
      ["version", version, "criteria"],
    ])("adds, edits, moves and removes one of a %s", async (_name, owner, field) => {
      await edit(owner, { kind: "add", filled: { text: "一", tag: "" } });
      await edit(owner, { kind: "add", filled: { text: "二", tag: "手测" } });
      const two = { text: "二", tag: "手测" };
      expect(contentOf(owner)[field]).toEqual(["一", two]);
      await edit(owner, {
        kind: "modify",
        seen: ["一", two],
        old: two,
        filled: { text: "三", tag: "" },
      });
      expect(contentOf(owner)[field]).toEqual(["一", "三"]);
      await edit(owner, { kind: "mv", seen: ["一", "三"], from: 0, to: 1 });
      expect(contentOf(owner)[field]).toEqual(["三", "一"]);
      await edit(owner, { kind: "rm", seen: ["三", "一"], old: "三" });
      expect(contentOf(owner)[field]).toEqual(["一"]);
    });

    it("moves the one at the given position when two are the same", async () => {
      const file = fileOf(card);
      writeCard(file, { ...readCard(file), acceptance: ["一", "二", "一"] });
      await edit(card, { kind: "mv", seen: ["一", "二", "一"], from: 2, to: 1 });
      expect(contentOf(card).acceptance).toEqual(["一", "一", "二"]);
    });
  });

  describe("epic", () => {
    const epicOf = (id: string) =>
      db.prepare("SELECT epic_id FROM cards WHERE id = ?").pluck().get(id);
    const move = (seen: string | null, epic: string | null) =>
      submit({ what: "epic", card: "C1", seen, epic });

    beforeEach(() => {
      createEpic(db, "视图");
      createEpic(db, "检查");
    });

    it("moves a card into an epic, to another one, and out", async () => {
      expect(await move(null, "E1")).toMatchObject({ kind: "done" });
      expect(epicOf("C1")).toBe("E1");
      await move("E1", "E2");
      expect(epicOf("C1")).toBe("E2");
      await move("E2", null);
      expect(epicOf("C1")).toBeNull();
    });

    it("does not write when the card was moved elsewhere", async () => {
      await move(null, "E1");
      expect(await move(null, "E2")).toEqual({ kind: "changed", now: "E1" });
      expect(epicOf("C1")).toBe("E1");
    });

    it("says why when the epic no longer exists", async () => {
      db.prepare("DELETE FROM epics WHERE id = 'E2'").run();
      expect(await move(null, "E2")).toEqual({
        kind: "refused",
        reason: t("epic.notFound", { id: "E2" }),
      });
      expect(epicOf("C1")).toBeNull();
    });

    it("names the card that no longer exists", async () => {
      expect(await submit({ what: "epic", card: "C9", seen: null, epic: "E1" })).toEqual({
        kind: "gone",
        id: "C9",
      });
    });
  });

  describe("dependencies and links", () => {
    const change = (
      kind: RelationKind,
      seen: string[],
      ids: string[],
      owner: RelationOwner = card,
    ) => submit({ what: "related", owner, kind, seen, ids });

    beforeEach(() => {
      for (const title of ["二", "三", "四"]) createCard(db, fake.root, { title });
    });

    it.each<[string, RelationOwner, RelationKind]>([
      ["dependencies of a card", card, "blockedBy"],
      ["dependencies of a task", task, "blockedBy"],
      ["links of a card", card, "links"],
      ["links of a task", task, "links"],
    ])("adds two and removes one of the %s in one submission", async (_name, owner, kind) => {
      const of = () =>
        kind === "blockedBy" ? listBlockers(db, owner.id) : listLinks(db, owner.id);
      expect(await change(kind, [], ["C2"], owner)).toMatchObject({ kind: "done" });
      expect(await change(kind, ["C2"], ["C3", "C4"], owner)).toMatchObject({ kind: "done" });
      expect(of()).toEqual(["C3", "C4"]);
    });

    it("writes none of them when one would form a cycle, and says why", async () => {
      addBlock(db, "C1", "C4");
      addBlock(db, "C3", "C1");
      expect(await change("blockedBy", ["C4"], ["C2", "C3"])).toEqual({
        kind: "refused",
        reason: t("common.store.blockCycle", {
          blocked: "C1",
          blocker: "C3",
          chain: "C3 ← C1 ← C3",
        }),
      });
      expect(listBlockers(db, "C1")).toEqual(["C4"]);
    });

    it("does not write when one was added elsewhere, and returns the current ones", async () => {
      addBlock(db, "C1", "C4");
      expect(await change("blockedBy", [], ["C2"])).toEqual({ kind: "changed", now: ["C4"] });
      expect(listBlockers(db, "C1")).toEqual(["C4"]);
    });

    it("tells a picked one that no longer exists from the object itself", async () => {
      expect(await change("links", [], ["C2", "T9"])).toEqual({
        kind: "refused",
        reason: t("common.store.taskNotFound", { id: "T9" }),
      });
      expect(listLinks(db, "C1")).toEqual([]);
      expect(await change("links", [], ["C2"], { kind: "card", id: "C9" })).toEqual({
        kind: "gone",
        id: "C9",
      });
    });

    it("still changes them when the object is finished or locked", async () => {
      createEpic(db, "视图");
      for (const state of ["done", "dropped"]) {
        setState("cards", state);
        setState("tasks", state);
        db.prepare("UPDATE cards SET locked = 1").run();
        db.prepare("UPDATE tasks SET locked = 1").run();
        for (const owner of [card, task]) {
          expect(await change("blockedBy", [], ["C2"], owner)).toMatchObject({ kind: "done" });
          expect(await change("blockedBy", ["C2"], [], owner)).toMatchObject({ kind: "done" });
          expect(await change("links", [], ["C2"], owner)).toMatchObject({ kind: "done" });
          expect(await change("links", ["C2"], [], owner)).toMatchObject({ kind: "done" });
        }
        const into = { what: "epic", card: "C1", seen: null, epic: "E1" } as const;
        expect(await submit(into)).toMatchObject({ kind: "done" });
        expect(await submit({ ...into, seen: "E1", epic: null })).toMatchObject({ kind: "done" });
      }
    });
  });

  describe("rules", () => {
    const refusedText = (object: "card" | "task", id: string) => ({
      kind: "refused",
      reason: t("common.refusalFact.onlyMaterialAdd", {
        object: t(`common.object.${object}`),
        id,
        state: "done",
      }),
    });

    it.each<["cards" | "tasks", "card" | "task", TextTarget]>([
      ["cards", "card", { ...card, field: "title" }],
      ["tasks", "task", { ...task, field: "title" }],
    ])("says why a finished one in %s cannot be renamed", async (table, object, target) => {
      setState(table, "done");
      const before = contentOf(target);
      const result = await submit({ what: "text", target, seen: "旧标题", value: "新的" });
      expect(result).toEqual(refusedText(object, object === "card" ? "C1" : "T1"));
      expect(contentOf(target)).toEqual(before);
    });

    it("only adds materials to a finished card, and nothing to a locked one", async () => {
      setState("cards", "done");
      const add = () => submit({ what: "materials", owner: card, edit: { kind: "add", filled } });
      expect(await add()).toMatchObject({ kind: "done" });
      const seen = [{ source: "/docs/new.md" }];
      const old = { source: "/docs/new.md" };
      expect(
        await submit({ what: "materials", owner: card, edit: { kind: "rm", seen, old } }),
      ).toEqual(refusedText("card", "C1"));
      db.prepare("UPDATE cards SET locked = 1").run();
      expect(await add()).toEqual({
        kind: "refused",
        reason: t("card.locked", { id: "C1" }),
      });
      expect(contentOf(card).materials).toEqual(seen);
    });

    it("names the one that no longer exists", async () => {
      const target = { kind: "card", id: "C9", field: "title" } as const;
      expect(await submit({ what: "text", target, seen: "", value: "新的" })).toEqual({
        kind: "gone",
        id: "C9",
      });
    });
  });
});
