import { chmodSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import Database from "better-sqlite3";
import { type ActionFunctionArgs, data, type LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { explainDbError } from "../src/services/context.ts";
import { seenOf } from "../src/services/unchanged.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { CardRequest } from "../src/web/app/card-request.ts";
import type { FilledCard } from "../src/web/app/components/card-dialogs.tsx";
import type { FilledVersion } from "../src/web/app/components/version-dialogs.tsx";
import type { EditRequest } from "../src/web/app/edit-request.ts";
import type { FocusRequest } from "../src/web/app/focus.ts";
import type { InboxRequest } from "../src/web/app/inbox.ts";
import { action as cardAction, loader as cardLoader } from "../src/web/app/routes/card.tsx";
import { action as editAction } from "../src/web/app/routes/edit.tsx";
import { action as focusAction } from "../src/web/app/routes/focus.tsx";
import { action as inboxAction } from "../src/web/app/routes/inbox.tsx";
import { action as newCardAction } from "../src/web/app/routes/new-card.tsx";
import { action as newVersionAction } from "../src/web/app/routes/new-version.tsx";
import { action as taskAction } from "../src/web/app/routes/task.tsx";
import { action as versionAction } from "../src/web/app/routes/version.tsx";
import type { TaskRequest } from "../src/web/app/task-request.ts";
import type { VersionRequest } from "../src/web/app/version-request.ts";
import { cairn } from "./utils/cli.ts";
import { FAKE_ID } from "./utils/fake-init.ts";
import { failed } from "./utils/result.ts";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 没有写权限时, 命令行和网页报路径; 别的原因照旧报 SQLite 的原文

let project: WebProject;
let dir: string;
let file: string;

beforeEach(() => {
  project = fakeWebProject();
  ({ dir, db: file } = cairnPaths(project.root));
});

afterEach(() => {
  // 目录只读时删不掉
  chmodSync(dir, 0o755);
  project.cleanup();
});

/** 关掉造数据用的连接, 再去掉库文件的写权限 */
const lockFile = () => {
  project.db.close();
  chmodSync(file, 0o444);
};

/** 目录和库文件的写权限都去掉 */
const lockAll = () => {
  lockFile();
  chmodSync(dir, 0o555);
};

const noPermission = (path: string) => t("common.store.noWritePermission", { path });

describe("on the command line", () => {
  const read = () => cairn(project.root, "card", "show", "C1");
  const write = () => cairn(project.root, "box", "add", "x", "-t", "bug");

  beforeEach(() => {
    project.card("pool");
  });

  it.each([
    ["read", read],
    ["write", write],
  ])("names .cairn/ when neither it nor cairn.db is writable: %s", async (_name, run) => {
    lockAll();
    expect(await run()).toEqual(failed(noPermission(dir)));
  });

  it("reads as usual when only cairn.db is read-only", async () => {
    const before = await read();
    expect(before.status).toBe(0);
    lockFile();
    expect(await read()).toEqual(before);
  });

  it("names cairn.db when only the file is read-only and the command writes", async () => {
    lockFile();
    expect(await write()).toEqual(failed(noPermission(file)));
  });

  it("keeps the original message when cairn.db is not a database", async () => {
    project.db.close();
    writeFileSync(file, "not a database\n".repeat(100));
    expect(await read()).toEqual(failed("file is not a database"));
  });

  it("keeps the original message when cairn.db cannot be opened for another reason", async () => {
    project.db.close();
    rmSync(file);
    mkdirSync(file);
    expect(await read()).toEqual(failed("unable to open database file"));
  });

  it("does not touch errors of commands that never open the project", async () => {
    expect(await cairn(project.base, "pool", "ls")).toEqual(
      failed(t("common.store.notProject", { from: project.base })),
    );
  });
});

describe("explainDbError", () => {
  // 在沙箱里跑时报的是这个代码, chmod 造不出来
  const cannotOpen = () =>
    new Database.SqliteError("unable to open database file", "SQLITE_CANTOPEN");

  it("names .cairn/ when the database cannot be opened", () => {
    lockAll();
    expect(explainDbError(cannotOpen(), project.root)).toEqual(new Error(noPermission(dir)));
  });

  it("returns the same error when both are writable", () => {
    const error = cannotOpen();
    expect(explainDbError(error, project.root)).toBe(error);
  });

  it("returns the same error when it is not about opening or writing", () => {
    lockAll();
    const error = new Database.SqliteError("database is locked", "SQLITE_BUSY");
    expect(explainDbError(error, project.root)).toBe(error);
  });
});

describe("on the web pages", () => {
  const load = (card: string) =>
    cardLoader({
      params: { project: FAKE_ID, card },
      request: new Request(`http://127.0.0.1${webUrl(`/cards/${card}`)}`),
    } as unknown as LoaderFunctionArgs);

  it("turns the page into the error page with the reason", async () => {
    const card = project.card("pool");
    lockAll();
    const caught = await load(card).catch((error: unknown) => error);
    expect(caught).toEqual(
      data({ kind: "unexpected", message: noPermission(dir) }, { status: 500 }),
    );
  });

  it("opens the page as usual when only cairn.db is read-only", async () => {
    const card = project.card("pool");
    lockFile();
    expect(await load(card)).toMatchObject({ id: card, state: "pool" });
  });
});

describe("when submitting on the web", () => {
  type Action = (args: ActionFunctionArgs) => Promise<unknown>;

  const submit = (action: Action, params: Record<string, string>, body: unknown) =>
    action({
      request: new Request(`http://127.0.0.1${webUrl()}`, {
        method: "POST",
        body: JSON.stringify(body),
      }),
      params: { project: FAKE_ID, ...params },
    } as unknown as ActionFunctionArgs);

  const refused = (path: string) => ({ kind: "refused", reason: noPermission(path) });

  it("card: names cairn.db", async () => {
    const card = project.card("pool");
    const body: CardRequest = { what: "refine", seen: seenOf(project.ctx, "card", card) };
    lockFile();
    expect(await submit(cardAction, { card }, body)).toEqual(refused(file));
  });

  it("task: names cairn.db", async () => {
    const card = project.card("developing", { version: project.version() });
    const task = project.task(card, "todo");
    const body: TaskRequest = { what: "start", seen: seenOf(project.ctx, "task", task) };
    lockFile();
    expect(await submit(taskAction, { task }, body)).toEqual(refused(file));
  });

  it("version: names cairn.db", async () => {
    const version = project.version();
    project.card("done", { version });
    const body: VersionRequest = {
      what: "verify",
      seen: seenOf(project.ctx, "version", version),
    };
    lockFile();
    expect(await submit(versionAction, { version }, body)).toEqual(refused(file));
  });

  it("inbox: names cairn.db", async () => {
    const id = project.card("inbox");
    const body: InboxRequest = {
      what: "accept",
      id,
      type: "story",
      seen: seenOf(project.ctx, "card", id),
    };
    lockFile();
    expect(await submit(inboxAction, {}, body)).toEqual(refused(file));
  });

  it("edit: names cairn.db", async () => {
    const body: EditRequest = { what: "newEpic", filled: { name: "登录", description: "" } };
    lockFile();
    expect(await submit(editAction, {}, body)).toEqual(refused(file));
  });

  const newCard: FilledCard = {
    title: "登录页改版",
    type: "bug",
    epic: { kind: "none" },
    description: "",
    state: "inbox",
  };
  const newVersion: FilledVersion = { type: "y", goal: "" };

  it.each([
    ["new card", newCardAction, newCard],
    ["new version", newVersionAction, newVersion],
  ])("%s: names cairn.db", async (_name, action, body) => {
    lockFile();
    expect(await submit(action, {}, body)).toEqual(refused(file));
  });

  // 这几处在提交里开库, 开不了库也是没做成, 不到错误页
  const focus: FocusRequest = { version: "V1", focused: false };
  it.each([
    ["new card", newCardAction, newCard],
    ["new version", newVersionAction, newVersion],
    ["focus", focusAction, focus],
  ])("%s: names .cairn/ when the project cannot be opened", async (_name, action, body) => {
    lockAll();
    expect(await submit(action, {}, body)).toEqual(refused(dir));
  });
});
