import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, type LoaderFunctionArgs, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mergeVersion } from "../src/services/versions.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import type { HistoryKind } from "../src/store/db/history.ts";
import {
  cairnPaths,
  cardPaths,
  globalDataPaths,
  taskPaths,
  versionPaths,
} from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { checkUrl, docUrl } from "../src/web/app/files.ts";
import CheckPage, { loader } from "../src/web/app/routes/check.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 看一轮核对记录的页面: 页头写什么, 什么时候能编辑, 正文和右边一列

const KINDS = ["card", "task", "version"] as const;
const ROUND_1 = "2026-12-22-round-1.md";
const ROUND_2 = "2026-12-23-round-2.md";

describe("the check record page", () => {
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
    createVersion(db, fake.root, { type: "y", gates: [] });
    for (const kind of KINDS) {
      put(kind, ROUND_1, "第一次核对");
      put(kind, ROUND_2, "第二次核对");
    }
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  /** 列出一种对象的编号、页面地址和它的文件 */
  const ownerOf = (kind: HistoryKind) => {
    switch (kind) {
      case "card":
        return { id: "C1", url: `/${FAKE_ID}/cards/C1`, ...cardPaths(fake.root, "C1") };
      case "task":
        return { id: "T1", url: `/${FAKE_ID}/tasks/T1`, ...taskPaths(fake.root, "C1", "T1") };
      case "version":
        return { id: "V1", url: `/${FAKE_ID}/versions/V1`, ...versionPaths(fake.root, "V1") };
    }
  };

  /** 在 checks/ 里写一份文件 */
  const put = (kind: HistoryKind, file: string, text: string) => {
    const { checks } = ownerOf(kind);
    mkdirSync(checks, { recursive: true });
    writeFileSync(join(checks, file), text);
  };

  /** 给对象的 JSON 加几个字段 */
  const fill = (kind: HistoryKind, fields: object) => {
    const { json } = ownerOf(kind);
    writeFileSync(json, JSON.stringify({ ...JSON.parse(readFileSync(json, "utf8")), ...fields }));
  };

  const load = (kind: HistoryKind, file: string, from?: string) => {
    const { id, url } = ownerOf(kind);
    return loader({
      params: { project: FAKE_ID, [kind]: id, file },
      request: new Request(`http://127.0.0.1${checkUrl(url, { file, from })}`),
    } as unknown as LoaderFunctionArgs);
  };

  /** 画出整页, 文字之间用竖线隔开 */
  const page = async (kind: HistoryKind, file: string, from?: string) => {
    const loaderData = { check: await load(kind, file, from) };
    const routes = [{ id: "check", path: "/:project/*", loader, Component: CheckPage }];
    const router = createMemoryRouter(routes, {
      initialEntries: [checkUrl(ownerOf(kind).url, { file, from })],
      hydrationData: { loaderData },
    });
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    return { html, text: html.replace(/<[^>]+>/g, "|").replace(/\|[\n|]*/g, "|") };
  };

  const check = t("web.page.check");
  const open = t("web.file.openInEditor");
  const edit = t("web.list.edit");
  const round = (number: number) => t("web.list.round", { round: number });

  describe("header", () => {
    it.each(KINDS)("%s: names the owner, the round and the date", async (kind) => {
      const { id, url } = ownerOf(kind);
      const { html, text } = await page(kind, ROUND_1);
      const header = `|${id} ${round(1)}|${id}|${check}|${round(1)}|2026-12-22|${open}|第一次核对|`;
      expect(text.slice(0, header.length)).toBe(header);
      expect(html).toContain(`href="${url}"`);
    });

    it("names a file by its file name when it is not a round", async () => {
      put("card", "随手记.md", "记一下");
      const { text } = await page("card", "随手记.md");
      const header = `|C1 随手记.md|C1|${check}|随手记.md|${open}|记一下|`;
      expect(text.slice(0, header.length)).toBe(header);
    });

    it("tells apart the same round of a version merged in, and says where it is from", async () => {
      createVersion(db, fake.root, { type: "y", gates: [] });
      const { checks } = versionPaths(fake.root, "V2");
      mkdirSync(checks);
      writeFileSync(join(checks, ROUND_2), "V2 的核对");
      mergeVersion({ db, root: fake.root, home: fake.base }, "V2", "V1");
      const from = t("web.list.from", { version: "V2" });
      const merged = await page("version", ROUND_2, "V2");
      const title = `|V1 ${round(2)}|V1|${check}|${round(2)}|2026-12-23|`;
      expect(merged.text.startsWith(`${title}${from}|${open}|V2 的核对|`)).toBe(true);
      const own = await page("version", ROUND_2);
      expect(own.text.startsWith(`${title}${open}|${edit}|第二次核对|`)).toBe(true);
    });
  });

  describe("when it can be edited", () => {
    const editHref = (kind: HistoryKind) => `href="${ownerOf(kind).url}/checks/${ROUND_2}/edit"`;
    const table = { card: "cards", task: "tasks" };

    it.each(KINDS)("%s: only the last round", async (kind) => {
      expect((await page(kind, ROUND_2)).html).toContain(editHref(kind));
      expect((await page(kind, ROUND_1)).text).not.toContain(`|${edit}|`);
    });

    it.each(["card", "task"] as const)("%s: not once it is done or dropped", async (kind) => {
      for (const state of ["done", "dropped"]) {
        db.prepare(`UPDATE ${table[kind]} SET state = ?`).run(state);
        const { text } = await page(kind, ROUND_2);
        expect(text).not.toContain(`|${edit}|`);
        expect(text).toContain(`|${open}|`);
      }
    });

    it("version: still when verified, not once released", async () => {
      db.prepare("UPDATE versions SET verified_at = '2026-12-24T00:00:00Z'").run();
      expect((await page("version", ROUND_2)).html).toContain(editHref("version"));
      db.prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-25'").run();
      const { text } = await page("version", ROUND_2);
      expect(text).not.toContain(`|${edit}|`);
      expect(text).toContain(`|${open}|`);
      expect(text.startsWith(`|0.1.0 ${round(2)}|0.1.0|${check}|`)).toBe(true);
    });
  });

  it("shows markdown, with links relative to the check record", async () => {
    put("task", ROUND_2, "**没通过**\n\n[讨论](../../../讨论.md)");
    const { html } = await page("task", ROUND_2);
    expect(html).toContain("没通过</strong>");
    const target = join(cardPaths(fake.root, "C1").dir, "讨论.md");
    expect(html).toContain(`href="${docUrl(ownerOf("task").url, target)}"`);
  });

  it("links the code that is a file that exists", async () => {
    const file = join(fake.base, "a.md");
    writeFileSync(file, "");
    put("card", ROUND_2, `对过 \`${file}\`，\`/posts/1\` 返回 404`);
    const { html } = await page("card", ROUND_2);
    expect(html).toContain(`href="${docUrl(ownerOf("card").url, file)}"`);
    expect(html).not.toContain(docUrl(ownerOf("card").url, "/posts/1"));
  });

  describe("what to check against", () => {
    const FIELDS = [
      { kind: "card", field: "acceptance", title: t("web.section.acceptance") },
      { kind: "task", field: "verification", title: t("web.section.verification") },
      { kind: "version", field: "criteria", title: t("web.section.criteria") },
    ] as const;

    it.each(FIELDS)("$kind: lists its $field, opened in this tab", async (each) => {
      const { kind, field, title } = each;
      const file = join(fake.base, "a.md");
      writeFileSync(file, "");
      const items = ["打开 /posts/1 返回 404", `看 ${file}「第 2 节」`];
      fill(kind, { goal: undefined, [field]: items });
      const { html, text } = await page(kind, ROUND_2);
      expect(text.endsWith(`|${title}|2|1|打开 /posts/1 返回 404|2|看 |a.md|「第 2 节」|`)).toBe(
        true,
      );
      const link = html.match(/<a [^>]*>(?=<[^>]*>a\.md|a\.md)/)?.[0];
      expect(link).toContain(`href="${docUrl(ownerOf(kind).url, file)}"`);
      expect(link).not.toContain("target=");
    });

    it("version: shows the goal when it has no success criteria", async () => {
      const goal = t("web.text.goal");
      expect((await page("version", ROUND_2)).text).toMatch(
        new RegExp(`\\|${goal}\\|${t("web.text.noGoal")}\\|$`),
      );
      fill("version", { goal: "能登录" });
      expect((await page("version", ROUND_2)).text).toMatch(new RegExp(`\\|${goal}\\|能登录\\|$`));
    });
  });

  it("says a file that does not exist is not found", async () => {
    await expect(load("card", "没有.md")).rejects.toMatchObject({
      data: { kind: "notFound", id: "没有.md" },
      init: { status: 404 },
    });
  });

  it("keeps the tree of the owner for the sidebar", async () => {
    expect(await load("card", ROUND_1)).toHaveProperty("tree");
  });
});
