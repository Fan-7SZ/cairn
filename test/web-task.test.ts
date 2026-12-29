import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, type LoaderFunctionArgs, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { TaskState } from "../src/domain/task.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { addFlag, removeFlag } from "../src/store/db/flags.ts";
import { insertHistory } from "../src/store/db/history.ts";
import { cairnPaths, globalDataPaths, taskPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import TaskPage, { loader } from "../src/web/app/routes/task.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// Task 页: 右侧一列跟着状态变, 两份文档、结论、核对记录列出什么

const TASK = `/${FAKE_ID}/tasks/T1`;

describe("the task page", () => {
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
    createTask(db, fake.root, { cardId: "C1", title: "第一步" }, "en");
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const params = { project: FAKE_ID, task: "T1" };
  const load = () => loader({ params } as unknown as LoaderFunctionArgs);
  const set = (sql: string) => db.prepare(`UPDATE tasks SET ${sql}`).run();

  /** 画出整页, 去掉标签 */
  const page = async () => {
    const loaderData = { task: await load() };
    const routes = [{ id: "task", path: "/:project/tasks/:task", loader, Component: TaskPage }];
    const router = createMemoryRouter(routes, {
      initialEntries: [TASK],
      hydrationData: { loaderData },
    });
    const element: ReactElement = createElement(RouterProvider, { router });
    const html = renderToStaticMarkup(element);
    return { html, text: html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|") };
  };

  describe("properties", () => {
    /** 取右边依赖以上的几行 */
    const properties = async () => {
      const { text } = await page();
      const from = text.indexOf(`|${t("web.property.state")}|`);
      return text.slice(from, text.indexOf(`|${t("web.property.dependencies")}|`));
    };
    const none = t("web.list.none");
    const assignee = t("web.property.assignee");
    const worktree = t("web.property.worktree");
    const below = `|${t("web.property.card")}|C1|${t("web.property.version")}|${t("web.property.none")}`;
    /** 拼出状态一行, 后面跟着它的标记 */
    const stateRow = (state: string, ...badges: string[]) =>
      ["", t("web.property.state"), state, ...badges].join("|");

    it("shows who is on it while doing, the check while verifying, and the worktree until it ends", async () => {
      const doing = stateRow(t("task.state.doing"));
      const verifying = stateRow(t("task.state.verifying"));
      expect(await properties()).toBe(`${stateRow(t("task.state.todo"))}${below}`);
      set("state = 'doing'");
      expect(await properties()).toBe(`${doing}|${assignee}|${none}${below}`);
      set("assignee = 'subagent'");
      const subagent = t("common.assignee.subagent");
      expect(await properties()).toBe(`${doing}|${assignee}|${subagent}${below}`);
      set("worktree = '/tmp/wt/t1'");
      const inWorktree = `|${worktree}|…/wt/t1`;
      expect(await properties()).toBe(`${doing}|${assignee}|${subagent}${inWorktree}${below}`);
      set("state = 'verifying'");
      const check = `|${t("web.property.check")}`;
      expect(await properties()).toBe(`${verifying}${check}|${subagent}${inWorktree}${below}`);
      // 标记清掉以后路径还在
      const unchecked = `${verifying}${check}|${t("web.badge.unchecked")}`;
      set("assignee = NULL");
      expect(await properties()).toBe(`${unchecked}${inWorktree}${below}`);
      set("worktree = NULL");
      expect(await properties()).toBe(`${unchecked}${below}`);
      // 实现中标着人的不算
      set("state = 'doing', assignee = 'user', worktree = NULL");
      expect(await properties()).toBe(`${doing}|${assignee}|${none}${below}`);
      // 待开始的还显示路径, 结束以后库里有也不显示
      set("state = 'todo', assignee = 'agent', worktree = '/tmp/wt/t1'");
      expect(await properties()).toBe(`${stateRow(t("task.state.todo"))}${inWorktree}${below}`);
      for (const state of ["done", "dropped"] as const) {
        set(`state = '${state}'`);
        expect(await properties()).toBe(`${stateRow(t(`task.state.${state}`))}${below}`);
      }
    });

    it("shows the flag next to the state, and nothing more when it is locked", async () => {
      const done = t("task.state.done");
      set("state = 'done'");
      addFlag(db, "T1", "delayed");
      expect(await properties()).toBe(`${stateRow(done, t("task.flag.delayed"))}${below}`);
      removeFlag(db, "T1", "delayed");
      addFlag(db, "T1", "review");
      expect(await properties()).toBe(`${stateRow(done, t("task.flag.review"))}${below}`);
      removeFlag(db, "T1", "review");
      set("locked = 1");
      expect(await properties()).toBe(`${stateRow(done)}${below}`);
    });

    it("links to the card, and to the version by its ID, released or not", async () => {
      createVersion(db, fake.root, { type: "y", gates: [] });
      db.prepare("UPDATE cards SET state = 'developing', version = 'V1'").run();
      const link = async () =>
        (await page()).html.match(/href="([^"]*\/versions\/[^"]*)".*?>([^<>]+)</)?.slice(1);
      const toVersion = `/${FAKE_ID}/versions/V1`;
      expect(await link()).toEqual([toVersion, "V1"]);
      db.prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-25'").run();
      expect(await link()).toEqual([toVersion, "0.1.0"]);
      const { html } = await page();
      expect(html.split(`href="/${FAKE_ID}/cards/C1"`)).toHaveLength(3);
    });
  });

  it("has the steps of its state next to the ID, with why they cannot be used", async () => {
    /** 取编号到标题之间的文字 */
    const header = async () => (await page()).text.match(/\|T1(\|.*?)?\|第一步/)?.[1];
    db.prepare("UPDATE cards SET state = 'developing'").run();
    expect(await header()).toBe(`|${t("web.step.remove")}|${t("web.step.start")}`);
    db.prepare("UPDATE cards SET state = 'discussing'").run();
    expect(await header()).toBe(
      `|${t("web.gap.cardNotDeveloping", { id: "C1" })}|${t("web.step.remove")}|${t("web.step.start")}`,
    );
    set("state = 'dropped'");
    expect(await header()).toBeUndefined();
  });

  it("links to the handoff and the implementation, and says none for a missing file", async () => {
    const { handoff, implementation } = taskPaths(fake.root, "C1", "T1");
    const [handoffName, implementationName, none] = [
      t("web.tree.handoff"),
      t("web.tree.implementation"),
      t("web.list.none"),
    ];
    /** 取这一节的文字和链接 */
    const docs = async () => {
      const { html } = await page();
      const section = html.split(`>${t("web.section.taskDocs")}</h2>`)[1]?.split("</section>")[0];
      return {
        text: section?.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"),
        links: [...(section ?? "").matchAll(/href="([^"]*)"/g)].map((match) => match[1]),
      };
    };
    const to = (path: string) => `${TASK}/doc?path=${encodeURIComponent(path)}`;
    expect(await docs()).toEqual({
      text: `|${handoffName}|${implementationName}|${none}|`,
      links: [to(handoff)],
    });
    writeFileSync(implementation, "# T1");
    expect(await docs()).toEqual({
      text: `|${handoffName}|${implementationName}|`,
      links: [to(handoff), to(implementation)],
    });
    rmSync(handoff);
    expect(await docs()).toEqual({
      text: `|${handoffName}|${none}|${implementationName}|`,
      links: [to(implementation)],
    });
  });

  it("shows how it ended last, and nothing once it is moved back", async () => {
    const move = (from: TaskState, to: TaskState, message?: string) => {
      insertHistory(db, { kind: "task", objectId: "T1", from, to, message });
      set(`state = '${to}'`);
    };
    const titles = [t("web.section.conclusion"), t("web.section.dropReason")];
    const shown = async () => {
      const { text } = await page();
      return titles.map((title) => text.split(`|${title}|`)[1]?.split("|")[0]);
    };
    move("verifying", "done", "第一次通过");
    expect(await shown()).toEqual(["第一次通过", undefined]);
    move("done", "todo", "撤掉重做");
    expect(await shown()).toEqual([undefined, undefined]);
    move("verifying", "done", "第二次通过");
    expect(await shown()).toEqual(["第二次通过", undefined]);
    move("doing", "dropped", "不做了");
    expect(await shown()).toEqual([undefined, "不做了"]);
  });

  it("lists the check records with a link to each, and to a new one until it ends", async () => {
    const { checks } = taskPaths(fake.root, "C1", "T1");
    mkdirSync(checks, { recursive: true });
    for (const file of ["2026-12-24-round-2.md", "2026-12-20-round-1.md"]) {
      writeFileSync(join(checks, file), "");
    }
    const links = async () =>
      [...(await page()).html.matchAll(/href="([^"]*\/checks\/[^"]*)"/g)].map((match) => match[1]);
    const records = [
      `${TASK}/checks/2026-12-24-round-2.md`,
      `${TASK}/checks/2026-12-20-round-1.md`,
    ];
    for (const state of ["todo", "doing", "verifying"]) {
      set(`state = '${state}'`);
      expect(await links()).toEqual([`${TASK}/checks/new`, ...records]);
    }
    for (const state of ["done", "dropped"]) {
      set(`state = '${state}'`);
      expect(await links()).toEqual(records);
    }
  });
});
