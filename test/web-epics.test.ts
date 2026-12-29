import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type ActionFunctionArgs, MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ctx } from "../src/services/context.ts";
import {
  changeEpicCards,
  type EpicWithCards,
  epicCardIds,
  listCardsWithEpic,
  listEpicsWithCards,
} from "../src/services/epics.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createEpic, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { deleteEpic, findEpic, listEpics, setEpicDescription } from "../src/store/db/epics.ts";
import { cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { EpicSection } from "../src/web/app/components/epic-section.tsx";
import type { EditRequest } from "../src/web/app/edit-request.ts";
import { epicUrl, withEpicOpen } from "../src/web/app/open-epics.ts";
import { action } from "../src/web/app/routes/edit.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 项目页的分组: 读哪些卡片, 新建、改、删时存成什么, 展开了哪些

describe("epics of the project page", () => {
  let fake: FakeProject;
  let db: Db;
  let ctx: Ctx;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    const home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    db = openDb(cairnPaths(fake.root).db);
    ctx = { db, root: fake.root, home };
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

  /** 列出分组的编号、名称和描述 */
  const epics = () => listEpics(db).map(({ id, name, description }) => ({ id, name, description }));

  describe("listing", () => {
    it("has every card of each epic, those not ended first, then the newest first", () => {
      createEpic(db, "视图", "看板和表格");
      createEpic(db, "存储");
      const states = ["done", "inbox", "dropped", "developing", "pool"];
      for (const [index, state] of states.entries()) {
        const card = { type: "story", title: `第 ${index + 1} 张`, epicId: "E1" } as const;
        const id = createCard(db, fake.root, card);
        db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, id);
      }
      createCard(db, fake.root, { type: "bug", title: "不在分组里" });
      const listed = listEpicsWithCards(ctx);
      expect(listed.map(({ cards, ...epic }) => [epic, cards.map(({ id }) => id)])).toEqual([
        [{ id: "E1", name: "视图", description: "看板和表格" }, ["C5", "C4", "C2", "C3", "C1"]],
        [{ id: "E2", name: "存储", description: null }, []],
      ]);
      expect(listed[0]?.cards[1]).toEqual({
        id: "C4",
        title: "第 4 张",
        state: "developing",
        type: "story",
      });
    });
  });

  describe("creating", () => {
    const create = (name: string, description = "") =>
      submit({ what: "newEpic", filled: { name, description } });

    it("trims the name and the description, and returns the ID", async () => {
      expect(await create(" 视图 ", " 看板和表格 ")).toEqual({ kind: "done", value: { id: "E1" } });
      expect(epics()).toEqual([{ id: "E1", name: "视图", description: "看板和表格" }]);
    });

    it("stores no description when it is blank", async () => {
      await create("视图", "  ");
      expect(epics()).toEqual([{ id: "E1", name: "视图", description: null }]);
    });

    it.each([
      ["taken", "视图 ", t("epic.alreadyExists", { name: "视图" })],
      ["like an ID", " E12", t("epic.nameLooksLikeId", { name: "E12" })],
    ])("creates nothing when the name is %s", async (_why, name, reason) => {
      createEpic(db, "视图");
      expect(await create(name)).toEqual({ kind: "refused", reason });
      expect(epics()).toHaveLength(1);
    });
  });

  describe("editing", () => {
    const seen = { name: "视图", description: "看板和表格" };

    beforeEach(() => {
      createEpic(db, seen.name, seen.description);
      createEpic(db, "存储");
    });

    const edit = (name: string, description: string, epic = "E1") =>
      submit({ what: "epicInfo", epic, seen, filled: { name, description } });

    it("trims and writes both", async () => {
      expect(await edit(" 界面 ", " 说明 ")).toMatchObject({ kind: "done" });
      expect(epics()[0]).toEqual({ id: "E1", name: "界面", description: "说明" });
    });

    it("keeps its own name", async () => {
      expect(await edit("视图", "说明")).toMatchObject({ kind: "done" });
      expect(epics()[0]).toEqual({ id: "E1", name: "视图", description: "说明" });
    });

    it("stores no description when it is cleared", async () => {
      expect(await edit("视图", " ")).toMatchObject({ kind: "done" });
      expect(epics()[0]).toEqual({ id: "E1", name: "视图", description: null });
    });

    it.each([
      ["taken", "存储", t("epic.alreadyExists", { name: "存储" })],
      ["like an ID", "e12", t("epic.nameLooksLikeId", { name: "e12" })],
    ])("writes nothing when the name is %s", async (_why, name, reason) => {
      expect(await edit(name, "新的")).toEqual({ kind: "refused", reason });
      expect(epics()[0]).toEqual({ id: "E1", ...seen });
    });

    it.each([
      ["name", { name: "别处改的" }],
      ["description", { description: "别处改的" }],
    ])("writes nothing when the %s was changed elsewhere", async (column, change) => {
      db.prepare(`UPDATE epics SET ${column} = '别处改的' WHERE id = 'E1'`).run();
      expect(await edit("界面", "新的")).toEqual({ kind: "changed", now: { ...seen, ...change } });
      expect(epics()[0]).toEqual({ id: "E1", ...seen, ...change });
    });

    it("says it is gone when it was deleted elsewhere", async () => {
      deleteEpic(db, "E1");
      expect(await edit("界面", "")).toEqual({ kind: "gone", id: "E1" });
    });
  });

  describe("managing cards", () => {
    const epicOf = () =>
      Object.fromEntries(listCardsWithEpic(ctx).map(({ id, epic }) => [id, epic?.id ?? null]));

    // E1 里 C1、C2, E2 里 C3, C4 未分组
    beforeEach(() => {
      createEpic(db, "视图");
      createEpic(db, "存储");
      for (const [title, epicId] of [
        ["一", "E1"],
        ["二", "E1"],
        ["三", "E2"],
        ["四", undefined],
      ] as const) {
        createCard(db, fake.root, { type: "story", title, epicId });
      }
    });

    const manage = (seen: string[], ids: string[], epic = "E1") =>
      submit({ what: "epicCards", epic, seen, ids });

    it("can pick every card with its epic, the newest first: in the inbox, ended, released", () => {
      const update = db.prepare("UPDATE cards SET state = ?, version = ? WHERE id = ?");
      const version = createVersion(db, fake.root, { type: "y", goal: "", gates: [] }).id;
      db.prepare("UPDATE versions SET number = '0.1.0', released_at = 'x'").run();
      update.run("dropped", null, "C2");
      update.run("done", version, "C3");
      const views = { id: "E1", name: "视图" };
      expect(listCardsWithEpic(ctx)).toEqual([
        { id: "C4", title: "四", state: "inbox", type: "story", epic: null },
        {
          id: "C3",
          title: "三",
          state: "done",
          type: "story",
          epic: { id: "E2", name: "存储" },
        },
        { id: "C2", title: "二", state: "dropped", type: "story", epic: views },
        { id: "C1", title: "一", state: "inbox", type: "story", epic: views },
      ]);
    });

    it("ends up with exactly the given cards, taking one from another epic", () => {
      changeEpicCards(ctx, "E1", ["C4", "C3", "C2"]);
      expect(epicOf()).toEqual({ C1: null, C2: "E1", C3: "E1", C4: "E1" });
      changeEpicCards(ctx, "E1", []);
      expect(epicOf()).toEqual({ C1: null, C2: null, C3: null, C4: null });
    });

    it("writes them whatever order the page lists them in", async () => {
      expect(await manage(["C2", "C1"], ["C3", "C2"])).toMatchObject({ kind: "done" });
      expect(epicOf()).toEqual({ C1: null, C2: "E1", C3: "E1", C4: null });
    });

    it("changes nothing and says why when one of them does not exist", async () => {
      expect(await manage(["C1", "C2"], ["C3", "C9"])).toEqual({
        kind: "refused",
        reason: t("common.store.cardNotFound", { id: "C9" }),
      });
      expect(epicOf()).toEqual({ C1: "E1", C2: "E1", C3: "E2", C4: null });
    });

    it("writes nothing when the cards of this epic were changed elsewhere", async () => {
      changeEpicCards(ctx, "E1", ["C1", "C2", "C4"]);
      expect(await manage(["C2", "C1"], ["C2"])).toEqual({
        kind: "changed",
        now: ["C1", "C2", "C4"],
      });
      expect(epicCardIds(ctx, "E1")).toEqual(["C1", "C2", "C4"]);
    });

    it("does not care about changes of other epics", async () => {
      createEpic(db, "命令行");
      changeEpicCards(ctx, "E3", ["C3"]);
      expect(await manage(["C1", "C2"], ["C1", "C2", "C3"])).toMatchObject({ kind: "done" });
      expect(epicOf()).toEqual({ C1: "E1", C2: "E1", C3: "E1", C4: null });
    });

    it("says it is gone when the epic was deleted elsewhere", async () => {
      expect(await manage([], ["C4"], "E9")).toEqual({ kind: "gone", id: "E9" });
    });
  });

  describe("deleting", () => {
    const remove = () => submit({ what: "removeEpic", epic: "E1" });

    beforeEach(() => {
      createEpic(db, "视图");
    });

    it("removes an empty one, and returns its ID", async () => {
      expect(await remove()).toMatchObject({ kind: "done", value: { id: "E1" } });
      expect(findEpic(db, "E1")).toBeUndefined();
      expect(await remove()).toEqual({ kind: "gone", id: "E1" });
    });

    it("keeps one that has cards, even if they have ended", async () => {
      createCard(db, fake.root, { type: "story", title: "登录页", epicId: "E1" });
      db.prepare("UPDATE cards SET state = 'done'").run();
      expect(await remove()).toEqual({ kind: "changed", now: ["C1"] });
      expect(findEpic(db, "E1")).toBeDefined();
    });
  });

  it("clears the description in the database", () => {
    createEpic(db, "视图", "看板和表格");
    setEpicDescription(db, "E1", null);
    expect(findEpic(db, "E1")?.description).toBeNull();
  });
});

