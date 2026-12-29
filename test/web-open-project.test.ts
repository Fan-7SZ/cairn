import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type ActionFunction,
  type ActionFunctionArgs,
  createMemoryRouter,
  type LoaderFunctionArgs,
  RouterProvider,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { identifyFolder, shortPath } from "../src/services/folders.ts";
import {
  forgetProject,
  listRecentProjects,
  openFolder,
  rememberProject,
} from "../src/services/web.ts";
import { createCairnDir } from "../src/store/create.ts";
import { cairnDataPaths, cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { ErrorPage } from "../src/web/app/components/error-page.tsx";
import { type ListedProject, OpenProject } from "../src/web/app/components/open-project.tsx";
import { withProjectRoot } from "../src/web/app/load.server.ts";
import { openedDay } from "../src/web/app/opened-day.ts";
import type { PageError } from "../src/web/app/page-error.ts";
import { action as openAction } from "../src/web/app/routes/open-folder.tsx";
import {
  loader as listLoader,
  action as removeAction,
} from "../src/web/app/routes/open-project.tsx";
import { loader as layoutLoader } from "../src/web/app/routes/project-layout.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 打开和切换项目: 最近打开的列表, 一个路径是什么, 打开它, 项目不在了

let fake: FakeProject;
let home: string;

beforeEach(() => {
  fake = fakeInit();
  home = join(fake.base, "home");
  vi.stubEnv("HOME", home);
  vi.useFakeTimers({ toFake: ["Date"] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  fake.cleanup();
});

/** 新建一个文件夹 */
const folder = (...names: string[]) => {
  const path = join(fake.base, ...names);
  mkdirSync(path, { recursive: true });
  return path;
};

/** 在 base 下新建一个项目 */
const project = (name: string, id: string) => {
  const root = folder(name);
  createCairnDir(root, { id, title: name, description: "x" });
  return root;
};

const openAt = (time: string, root: string) => {
  vi.setSystemTime(time);
  return rememberProject(home, root);
};

const saved = () => JSON.parse(readFileSync(globalDataPaths(home).web, "utf8"));
const savedIds = () => saved().recent.map(({ id }: { id: string }) => id);

const rename = (root: string, title: string) => {
  const file = cairnPaths(root).project;
  writeFileSync(file, JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), title }));
};

/** 建一个有一个提交的仓库 */
const repo = () => {
  const path = folder("repo");
  const git = (...args: string[]) =>
    execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
      cwd: path,
      stdio: "pipe",
    });
  git("init", "-q");
  git("commit", "-q", "--allow-empty", "-m", "init");
  const worktree = join(fake.base, "repo-fix");
  git("worktree", "add", "-q", worktree);
  return { path, worktree };
};

