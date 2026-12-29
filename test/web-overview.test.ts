import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createElement, type FunctionComponent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, type LoaderFunctionArgs, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Assignment } from "../src/domain/assignee.ts";
import type { ActiveRow, AttentionRow } from "../src/services/overview.ts";
import { rememberProject } from "../src/services/web.ts";
import type { RowVersion } from "../src/services/web-lists.ts";
import { createCard } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { initI18n } from "../src/utils/i18n.ts";
import { ActiveSection, AttentionSection } from "../src/web/app/components/overview-sections.tsx";
import { loader } from "../src/web/app/routes/overview.tsx";
import { FAKE_ID, fakeInit } from "./utils/fake-init.ts";

// 现状页: 两块的每种行写什么、点了去哪, 没有内容时写什么

afterEach(() => initI18n("en"));

/** 画一块, 画成项目里的一页 */
function draw<Row>(section: FunctionComponent<{ rows: Row[] }>, rows: Row[]): string {
  const router = createMemoryRouter(
    [{ path: "/:project", element: createElement(section, { rows }) }],
    { initialEntries: [`/${FAKE_ID}`] },
  );
  return renderToStaticMarkup(createElement(RouterProvider, { router }));
}

/** 取一段 HTML 里的几段文字 */
const textsOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, "|")
    .split("|")
    .filter((text) => text !== "");

/** 取每一行的地址和几段文字, 编号在最前面 */
const itemsOf = (html: string) =>
  [...html.matchAll(/<li .*?<\/li>/gs)].map(([item]) => [
    item.match(/href="([^"]*)"/)?.[1]?.replace(`/${FAKE_ID}/`, ""),
    ...textsOf(item),
  ]);

const attention = (...rows: AttentionRow[]) => itemsOf(draw(AttentionSection, rows));
const active = (...rows: ActiveRow[]) => itemsOf(draw(ActiveSection, rows));

const V2: RowVersion = { kind: "unreleased", id: "V2", type: "y" };
const byHand: Assignment = { assignee: "user", result: null };
const failed: Assignment = { assignee: "user", result: "failed" };
const passed: Assignment = { assignee: "user", result: "passed" };
const agent: Assignment = { assignee: "agent", result: null };
const subagent: Assignment = { assignee: "subagent", result: null };

const task = { kind: "task", id: "T1", title: "一个 Task", card: "C4" } as const;
const card = { kind: "card", id: "C1", title: "一张卡", version: V2 } as const;
const version = { kind: "version", id: "V3", goal: "一个目标", state: "open" } as const;
const inbox = (count: number, hasNew = false) => ({ kind: "inbox", count, hasNew }) as const;

describe("a row that needs attention", () => {
  it("writes the ID, the title, what it belongs to and one label, and goes to its page", () => {
    initI18n("zh-CN");
    expect(
      attention(
        { ...task, label: byHand },
        { ...card, label: failed },
        { ...version, label: "canRelease", uncheckedGates: 0 },
        inbox(3),
      ),
    ).toEqual([
      ["tasks/T1", "T1", "一个 Task", "C4", "需要人工操作"],
      ["cards/C1", "C1", "一张卡", "V2 Y", "核对没通过"],
      ["versions/V3", "V3", "一个目标", "可以发布"],
      ["inbox", "收件箱", "3 张卡片待处理"],
    ]);
  });

  it("has a label for each of the six things to do, in either language", () => {
    const labels = [byHand, failed, passed, "needsCheck", "canRelease", "canValidate"] as const;
    const written = () =>
      attention(...labels.map((label) => ({ ...card, label }))).map((row) => row.at(-1));
    expect(written()).toEqual([
      "Needs Manual Action",
      "Checks Failed",
      "Checks Passed",
      "Needs Verification",
      "Ready to Release",
      "Ready to Validate",
    ]);
    initI18n("zh-CN");
    expect(written()).toEqual([
      "需要人工操作",
      "核对没通过",
      "核对通过",
      "需要验证",
      "可以发布",
      "可以进入确认",
    ]);
  });

  it("says when a version has no goal", () => {
    const row = { ...version, goal: undefined, label: failed };
    expect(attention(row)).toEqual([["versions/V3", "V3", "No goal", "Checks Failed"]]);
    initI18n("zh-CN");
    expect(attention(row)).toEqual([["versions/V3", "V3", "暂无目标", "核对没通过"]]);
  });

  it("counts the unchecked checkpoints after the goal, in either language", () => {
    const written = (uncheckedGates: number) =>
      attention({ ...version, label: "canRelease", uncheckedGates })[0]?.slice(2, -1);
    expect(written(0)).toEqual(["一个目标"]);
    expect(written(1)).toEqual(["一个目标", "1 unchecked checkpoint"]);
    expect(written(2)).toEqual(["一个目标", "2 unchecked checkpoints"]);
    initI18n("zh-CN");
    expect(written(1)).toEqual(["一个目标", "1 个检查点未完成"]);
    expect(written(2)).toEqual(["一个目标", "2 个检查点未完成"]);
  });

  it("counts the cards in the inbox, in either language", () => {
    expect(attention(inbox(1))).toEqual([["inbox", "Inbox", "1 card waiting"]]);
    expect(attention(inbox(3))).toEqual([["inbox", "Inbox", "3 cards waiting"]]);
    initI18n("zh-CN");
    expect(attention(inbox(1))).toEqual([["inbox", "收件箱", "1 张卡片待处理"]]);
  });

  it("has a dot on the inbox only when there are new cards", () => {
    const dot = 'role="img" aria-label="New cards"';
    expect(draw(AttentionSection, [inbox(3, true)])).toContain(dot);
    expect(draw(AttentionSection, [inbox(3)])).not.toContain('role="img"');
  });
});

