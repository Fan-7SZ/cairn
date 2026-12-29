import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type ActionFunctionArgs,
  createMemoryRouter,
  type LoaderFunctionArgs,
  RouterProvider,
  type ShouldRevalidateFunctionArgs,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mergeVersion } from "../src/services/versions.ts";
import { rememberProject } from "../src/services/web.ts";
import { nextCheckRound } from "../src/store/check-records.ts";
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
import { toFileBreaks, toTextareaBreaks } from "../src/web/app/line-breaks.ts";
import * as editRoute from "../src/web/app/routes/edit-check.tsx";
import * as newRoute from "../src/web/app/routes/new-check.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 添加、编辑核对记录的页面: 打开时写什么, 保存后文件变成什么, 不能写时怎么说

const KINDS = ["card", "task", "version"] as const;
const ROUND_1 = "2026-12-22-round-1.md";
const ROUND_2 = "2026-12-23-round-2.md";
const TEXT = "  行首有空格\n\n* 第二条 *\n\n";

/** 每种不能写的样子: 库里改成什么, 网页上写的原因 */
const LOCKS = [
  { kind: "card", lock: "done", sql: "UPDATE cards SET state = 'done'" },
  { kind: "card", lock: "dropped", sql: "UPDATE cards SET state = 'dropped'" },
  { kind: "card", lock: "locked", sql: "UPDATE cards SET state = 'done', locked = 1" },
  { kind: "task", lock: "done", sql: "UPDATE tasks SET state = 'done'" },
  { kind: "task", lock: "dropped", sql: "UPDATE tasks SET state = 'dropped'" },
  { kind: "task", lock: "locked", sql: "UPDATE tasks SET state = 'done', locked = 1" },
  {
    kind: "version",
    lock: "released",
    sql: "UPDATE versions SET number = '0.1.0', verified_at = '2026-12-24', released_at = '2026-12-25'",
  },
] as const;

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
});

afterEach(() => {
  process.env.HOME = realHome;
  db.close();
  fake.cleanup();
});

/** 列出一种对象的编号、页面地址和它的文件 */
function ownerOf(kind: HistoryKind) {
  switch (kind) {
    case "card":
      return { id: "C1", url: `/${FAKE_ID}/cards/C1`, ...cardPaths(fake.root, "C1") };
    case "task":
      return { id: "T1", url: `/${FAKE_ID}/tasks/T1`, ...taskPaths(fake.root, "C1", "T1") };
    case "version":
      return { id: "V1", url: `/${FAKE_ID}/versions/V1`, ...versionPaths(fake.root, "V1") };
  }
}

/** 在 checks/ 里写一份文件 */
function put(kind: HistoryKind, file: string, text: string) {
  const { checks } = ownerOf(kind);
  mkdirSync(checks, { recursive: true });
  writeFileSync(join(checks, file), text);
}

const read = (kind: HistoryKind, file: string) =>
  readFileSync(join(ownerOf(kind).checks, file), "utf8");
const filesOf = (kind: HistoryKind) => readdirSync(ownerOf(kind).checks).sort();

/** 拼出 loader、action 的参数, body 是提交的内容 */
function argsOf(kind: HistoryKind, url: string, file?: string, body?: object) {
  return {
    params: { project: FAKE_ID, [kind]: ownerOf(kind).id, file },
    request: new Request(
      `http://127.0.0.1${url}`,
      body && { method: "POST", body: JSON.stringify(body) },
    ),
  } as unknown as LoaderFunctionArgs & ActionFunctionArgs;
}

const newUrl = (kind: HistoryKind) => `${ownerOf(kind).url}/checks/new`;
const editUrl = (kind: HistoryKind, file: string) =>
  `${checkUrl(ownerOf(kind).url, { file })}/edit`;

const add = (kind: HistoryKind, text: string) =>
  newRoute.action(argsOf(kind, newUrl(kind), undefined, { text }));
const edit = (kind: HistoryKind, file: string, seen: string, text: string, from?: string) =>
  editRoute.action(
    argsOf(kind, `${editUrl(kind, file)}${from ? `?from=${from}` : ""}`, file, { seen, text }),
  );

describe("adding a round", () => {
  it.each(KINDS)("%s: writes the text as it is, as the next round", async (kind) => {
    put(kind, ROUND_1, "第一次核对");
    const { path, round } = nextCheckRound(ownerOf(kind).checks);
    expect(await add(kind, TEXT)).toEqual({
      kind: "done",
      value: { id: ownerOf(kind).id, path, round: 2 },
    });
    expect(round).toBe(2);
    expect(readFileSync(path, "utf8")).toBe(TEXT);
    expect(read(kind, ROUND_1)).toBe("第一次核对");
  });

  it.each(LOCKS)("$kind: writes nothing once $lock", async ({ kind, lock, sql }) => {
    put(kind, ROUND_1, "第一次核对");
    db.prepare(sql).run();
    expect(await add(kind, TEXT)).toEqual({ kind: "refused", reason: t(`web.lock.${lock}`) });
    expect(filesOf(kind)).toEqual([ROUND_1]);
  });

  it("says the owner is not found once it is removed", async () => {
    db.prepare("DELETE FROM tasks").run();
    expect(await add("task", TEXT)).toEqual({ kind: "gone", id: "T1" });
  });
});