describe("recently opened projects", () => {
  it("lists the latest first, with the current title and without writing anything", () => {
    const shop = project("shop", "aaaaaaaa");
    const blog = project("blog", "bbbbbbbb");
    openAt("2026-12-24T01:00:00.000Z", shop);
    openAt("2026-12-24T02:00:00.000Z", blog);
    const before = saved();
    rename(shop, "商店");
    expect(listRecentProjects(home)).toEqual([
      { id: "bbbbbbbb", title: "blog", path: blog, openedAt: "2026-12-24T02:00:00.000Z" },
      { id: "aaaaaaaa", title: "商店", path: shop, openedAt: "2026-12-24T01:00:00.000Z" },
    ]);
    expect(saved()).toEqual(before);
  });

  it("uses the saved title when project.json cannot be read", () => {
    const shop = project("shop", "aaaaaaaa");
    const { openedAt } = openAt("2026-12-24T01:00:00.000Z", shop);
    writeFileSync(cairnPaths(shop).project, "{");
    expect(listRecentProjects(home)).toEqual([
      { id: "aaaaaaaa", title: "shop", path: shop, openedAt },
    ]);
  });

  it("tells a folder that is gone from one without .cairn", () => {
    const shop = project("shop", "aaaaaaaa");
    const blog = project("blog", "bbbbbbbb");
    openAt("2026-12-24T01:00:00.000Z", shop);
    openAt("2026-12-24T02:00:00.000Z", blog);
    renameSync(shop, join(fake.base, "moved"));
    rmSync(cairnPaths(blog).dir, { recursive: true });
    expect(listRecentProjects(home).map(({ title, missing }) => [title, missing])).toEqual([
      ["blog", "project"],
      ["shop", "folder"],
    ]);
  });

  it("lists nothing when no project has been opened", () => {
    expect(listRecentProjects(home)).toEqual([]);
  });

  it("keeps one entry per folder when .cairn has been created again", () => {
    const shop = project("shop", "aaaaaaaa");
    openAt("2026-12-24T01:00:00.000Z", shop);
    openAt("2026-12-24T02:00:00.000Z", project("blog", "bbbbbbbb"));
    rmSync(cairnPaths(shop).dir, { recursive: true });
    createCairnDir(shop, { id: "cccccccc", title: "shop", description: "x" });
    openAt("2026-12-24T03:00:00.000Z", shop);
    expect(savedIds()).toEqual(["cccccccc", "bbbbbbbb"]);
  });

  it("removes one from the list only", () => {
    const shop = project("shop", "aaaaaaaa");
    openAt("2026-12-24T01:00:00.000Z", shop);
    const { id, ...blog } = openAt("2026-12-24T02:00:00.000Z", project("blog", "bbbbbbbb"));
    writeFileSync(globalDataPaths(home).web, JSON.stringify({ ...saved(), appearance: "dark" }));
    const { dir, configure } = cairnDataPaths(home, "aaaaaaaa");
    mkdirSync(dir, { recursive: true });
    writeFileSync(configure, "{}");

    forgetProject(home, "aaaaaaaa");
    expect(saved()).toEqual({ recent: [{ id, ...blog }], appearance: "dark" });
    expect([existsSync(cairnPaths(shop).project), existsSync(configure)]).toEqual([true, true]);
  });
});

describe("what a path is", () => {
  it("is a project at its root and in a folder inside it", () => {
    const inside = folder("proj", "src", "web");
    expect(identifyFolder(home, fake.root)).toEqual({ kind: "project", root: fake.root });
    expect(identifyFolder(home, inside)).toEqual({ kind: "project", root: fake.root });
  });

  it("is a plain folder, or missing when it is a file or does not exist", () => {
    const plain = folder("plain");
    writeFileSync(join(plain, "a.md"), "");
    expect(identifyFolder(home, plain)).toEqual({ kind: "folder", path: plain });
    expect(identifyFolder(home, join(plain, "a.md"))).toEqual({ kind: "missing" });
    expect(identifyFolder(home, join(plain, "none"))).toEqual({ kind: "missing" });
    // 文件里没有 .cairn/ 也不往上找
    writeFileSync(join(fake.root, "b.md"), "");
    expect(identifyFolder(home, join(fake.root, "b.md"))).toEqual({ kind: "missing" });
  });

  it("makes a relative path absolute", () => {
    expect(identifyFolder(home, "src")).toEqual(identifyFolder(home, join(process.cwd(), "src")));
    vi.spyOn(process, "cwd").mockReturnValue(folder("plain"));
    expect(identifyFolder(home, ".")).toEqual({ kind: "folder", path: join(fake.base, "plain") });
    vi.restoreAllMocks();
  });

  it("may start with ~, the way the list writes it", () => {
    const shop = folder("home", "code", "shop");
    createCairnDir(shop, { id: "aaaaaaaa", title: "shop", description: "x" });
    expect(identifyFolder(home, shortPath(home, shop))).toEqual({ kind: "project", root: shop });
    expect(identifyFolder(home, "~/code/")).toEqual({
      kind: "folder",
      path: join(home, "code"),
    });
    expect(identifyFolder(home, "~")).toEqual({ kind: "folder", path: home });
    // 别人的用户目录、名字里带 ~ 的都不换
    folder("home", "x");
    expect(identifyFolder(home, "~x")).toEqual({ kind: "missing" });
  });

  it("keeps the spaces at the end of a name", () => {
    const spaced = folder("plain ");
    expect(identifyFolder(home, spaced)).toEqual({ kind: "folder", path: spaced });
  });

  it("is the project of the main worktree in a linked one", () => {
    const { path, worktree } = repo();
    createCairnDir(path, { id: "aaaaaaaa", title: "repo", description: "x" });
    mkdirSync(join(worktree, "apps"));
    expect(identifyFolder(home, worktree)).toEqual({ kind: "project", root: path });
    expect(identifyFolder(home, join(worktree, "apps"))).toEqual({ kind: "project", root: path });
  });

  it("names the same place in the main worktree when that is not a project", () => {
    const { path, worktree } = repo();
    const inside = join(worktree, "apps");
    mkdirSync(inside);
    expect(identifyFolder(home, worktree)).toEqual({
      kind: "worktree",
      path: worktree,
      main: path,
    });
    expect(identifyFolder(home, inside)).toEqual({
      kind: "worktree",
      path: inside,
      main: join(path, "apps"),
    });
  });

  it("is written with ~ only inside the home folder", () => {
    expect(shortPath("/Users/me", "/Users/me/code/shop")).toBe("~/code/shop");
    expect(shortPath("/Users/me", "/Users/me")).toBe("~");
    expect(shortPath("/Users/me", "/Users/mei/shop")).toBe("/Users/mei/shop");
  });
});

