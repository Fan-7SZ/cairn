import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardDetail } from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { taskDetail } from "../src/services/tasks.ts";
import { createCard, createEpic, createTask, createVersion } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { addFlag } from "../src/store/db/flags.ts";
import { addLink } from "../src/store/db/links.ts";
import { cairnPaths, cardPaths, taskPaths } from "../src/store/paths.ts";
import { writeCard } from "../src/store/schemas/card.ts";
import { writeTask } from "../src/store/schemas/task.ts";
import { t } from "../src/utils/i18n.ts";
import { cardContent } from "../src/web/app/card.server.ts";
import { CardProperties } from "../src/web/app/components/card-properties.tsx";
import { taskContent } from "../src/web/app/task.server.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 一张卡片、一个 Task 显示在哪都要的内容: 每一样从哪读来, 没填的给什么

describe("the content of a card and a task", () => {
  let fake: FakeProject;
  let db: Db;
  let ctx: Ctx;
  let note: string;
  let steps: string;
  let gone: string;

  beforeEach(() => {
    fake = fakeInit();
    db = openDb(cairnPaths(fake.root).db);
    ctx = { db, root: fake.root, home: join(fake.base, "home") };
    note = join(fake.root, "note.md");
    steps = join(fake.root, "steps.md");
    gone = join(fake.root, "gone.md");
    writeFileSync(note, "# note");
    writeFileSync(steps, "# steps");
    createVersion(db, fake.root, { type: "y", gates: [] });
    createEpic(db, "账号");
    createEpic(db, "通知");
    // C1 是要看的, C2 挡着它, C3 依赖它, C4 和它关联
    for (const title of ["登录页改版", "统一按钮", "跳回原来的页面", "调研搜索"]) {
      createCard(db, fake.root, { type: "story", title });
    }
    createTask(db, fake.root, { cardId: "C1", title: "搭页面" }, "en");
    createTask(db, fake.root, { cardId: "C1", title: "记住账号" }, "en");
  });

  afterEach(() => {
    db.close();
    fake.cleanup();
  });

  const card = (id: string) => cardContent(ctx, cardDetail(ctx, id));
  const task = (id: string) => taskContent(ctx, taskDetail(ctx, id));
  const set = (sql: string) => db.prepare(`UPDATE ${sql}`).run();

  it("has everything a card was given", () => {
    set("cards SET state = 'validating', version = 'V1', epic_id = 'E1' WHERE id = 'C1'");
    set("cards SET assignee = 'user', check_result = 'failed' WHERE id = 'C1'");
    set("tasks SET state = 'verifying', assignee = 'subagent' WHERE id = 'T1'");
    set("tasks SET state = 'done', assignee = 'agent' WHERE id = 'T2'");
    addFlag(db, "T2", "delayed");
    addBlock(db, "C1", "C2");
    addBlock(db, "C3", "C1");
    addLink(db, "C1", "C4");
    writeCard(cardPaths(fake.root, "C1").json, {
      title: "登录页改版",
      description: "换成新的",
      materials: [{ source: note, description: "笔记" }, { source: gone }],
      acceptance: [`照 ${steps} 核`, { tag: "样子", text: `看 ${gone}` }],
    });
    expect(card("c1")).toEqual({
      id: "C1",
      type: "story",
      state: "validating",
      delayed: true,
      assignment: { assignee: "user", result: "failed" },
      version: { id: "V1", label: "V1" },
      title: "登录页改版",
      description: "换成新的",
      materials: [
        { source: note, description: "笔记", missing: false },
        { source: gone, missing: true },
      ],
      acceptance: [`照 ${steps} 核`, { tag: "样子", text: `看 ${gone}` }],
      files: [steps],
      tasks: [
        {
          id: "T1",
          title: "搭页面",
          state: "verifying",
          flag: undefined,
          assignment: { assignee: "subagent", result: null, worktree: null },
        },
        { id: "T2", title: "记住账号", state: "done", flag: "delayed", assignment: undefined },
      ],
      epic: { id: "E1", name: "账号" },
      epics: [
        { id: "E1", name: "账号" },
        { id: "E2", name: "通知" },
      ],
      blockedBy: [{ kind: "card", id: "C2", title: "统一按钮", state: "inbox" }],
      dependents: [{ kind: "card", id: "C3", title: "跳回原来的页面", state: "inbox" }],
      links: [{ kind: "card", id: "C4", title: "调研搜索", state: "inbox" }],
      access: { can: "all" },
    });
  });

  it("leaves what a card was not given empty, and says product for the product layer", () => {
    set("cards SET state = 'done', type = 'spike', product_bound = 1, locked = 1 WHERE id = 'C4'");
    expect(card("C4")).toEqual({
      id: "C4",
      type: "spike",
      state: "done",
      delayed: false,
      assignment: null,
      version: "product",
      title: "调研搜索",
      description: "",
      materials: [],
      acceptance: [],
      files: [],
      tasks: [],
      epic: null,
      epics: [
        { id: "E1", name: "账号" },
        { id: "E2", name: "通知" },
      ],
      blockedBy: [],
      dependents: [],
      links: [],
      access: { can: "none", lock: "locked" },
    });
  });

  it("has everything a task was given", () => {
    set("cards SET state = 'developing', version = 'V1' WHERE id = 'C1'");
    set("versions SET number = '0.1.0', released_at = '2026-12-29'");
    set(
      "tasks SET state = 'verifying', assignee = 'user', check_result = 'passed' WHERE id = 'T1'",
    );
    set("tasks SET worktree = '/tmp/wt/t1' WHERE id = 'T1'");
    addFlag(db, "T1", "review");
    addBlock(db, "T1", "C2");
    addBlock(db, "T2", "T1");
    addLink(db, "T1", "C4");
    const { json, handoff, implementation } = taskPaths(fake.root, "C1", "T1");
    writeTask(json, {
      title: "搭页面",
      description: "先搭出来",
      materials: [{ source: note, tag: "笔记" }, { source: gone }],
      verification: [`照 ${steps} 核`, `看 ${gone}`],
    });
    expect(task("t1")).toEqual({
      id: "T1",
      state: "verifying",
      flag: "review",
      assignment: { assignee: "user", result: "passed", worktree: "/tmp/wt/t1" },
      worktree: "/tmp/wt/t1",
      card: "C1",
      version: { id: "V1", label: "0.1.0" },
      title: "搭页面",
      description: "先搭出来",
      handoff: { path: handoff, missing: false },
      implementation: { path: implementation, missing: true },
      materials: [
        { source: note, tag: "笔记", missing: false },
        { source: gone, missing: true },
      ],
      verification: [`照 ${steps} 核`, `看 ${gone}`],
      files: [steps],
      blockedBy: [{ kind: "card", id: "C2", title: "统一按钮", state: "inbox" }],
      dependents: [{ kind: "task", id: "T2", title: "记住账号", state: "todo" }],
      links: [{ kind: "card", id: "C4", title: "调研搜索", state: "inbox" }],
      access: { can: "all" },
    });
  });

  it("leaves what a task was not given empty", () => {
    const { handoff, implementation } = taskPaths(fake.root, "C1", "T2");
    set("tasks SET state = 'done' WHERE id = 'T2'");
    writeFileSync(implementation, "# T2");
    expect(task("T2")).toEqual({
      id: "T2",
      state: "done",
      flag: undefined,
      assignment: undefined,
      worktree: null,
      card: "C1",
      version: null,
      title: "记住账号",
      description: "",
      handoff: { path: handoff, missing: false },
      implementation: { path: implementation, missing: false },
      materials: [],
      verification: [],
      files: [],
      blockedBy: [],
      dependents: [],
      links: [],
      access: { can: "add", lock: "done" },
    });
  });

  it("shows who is checking the card, only while it is being validated", () => {
    /** 画出卡片的属性, 去掉标签, 取类型以上的几行 */
    const rows = () => {
      const element = createElement(CardProperties, { card: card("C1") });
      const router = createMemoryRouter([{ path: "*", element }]);
      const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
      const text = html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");
      return text.slice(0, text.indexOf(`|${t("web.property.type")}|`));
    };
    const row = (state: string) => `|${t("web.property.state")}|${state}`;
    const check = `${row(t("card.state.validating"))}|${t("web.property.check")}`;
    set("cards SET state = 'validating'");
    expect(rows()).toBe(`${check}|${t("web.badge.unchecked")}`);
    set("cards SET assignee = 'subagent'");
    expect(rows()).toBe(`${check}|${t("common.assignee.subagent")}`);
    set("cards SET state = 'developing'");
    expect(rows()).toBe(row(t("card.state.developing")));
  });
});