describe("which epics are open", () => {
  const change = (query: string, id: string, open: boolean) =>
    withEpicOpen(new URLSearchParams(query), id, open).toString();

  it("adds and removes one, and leaves the rest", () => {
    expect(change("", "E1", true)).toBe("open=E1");
    expect(change("x=1&open=E1", "E2", true)).toBe("x=1&open=E1&open=E2");
    expect(change("open=E1&open=E2", "E1", false)).toBe("open=E2");
    expect(change("open=E1", "E1", false)).toBe("");
  });

  it("links to one open epic", () => {
    expect(epicUrl("/p1", "E3")).toBe("/p1/project?open=E3#E3");
  });
});

describe("EpicSection", () => {
  const noop = () => {};
  const control = {
    open: false,
    onOpenChange: noop,
    changed: false,
    refused: undefined,
    done: false,
  };
  const submission = { control, onSubmit: noop };
  const manage = { ...submission, candidates: [], onOpen: noop };
  const edit = { create: submission, manage, modify: submission, remove: submission };
  const list: EpicWithCards[] = [
    {
      id: "E1",
      name: "视图",
      description: "看板和表格",
      cards: [{ id: "C1", title: "登录页", state: "pool", type: "story" }],
    },
    { id: "E2", name: "存储", description: null, cards: [] },
  ];

  const section = (epics: EpicWithCards[], open: string[] = []) => {
    const props = { base: "/p1", epics, open, onOpenChange: noop, edit };
    return renderToStaticMarkup(
      createElement(MemoryRouter, null, createElement(EpicSection, props)),
    );
  };
  const textOf = (markup: string) => markup.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
  const head = `|${t("web.tree.epics")}|2|${t("web.dialog.epicInfo.create")}|`;
  const cards = (count: number) => t("web.project.cards", { count });

  it("shows the name, the description and how many cards", () => {
    expect(textOf(section(list))).toBe(
      `${head}E1 视图|看板和表格|${cards(1)}|E2 存储|${cards(0)}|`,
    );
  });

  it("shows the cards of the open ones only, and says when there are none", () => {
    const markup = section(list, ["E1", "E2"]);
    expect(markup).toContain('href="/p1/cards/C1"');
    expect(textOf(markup)).toContain("|登录页|");
    expect(textOf(markup)).toContain(`|${t("web.project.noCards")}|`);
    expect(section(list, ["E2"])).not.toContain("登录页");
  });

  it("can be scrolled to by its ID", () => {
    expect(section(list)).toMatch(/<li id="E1"/);
  });

  it("says there are no epics", () => {
    expect(textOf(section([]))).toBe(
      `|${t("web.tree.epics")}|${t("web.dialog.epicInfo.create")}|${t("web.project.noEpics")}|`,
    );
  });
});