/** 提交 body 给一个 action */
const post = (action: ActionFunction, body: unknown) =>
  action({
    request: new Request("http://127.0.0.1/", { method: "POST", body: JSON.stringify(body) }),
    params: {},
  } as unknown as ActionFunctionArgs);

describe("opening a folder", () => {
  it("puts its project first in the list and returns the id", () => {
    openAt("2026-12-24T01:00:00.000Z", fake.root);
    openAt("2026-12-24T02:00:00.000Z", project("blog", "bbbbbbbb"));
    vi.setSystemTime("2026-12-24T03:00:00.000Z");
    const opened = openFolder(home, folder("proj", "src"));
    expect(opened).toEqual({ kind: "project", id: FAKE_ID, title: "test" });
    expect(saved().recent[0]).toEqual({
      id: FAKE_ID,
      title: "test",
      path: fake.root,
      openedAt: "2026-12-24T03:00:00.000Z",
    });
    expect(savedIds()).toEqual([FAKE_ID, "bbbbbbbb"]);
  });

  it("remembers nothing when it is not a project", () => {
    const plain = folder("plain");
    expect(openFolder(home, plain)).toEqual({ kind: "folder", path: plain });
    expect(existsSync(globalDataPaths(home).web)).toBe(false);
  });

  it("answers the page with the id, what else it is, or why not", async () => {
    const plain = folder("plain");
    expect(await post(openAction, { path: fake.root })).toEqual({
      kind: "done",
      value: { kind: "project", id: FAKE_ID, title: "test" },
    });
    expect(await post(openAction, { path: plain })).toEqual({
      kind: "done",
      value: { kind: "folder", folder: { path: plain, shownPath: plain, name: "plain" } },
    });
    expect(await post(openAction, { path: join(plain, "none") })).toEqual({
      kind: "refused",
      reason: t("web.openProject.folderNotFound"),
    });
  });
});

describe("a project that is gone", () => {
  /** 打开网址里的项目, 返回抛出的错误 */
  const errorOf = async (id: string) => {
    const args = { params: { project: id } } as unknown as LoaderFunctionArgs;
    try {
      return await withProjectRoot(args, (root) => root);
    } catch (thrown) {
      const { data, init } = thrown as { data: PageError; init: ResponseInit };
      return [init.status, data];
    }
  };

  it("names the folder when it has moved or lost .cairn, and opens again when it is back", async () => {
    openAt("2026-12-24T01:00:00.000Z", fake.root);
    expect(await errorOf(FAKE_ID)).toBe(fake.root);
    const gone = [404, { kind: "projectNotFound", path: fake.root }];
    const away = join(fake.base, "away");
    for (const path of [fake.root, cairnPaths(fake.root).dir]) {
      renameSync(path, away);
      expect(await errorOf(FAKE_ID)).toEqual(gone);
      renameSync(away, path);
    }
    expect(await errorOf(FAKE_ID)).toBe(fake.root);
  });

  it("has no path when the id is unknown", async () => {
    expect(await errorOf("00000000")).toEqual([404, { kind: "projectNotFound" }]);
  });

  it("writes the path under the title only when there is one", () => {
    const draw = (error: PageError) => {
      const element = createElement(ErrorPage, { error });
      const router = createMemoryRouter([{ path: "*", element }]);
      return renderToStaticMarkup(createElement(RouterProvider, { router }));
    };
    const title = t("web.error.projectNotFound");
    const known = draw({ kind: "projectNotFound", path: "/code/shop" });
    expect(known).toMatch(new RegExp(`>${title}</h1><code[^>]*>/code/shop</code>`));
    const unknown = draw({ kind: "projectNotFound" });
    expect(unknown).toContain(`>${title}</h1>`);
    expect(unknown).not.toContain("<code");
  });
});