describe("a row in progress", () => {
  it("writes who is on it before the state, only when marked", () => {
    initI18n("zh-CN");
    expect(
      active(
        { ...version, state: "open", assignment: agent },
        { ...card, state: "validating", assignment: subagent },
        { ...card, id: "C2", state: "developing", assignment: undefined },
      ),
    ).toEqual([
      ["versions/V3", "V3", "一个目标", "agent", "进行中"],
      ["cards/C1", "C1", "一张卡", "V2 Y", "子 agent", "确认中"],
      ["cards/C2", "C2", "一张卡", "V2 Y", "开发中"],
    ]);
  });

  it("indents a task under its card, without writing the card again", () => {
    const rows = active({ ...task, state: "doing", indented: true, assignment: undefined });
    expect(rows).toEqual([["tasks/T1", "T1", "一个 Task", "Doing"]]);
  });

  it("writes the product layer, and leaves the place empty without a version", () => {
    const row = { ...card, state: "exploring", assignment: undefined } as const;
    expect(active({ ...row, version: { kind: "product" } }, { ...row, version: null })).toEqual([
      ["cards/C1", "C1", "一张卡", "Product layer", "Exploring"],
      ["cards/C1", "C1", "一张卡", "Exploring"],
    ]);
  });
});

describe("the two sections", () => {
  it("write their title and the number of rows", () => {
    const rows = [{ ...task, label: byHand }, inbox(3)];
    expect(textsOf(draw(AttentionSection, rows)).slice(0, 2)).toEqual(["Needs attention", "2"]);
    const indented = { ...task, state: "doing", indented: true, assignment: undefined } as const;
    const parent = { ...card, state: "developing", assignment: undefined } as const;
    const texts = textsOf(draw(ActiveSection, [parent, indented]));
    expect(texts.slice(0, 2)).toEqual(["In progress", "2"]);
  });

  it("keep the title, without a number, when there is nothing", () => {
    expect(textsOf(draw(AttentionSection, []))).toEqual(["Needs attention", "None"]);
    expect(textsOf(draw(ActiveSection, []))).toEqual(["In progress", "None"]);
    initI18n("zh-CN");
    expect(textsOf(draw(AttentionSection, []))).toEqual(["需要留意", "暂无"]);
    expect(textsOf(draw(ActiveSection, []))).toEqual(["正在处理", "暂无"]);
  });
});

describe("the data of the page", () => {
  const realHome = process.env.HOME;
  let project: ReturnType<typeof fakeInit>;

  beforeEach(() => {
    project = fakeInit();
    const home = join(project.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, project.root);
  });

  afterEach(() => {
    process.env.HOME = realHome;
    project.cleanup();
  });

  it("is both sections of the project in the address", async () => {
    const db = openDb(cairnPaths(project.root).db);
    createCard(db, project.root, { title: "新来的" });
    db.close();
    const data = await loader({ params: { project: FAKE_ID } } as unknown as LoaderFunctionArgs);
    expect(data).toEqual({ attention: [inbox(1, true)], active: [] });
  });
});