describe("editing the last round", () => {
  beforeEach(() => {
    for (const kind of KINDS) {
      put(kind, ROUND_1, "第一次核对");
      put(kind, ROUND_2, "第二次核对");
    }
  });

  it.each(KINDS)("%s: writes the text as it is, in the same file", async (kind) => {
    expect(await edit(kind, ROUND_2, "第二次核对", TEXT)).toEqual({
      kind: "done",
      value: { id: ownerOf(kind).id, path: join(ownerOf(kind).checks, ROUND_2), round: 2 },
    });
    expect(read(kind, ROUND_2)).toBe(TEXT);
    expect(filesOf(kind)).toEqual([ROUND_1, ROUND_2]);
  });

  it.each(KINDS)("%s: asks again when it was changed elsewhere", async (kind) => {
    put(kind, ROUND_2, "别处改的");
    const changed = { kind: "changed", now: "别处改的" };
    expect(await edit(kind, ROUND_2, "第二次核对", TEXT)).toEqual(changed);
    expect(read(kind, ROUND_2)).toBe("别处改的");
    expect(await edit(kind, ROUND_2, changed.now, TEXT)).toMatchObject({ kind: "done" });
    expect(read(kind, ROUND_2)).toBe(TEXT);
  });

  it.each(KINDS)("%s: writes nothing when it is not the last round", async (kind) => {
    const reason = t("web.checkRecord.notLast", { round: 1 });
    expect(await edit(kind, ROUND_1, "第一次核对", TEXT)).toEqual({ kind: "refused", reason });
    expect(read(kind, ROUND_1)).toBe("第一次核对");
  });

  it("writes nothing to a file that is not a round", async () => {
    put("card", "随手记.md", "记一下");
    const reason = t("web.checkRecord.fileNotLast", { file: "随手记.md" });
    expect(await edit("card", "随手记.md", "记一下", TEXT)).toEqual({ kind: "refused", reason });
    expect(read("card", "随手记.md")).toBe("记一下");
  });

  it("writes nothing to a round merged in, nor to its namesake", async () => {
    createVersion(db, fake.root, { type: "y", gates: [] });
    const { checks } = versionPaths(fake.root, "V2");
    mkdirSync(checks);
    writeFileSync(join(checks, ROUND_2), "V2 的核对");
    mergeVersion({ db, root: fake.root, home: fake.base }, "V2", "V1");
    const reason = t("web.checkRecord.notLast", { round: 2 });
    expect(await edit("version", ROUND_2, "V2 的核对", TEXT, "V2")).toEqual({
      kind: "refused",
      reason,
    });
    expect(read("version", ROUND_2)).toBe("第二次核对");
  });

  it.each(LOCKS)("$kind: writes nothing once $lock", async ({ kind, lock, sql }) => {
    db.prepare(sql).run();
    expect(await edit(kind, ROUND_2, "第二次核对", TEXT)).toEqual({
      kind: "refused",
      reason: t(`web.lock.${lock}`),
    });
    expect(read(kind, ROUND_2)).toBe("第二次核对");
  });

  it.each(KINDS)("%s: names the file once it is gone", async (kind) => {
    rmSync(join(ownerOf(kind).checks, ROUND_2));
    expect(await edit(kind, ROUND_2, "第二次核对", TEXT)).toEqual({ kind: "gone", id: ROUND_2 });
    expect(filesOf(kind)).toEqual([ROUND_1]);
  });

  it("can still be edited when the version is verified", async () => {
    db.prepare("UPDATE versions SET verified_at = '2026-12-24T00:00:00Z'").run();
    expect(await edit("version", ROUND_2, "第二次核对", TEXT)).toMatchObject({ kind: "done" });
  });
});