describe("the pages", () => {
  it("switches to every other project that is still there, the latest first", async () => {
    openAt("2026-12-24T01:00:00.000Z", project("shop", "aaaaaaaa"));
    openAt("2026-12-24T02:00:00.000Z", project("blog", "bbbbbbbb"));
    const gone = project("gone", "cccccccc");
    openAt("2026-12-24T03:00:00.000Z", gone);
    rmSync(gone, { recursive: true });
    openAt("2026-12-24T04:00:00.000Z", fake.root);
    const before = saved();
    const { others } = await layoutLoader({
      params: { project: FAKE_ID },
    } as unknown as LoaderFunctionArgs);
    expect(others.map(({ title }) => title)).toEqual(["blog", "shop"]);
    expect(saved()).toEqual(before);
  });

  it("lists the projects to open with short paths, and removes one", async () => {
    const shop = folder("home", "code", "shop");
    createCairnDir(shop, { id: "aaaaaaaa", title: "shop", description: "x" });
    openAt("2026-12-24T01:00:00.000Z", shop);
    openAt("2026-12-24T02:00:00.000Z", fake.root);
    expect((await listLoader()).map(({ path, shownPath }) => [path, shownPath])).toEqual([
      [fake.root, fake.root],
      [shop, "~/code/shop"],
    ]);
    expect(await post(removeAction, { id: "aaaaaaaa" })).toEqual({ kind: "done" });
    expect(savedIds()).toEqual([FAKE_ID]);
  });

  /** 画「打开项目」页, 取每一行的文字和打开它的按钮能不能点 */
  const rows = (projects: ListedProject[]) => {
    const page = createElement(OpenProject, {
      projects,
      choosing: false,
      onChooseFolder: () => {},
      onOpen: () => {},
      onRemove: () => {},
    });
    return renderToStaticMarkup(page)
      .split("<li")
      .slice(1)
      .map((row) => ({
        text: `<${row}`.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"),
        disabled: /<button[^>]*disabled=""/.test(row),
      }));
  };

  it("writes the day, or what is missing on a row that cannot be opened", () => {
    vi.setSystemTime("2026-12-25T04:00:00.000Z");
    const shop = {
      id: "aaaaaaaa",
      title: "shop",
      path: "/Users/me/shop",
      shownPath: "~/shop",
      openedAt: new Date().toISOString(),
    };
    expect(
      rows([
        shop,
        { ...shop, id: "b", missing: "folder" },
        { ...shop, id: "c", missing: "project" },
      ]),
    ).toEqual([
      { text: `|shop|~/shop|${t("web.openProject.today")}|`, disabled: false },
      { text: `|shop|~/shop|${t("web.openProject.folderNotFound")}|`, disabled: true },
      { text: `|shop|~/shop|${t("web.error.projectNotFound")}|`, disabled: true },
    ]);
    expect(rows([])).toEqual([{ text: `|${t("web.openProject.none")}|`, disabled: false }]);
  });
});

describe("the day a project was opened", () => {
  afterEach(() => initI18n("en"));

  it.each(["en", "zh-CN"] as const)("is today, yesterday or a date in %s", (language) => {
    initI18n(language);
    // 本地时间, 今年第一天: 昨天跨了年
    const now = new Date(2027, 0, 1, 0, 30);
    const day = (...date: [number, number, number, number, number]) =>
      openedDay(new Date(...date).toISOString(), now);
    expect(day(2027, 0, 1, 0, 0)).toBe(t("web.openProject.today"));
    expect(day(2026, 11, 31, 23, 59)).toBe(t("web.openProject.yesterday"));
    expect(day(2026, 11, 31, 0, 0)).toBe(t("web.openProject.yesterday"));
    expect(day(2026, 11, 30, 23, 59)).toBe("2026-12-30");
  });
});
