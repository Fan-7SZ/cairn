import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type ActionFunctionArgs,
  createMemoryRouter,
  type LoaderFunctionArgs,
  RouterProvider,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CardState } from "../src/domain/card.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { addFlag, removeFlag } from "../src/store/db/flags.ts";
import { insertHistory } from "../src/store/db/history.ts";
import { listTasks } from "../src/store/db/tasks.ts";
import { cairnPaths, cardPaths, globalDataPaths, taskPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { FilledTask } from "../src/web/app/card-request.ts";
import CardPage, { action, loader } from "../src/web/app/routes/card.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 卡片页: 各状态下列出哪些内容, 收件箱里的卡转去哪, 添加 Task 写了什么

const CARD = `/${FAKE_ID}/cards/C1`;

describe("the card page", () => {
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
    createCard(db, fake.root, { type: "story", title: "登录页改版" });
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const params = { project: FAKE_ID, card: "C1" };
  const load = () => loader({ params } as unknown as LoaderFunctionArgs);
  const set = (sql: string) => db.prepare(`UPDATE cards SET ${sql}`).run();

  /** 画出整页, 去掉标签 */
  const page = async () => {
    const loaderData = { card: await load() };
    const routes = [{ id: "card", path: "/:project/cards/:card", loader, Component: CardPage }];
    const router = createMemoryRouter(routes, {
      initialEntries: [CARD],
      hydrationData: { loaderData },
    });
    const element: ReactElement = createElement(RouterProvider, { router });
    const html = renderToStaticMarkup(element);
    return { html, text: html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|") };
  };

  it("sends a card in the inbox to the inbox page, keeping its ID", async () => {
    const moved = await load().catch((thrown: unknown) => thrown);
    expect(moved).toBeInstanceOf(Response);
    const { status, headers } = moved as Response;
    expect([status, headers.get("location")]).toEqual([302, `/${FAKE_ID}/inbox/C1`]);
    set("state = 'pool'");
    expect(await load()).toMatchObject({ id: "C1", state: "pool" });
  });

  describe("properties", () => {
    /** 取右边开头的状态、类型、版本三行 */
    const properties = async () => {
      const { html, text } = await page();
      const from = text.indexOf(`|${t("web.property.state")}|`);
      return {
        text: text.slice(from, text.indexOf(`|${t("web.property.epic")}|`)),
        toVersion: html.match(/href="([^"]*\/versions\/[^"]*)"/)?.[1],
      };
    };
    const [state, type, version, none] = [
      t("web.property.state"),
      t("web.property.type"),
      t("web.property.version"),
      t("web.property.none"),
    ];

    it("shows the ID of an unreleased version and the number of a released one", async () => {
      createVersion(db, fake.root, { type: "y", gates: [] });
      set("state = 'developing', version = 'V1'");
      const toVersion = `/${FAKE_ID}/versions/V1`;
      const developing = `|${state}|${t("card.state.developing")}`;
      const story = `|${type}|${t("card.type.story")}`;
      expect(await properties()).toEqual({
        text: `${developing}${story}|${version}|V1`,
        toVersion,
      });
      set("state = 'done', locked = 1");
      db.prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-24'").run();
      expect(await properties()).toEqual({
        text: `|${state}|${t("card.state.done")}${story}|${version}|0.1.0`,
        toVersion,
      });
    });

    it("says next to the state that it was delayed, only while a task still says so", async () => {
      const ready = `|${state}|${t("card.state.ready")}`;
      const rest = `|${type}|${t("card.type.story")}|${version}|${none}`;
      set("state = 'ready'");
      createTask(db, fake.root, { cardId: "C1", title: "搭页面" }, "en");
      expect((await properties()).text).toBe(`${ready}${rest}`);
      addFlag(db, "T1", "delayed");
      expect((await properties()).text).toBe(`${ready}|${t("web.badge.delayed")}${rest}`);
      removeFlag(db, "T1", "delayed");
      addFlag(db, "T1", "review");
      expect((await properties()).text).toBe(`${ready}${rest}`);
    });

    it("shows the product layer without a link, and none when there is nothing", async () => {
      set("state = 'exploring', type = 'spike', product_bound = 1");
      expect(await properties()).toEqual({
        text: `|${state}|${t("card.state.exploring")}|${type}|${t("card.type.spike")}|${version}|${t("web.property.productLayer")}`,
        toVersion: undefined,
      });
      set("state = 'pool', type = NULL, product_bound = 0");
      expect(await properties()).toEqual({
        text: `|${state}|${t("card.state.pool")}|${type}|${none}|${version}|${none}`,
        toVersion: undefined,
      });
    });
  });

  it("shows the conclusion or the reason as it was written, only when finished", async () => {
    const move = (from: CardState, to: CardState, message?: string) => {
      insertHistory(db, { kind: "card", objectId: "C1", from, to, message });
      set(`state = '${to}'`);
    };
    const titles = [t("web.section.conclusion"), t("web.section.dropReason")];
    const shown = async () => {
      const { text } = await page();
      return titles.map((title) => text.split(`|${title}|`)[1]?.split("|")[0]);
    };
    move("inbox", "pool", "先放着");
    expect(await shown()).toEqual([undefined, undefined]);
    // 没结束时只在状态历史里有
    expect((await page()).text.split("|先放着|")).toHaveLength(2);
    move("validating", "done", "全部符合");
    expect(await shown()).toEqual(["全部符合", undefined]);
    move("pool", "dropped", "duplicate of C12");
    expect(await shown()).toEqual([undefined, "duplicate of C12"]);
  });

  it("lists the check records with a link to each, and to a new one while it can change", async () => {
    const { checks } = cardPaths(fake.root, "C1");
    mkdirSync(checks, { recursive: true });
    for (const file of ["2026-12-24-round-2.md", "2026-12-20-round-1.md", "手测.md"]) {
      writeFileSync(join(checks, file), "");
    }
    const links = async () =>
      [...(await page()).html.matchAll(/href="([^"]*\/checks\/[^"]*)"/g)].map((match) => match[1]);
    const records = [
      `${CARD}/checks/2026-12-24-round-2.md`,
      `${CARD}/checks/2026-12-20-round-1.md`,
      `${CARD}/checks/${encodeURIComponent("手测.md")}`,
    ];
    set("state = 'developing'");
    expect(await links()).toEqual([`${CARD}/checks/new`, ...records]);
    set("state = 'done'");
    expect(await links()).toEqual(records);
  });

  it("lists every task with its state and who is on it, dropped ones too", async () => {
    for (const title of ["第一步", "第二步", "第三步"]) {
      createTask(db, fake.root, { cardId: "C1", title }, "en");
    }
    set("state = 'developing'");
    db.prepare("UPDATE tasks SET state = 'doing', assignee = 'agent' WHERE id = 'T2'").run();
    db.prepare("UPDATE tasks SET state = 'dropped', assignee = 'agent' WHERE id = 'T3'").run();
    expect((await load()).tasks).toEqual([
      { id: "T1", title: "第一步", state: "todo", assignment: undefined },
      {
        id: "T2",
        title: "第二步",
        state: "doing",
        assignment: { assignee: "agent", result: null, worktree: null },
      },
      { id: "T3", title: "第三步", state: "dropped", assignment: undefined },
    ]);
    expect((await page()).html).toContain(`href="/${FAKE_ID}/tasks/T3"`);
  });

  describe("adding a task", () => {
    const submit = (task: FilledTask) => {
      const request = new Request(`http://127.0.0.1${CARD}`, {
        method: "POST",
        body: JSON.stringify({ what: "addTask", task }),
      });
      return action({ request, params } as unknown as ActionFunctionArgs);
    };
    const saved = (id: string) =>
      JSON.parse(readFileSync(taskPaths(fake.root, "C1", id).json, "utf8"));

    it.each(["discussing", "developing"])(
      "writes the trimmed title, and the description only when there is one, in %s",
      async (state) => {
        set(`state = '${state}'`);
        expect(await submit({ title: "  第一步 ", description: " " })).toMatchObject({
          kind: "done",
        });
        expect(saved("T1")).toEqual({ title: "第一步" });
        expect(readFileSync(taskPaths(fake.root, "C1", "T1").handoff, "utf8")).toMatch(
          /^# T1 第一步\n/,
        );
        await submit({ title: "第二步", description: "先搭页面" });
        expect(saved("T2")).toEqual({ title: "第二步", description: "先搭页面" });
      },
    );

    it("says why it cannot, and adds nothing, once the card has moved on", async () => {
      set("state = 'validating'");
      expect(await submit({ title: "第一步", description: "" })).toEqual({
        kind: "refused",
        reason: t("task.cardCannotAddTasks", {
          id: "C1",
          state: t("card.state.validating"),
          allowed: `${t("card.state.discussing")} | ${t("card.state.developing")}`,
        }),
      });
      expect(listTasks(db)).toEqual([]);
    });

    it("is only offered while discussing and developing", async () => {
      const offered: string[] = [];
      for (const state of ["pool", "ready", "discussing", "developing", "validating", "done"]) {
        set(`state = '${state}'`);
        if ((await load()).canAddTasks) offered.push(state);
      }
      expect(offered).toEqual(["discussing", "developing"]);
    });
  });
});