describe("the pages", () => {
  /** 画出整页 */
  const render = async (kind: HistoryKind, url: string, file?: string) => {
    const { loader, default: Component } = file === undefined ? newRoute : editRoute;
    const loaderData = { page: await loader(argsOf(kind, url, file)) };
    const router = createMemoryRouter([{ id: "page", path: "/:project/*", loader, Component }], {
      initialEntries: [url],
      hydrationData: { loaderData },
    });
    return renderToStaticMarkup(createElement(RouterProvider, { router }));
  };
  const textOf = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|[\n|]*/g, "|");
  const tagOf = (html: string, name: string) => html.match(new RegExp(`<${name} [^>]*>`))?.[0];
  /** 找出写着 text 的链接的标签 */
  const linkOf = (html: string, text: string) =>
    html.match(/<a .*?<\/a>/g)?.find((link) => textOf(link) === `|${text}|`);
  const saveButton = (html: string) => html.match(/<button [^>]*type="submit"[^>]*>/)?.[0];

  const cancel = t("web.dialog.cancel");
  const round = (number: number) => t("web.list.round", { round: number });

  it.each(KINDS)("add, %s: starts empty, titled as the next round", async (kind) => {
    const { id, url, checks } = ownerOf(kind);
    put(kind, ROUND_1, "第一次核对");
    const { date } = nextCheckRound(checks);
    const html = await render(kind, newUrl(kind));
    const names = `${id} ${t("web.page.newCheck")}|${id}|${t("web.page.check")}|${round(2)}`;
    const buttons = `${cancel}|${t("web.dialog.save")}`;
    expect(textOf(html).startsWith(`|${names}|${buttons}|${round(2)}|${date}|`)).toBe(true);
    expect(tagOf(html, "textarea")).toContain(`placeholder="${t("web.checkRecord.textHint")}"`);
    expect(html).toMatch(/<textarea [^>]*><\/textarea>/);
    expect(saveButton(html)).toContain(" disabled=");
    expect(linkOf(html, cancel)).toContain(`href="${url}"`);
  });

  it.each(KINDS)("edit, %s: starts with the text of the file", async (kind) => {
    const { id, url } = ownerOf(kind);
    put(kind, ROUND_1, "**没通过**\n第二行");
    const html = await render(kind, editUrl(kind, ROUND_1), ROUND_1);
    const names = `${id} ${t("web.page.editCheck")}|${id}|${t("web.page.check")}|${round(1)}`;
    expect(textOf(html).startsWith(`|${names}|`)).toBe(true);
    expect(textOf(html)).toContain(`|${round(1)}|2026-12-22|**没通过**\n第二行|`);
    expect(saveButton(html)).not.toContain(" disabled=");
    expect(linkOf(html, cancel)).toContain(`href="${checkUrl(url, { file: ROUND_1 })}"`);
  });

  it("edit: cannot be saved when there are only spaces and line breaks", async () => {
    put("card", ROUND_1, " \n\n　\t");
    const html = await render("card", editUrl("card", ROUND_1), ROUND_1);
    expect(saveButton(html)).toContain(" disabled=");
  });

  it("edit: opens an earlier round and an ended card as usual", async () => {
    put("card", ROUND_1, "第一次核对");
    put("card", ROUND_2, "第二次核对");
    db.prepare("UPDATE cards SET state = 'done'").run();
    expect(await render("card", editUrl("card", ROUND_1), ROUND_1)).toContain(">第一次核对<");
  });

  it("opens the files on the right in a new tab, and does not link a path without a file", async () => {
    const { json, url } = ownerOf("card");
    const card = JSON.parse(readFileSync(json, "utf8"));
    const file = join(fake.base, "a.md");
    writeFileSync(file, "");
    const acceptance = [`看 ${file}`, "打开 /posts/1 返回 404"];
    writeFileSync(json, JSON.stringify({ ...card, acceptance }));
    put("card", ROUND_1, "第一次核对");
    const pages = [
      await render("card", newUrl("card")),
      await render("card", editUrl("card", ROUND_1), ROUND_1),
    ];
    for (const html of pages) {
      expect(linkOf(html, "a.md")).toContain(`href="${docUrl(url, file)}"`);
      expect(linkOf(html, "a.md")).toContain('target="_blank"');
      expect(textOf(html)).toContain("|打开 /posts/1 返回 404|");
    }
  });

  it("keeps the tree of the owner for the sidebar", async () => {
    put("card", ROUND_1, "第一次核对");
    expect(await newRoute.loader(argsOf("card", newUrl("card")))).toHaveProperty("tree");
    const args = argsOf("card", editUrl("card", ROUND_1), ROUND_1);
    expect(await editRoute.loader(args)).toHaveProperty("tree");
  });

  it.each([
    { page: "add", route: newRoute },
    { page: "edit", route: editRoute },
  ])("$page: is not reloaded after a submission", ({ route }) => {
    const reloads = (args: Partial<ShouldRevalidateFunctionArgs>) =>
      route.shouldRevalidate({
        defaultShouldRevalidate: true,
        ...args,
      } as ShouldRevalidateFunctionArgs);
    expect(reloads({ formMethod: "POST" })).toBe(false);
    expect(reloads({})).toBe(true);
  });
});

describe("line breaks", () => {
  it("shows a file the way the browser does", () => {
    expect(toTextareaBreaks("a\r\nb\rc\n")).toBe("a\nb\nc\n");
  });

  it("writes back \\r\\n only when the file had nothing else", () => {
    expect(toFileBreaks("a\nb!\n", "a\r\nb\r\n")).toBe("a\r\nb!\r\n");
    expect(toFileBreaks("a\nb!\n", "a\nb\n")).toBe("a\nb!\n");
    expect(toFileBreaks("a\nb!\n", "a\r\nb\n")).toBe("a\nb!\n");
    expect(toFileBreaks("a\nb", "a")).toBe("a\nb");
  });
});
