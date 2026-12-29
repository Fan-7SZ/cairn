import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type { ActionFunction, ActionFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PLATFORM_CHOICES } from "../src/domain/platform.ts";
import { identifyNewFolder } from "../src/services/folders.ts";
import type { InitAnswers } from "../src/services/init.ts";
import { type CreatedProject, createProject, openNewFolder } from "../src/services/web.ts";
import { createCairnDir } from "../src/store/create.ts";
import { cairnDataPaths, cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { action as createAction } from "../src/web/app/routes/new-project.tsx";
import { action as openAction } from "../src/web/app/routes/open-new-folder.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 在网页上新建项目: 选的文件夹是什么, 建出来什么, 没建成时

let fake: FakeProject;
let home: string;

beforeEach(() => {
  fake = fakeInit();
  home = join(fake.base, "home");
  vi.stubEnv("HOME", home);
});

afterEach(() => {
  vi.unstubAllEnvs();
  fake.cleanup();
});

/** 新建一个文件夹 */
const folder = (...names: string[]) => {
  const path = join(fake.base, ...names);
  mkdirSync(path, { recursive: true });
  return path;
};

/** 建一个有一个提交的仓库和它的附属 worktree */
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

const ANSWERS: InitAnswers = {
  title: "Notes",
  description: "Keep notes",
  platform: "claude",
  language: "zh-CN",
};

const recent = () => JSON.parse(readFileSync(globalDataPaths(home).web, "utf8")).recent;
const readProjectFile = (root: string) =>
  JSON.parse(readFileSync(cairnPaths(root).project, "utf8"));

/** 新建, 这时应该建得成 */
const create = (path: string, answers = ANSWERS) =>
  createProject(home, path, answers) as CreatedProject;

/** 提交 body 给一个 action */
const post = (action: ActionFunction, body: unknown) =>
  action({
    request: new Request("http://127.0.0.1/", { method: "POST", body: JSON.stringify(body) }),
    params: {},
  } as unknown as ActionFunctionArgs);

describe("what a folder chosen for a new project is", () => {
  it("is a project only when it has .cairn itself", () => {
    expect(identifyNewFolder(home, fake.root)).toEqual({ kind: "project", root: fake.root });
    const inside = folder("proj", "src");
    expect(identifyNewFolder(home, inside)).toEqual({ kind: "folder", path: inside });
  });

  it("is a plain folder, or missing when it is a file or does not exist", () => {
    const plain = folder("home", "plain");
    writeFileSync(join(plain, "a.md"), "");
    expect(identifyNewFolder(home, plain)).toEqual({ kind: "folder", path: plain });
    expect(identifyNewFolder(home, "~/plain/")).toEqual({ kind: "folder", path: plain });
    expect(identifyNewFolder(home, "~")).toEqual({ kind: "folder", path: home });
    expect(identifyNewFolder(home, join(plain, "a.md"))).toEqual({ kind: "missing" });
    expect(identifyNewFolder(home, join(plain, "none"))).toEqual({ kind: "missing" });
  });

  it("is looked up at the same place in the main worktree in a linked one", () => {
    const { path, worktree } = repo();
    const inside = join(worktree, "apps");
    mkdirSync(inside);
    expect(identifyNewFolder(home, worktree)).toEqual({
      kind: "worktree",
      path: worktree,
      main: path,
    });
    createCairnDir(path, { id: "aaaaaaaa", title: "repo", description: "x" });
    expect(identifyNewFolder(home, worktree)).toEqual({ kind: "project", root: path });
    // 主工作区的根是项目, 对应的位置自己不是
    expect(identifyNewFolder(home, inside)).toEqual({
      kind: "worktree",
      path: inside,
      main: join(path, "apps"),
    });
  });

  it("opens a project, and remembers nothing otherwise", () => {
    const plain = folder("plain");
    expect(openNewFolder(home, plain)).toEqual({ kind: "folder", path: plain });
    expect(existsSync(globalDataPaths(home).web)).toBe(false);
    expect(openNewFolder(home, fake.root)).toEqual({ kind: "project", id: FAKE_ID, title: "test" });
    expect(recent()[0].id).toBe(FAKE_ID);
  });

  it("is answered with a short path and the folder name", async () => {
    const plain = folder("home", "code", "notes");
    expect(await post(openAction, { path: "~/code/notes" })).toEqual({
      kind: "done",
      value: {
        kind: "folder",
        folder: { path: plain, shownPath: "~/code/notes", name: "notes" },
      },
    });
    const { path, worktree } = repo();
    expect(await post(openAction, { path: worktree })).toEqual({
      kind: "done",
      value: {
        kind: "worktree",
        shownPath: worktree,
        main: { path, shownPath: path, name: "repo" },
      },
    });
    expect(await post(openAction, { path: join(plain, "none") })).toEqual({
      kind: "refused",
      reason: t("web.openProject.folderNotFound"),
    });
  });
});

describe("creating a project", () => {
  it("writes the answers and puts it first in the list", () => {
    openNewFolder(home, fake.root);
    const notes = folder("notes");
    const { id, title } = create(notes);
    expect(title).toBe("Notes");
    expect(readProjectFile(notes)).toEqual({
      id,
      title: "Notes",
      description: "Keep notes",
      materials: [],
    });
    expect(JSON.parse(readFileSync(cairnDataPaths(home, id).configure, "utf8")).language).toBe(
      "zh-CN",
    );
    expect(
      recent().map((project: { id: string; path: string }) => [project.id, project.path]),
    ).toEqual([
      [id, notes],
      [FAKE_ID, fake.root],
    ]);
  });

  it("records the platform, not using one included", () => {
    for (const platform of PLATFORM_CHOICES) {
      const { id } = create(folder(platform), { ...ANSWERS, platform });
      const saved = JSON.parse(readFileSync(cairnDataPaths(home, id).configure, "utf8"));
      expect(saved).toEqual({ language: "zh-CN", platform });
    }
  });

  it("trims the name and the description, and uses the folder name for an empty one", () => {
    const notes = folder("notes");
    const { id } = create(notes, { ...ANSWERS, title: "  ", description: " Keep notes\n" });
    expect(readProjectFile(notes)).toEqual({
      id,
      title: "notes",
      description: "Keep notes",
      materials: [],
    });
    const other = folder("other");
    expect(create(other, { ...ANSWERS, title: " My notes " }).title).toBe("My notes");
  });

  it("lists what was created, appended and skipped", () => {
    const notes = folder("notes");
    folder("notes", ".claude", "skills", "cairn-guide");
    writeFileSync(join(notes, "CLAUDE.md"), "# Notes\n");
    const skills = [
      "cairn-guide",
      "cairn-refine",
      "cairn-spike",
      "cairn-plan",
      "cairn-dispatch",
      "cairn-implement",
      "cairn-verify",
      "cairn-version-check",
    ];
    expect(create(notes).placed).toEqual([
      { placed: "create", path: ".cairn/" },
      ...skills.map((name) => ({
        placed: name === "cairn-guide" ? "skip" : "create",
        path: `.claude/skills/${name}/`,
      })),
      { placed: "append", path: "CLAUDE.md" },
    ]);
  });

  it("lists only .cairn when no platform is used", () => {
    const notes = folder("notes");
    expect(create(notes, { ...ANSWERS, platform: "none" }).placed).toEqual([
      { placed: "create", path: ".cairn/" },
    ]);
    expect(readdirSync(notes)).toEqual([".cairn"]);
  });

  it("works in a folder inside another project", () => {
    const inside = folder("proj", "src");
    const { id } = create(inside);
    expect(readProjectFile(inside).id).toBe(id);
    expect(readProjectFile(fake.root).id).toBe(FAKE_ID);
  });

  it("writes nothing when the guide is a folder, and works once that is moved away", async () => {
    const notes = folder("notes");
    const guide = folder("notes", "CLAUDE.md");
    const request = { path: notes, ...ANSWERS };
    expect(await post(createAction, request)).toEqual({
      kind: "refused",
      reason: t("init.guideIsDirectory", { path: guide }),
    });
    expect(readdirSync(notes)).toEqual(["CLAUDE.md"]);
    expect(existsSync(home)).toBe(false);

    renameSync(guide, join(fake.base, "away"));
    expect(await post(createAction, request)).toMatchObject({
      kind: "done",
      value: { kind: "created", title: "Notes" },
    });
    expect(recent()[0].path).toBe(notes);
  });

  it("looks at the folder again, and opens it when it has become a project", async () => {
    const request = { path: fake.root, ...ANSWERS };
    expect(await post(createAction, request)).toEqual({
      kind: "done",
      value: { kind: "project", id: FAKE_ID, title: "test" },
    });
    expect(readProjectFile(fake.root).title).toBe("test");
    expect(await post(createAction, { ...request, path: join(fake.base, "none") })).toEqual({
      kind: "refused",
      reason: t("web.openProject.folderNotFound"),
    });
    expect(existsSync(join(fake.base, "none"))).toBe(false);
  });
});
