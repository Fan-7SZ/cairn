import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeCardMaterials } from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { addEpic } from "../src/services/epics.ts";
import { changeMaterials } from "../src/services/project.ts";
import { cardTree, projectTree, taskTree } from "../src/services/tree.ts";
import { commitRelease, prepareRelease } from "../src/services/versions.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { cairnPaths, taskPaths } from "../src/store/paths.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 网页侧栏的树: 条目、顺序和文件在不在

describe("sidebar tree", () => {
  let fakeProject: FakeProject;
  let root: string;
  let db: Db;
  let ctx: Ctx;

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    db = openDb(cairnPaths(root).db);
    ctx = { db, root, home: fakeProject.base };
    createCard(db, root, { type: "story", title: "登录页改版" });
  });

  afterEach(() => {
    db.close();
    fakeProject.cleanup();
  });

  const addTask = (title: string) => createTask(db, root, { cardId: "C1", title }, "zh-CN");

  /** 新建一个版本, released 时直接发布 */
  const addVersion = (released: boolean) => {
    const { id } = createVersion(db, root, { type: "z", gates: [] });
    if (!released) return;
    db.prepare("UPDATE versions SET verified_at = '2026-12-24' WHERE id = ?").run(id);
    commitRelease(ctx, prepareRelease(ctx, id), { message: "能登录了" });
  };

  it("lists materials in order: file name, link description or domain, and which files are gone", () => {
    const here = join(root, "讨论.md");
    const gone = join(root, "没有了.md");
    writeFileSync(here, "");
    const add = (source: string, description?: string) =>
      changeCardMaterials(ctx, "C1", { kind: "add", source, description });
    add(gone, "不用的描述");
    add("https://www.figma.com/design/x");
    add(here);
    add("https://claude.ai/artifact/x", "设计系统");
    expect(cardTree(ctx, "c1")).toEqual({
      kind: "card",
      id: "C1",
      type: "story",
      title: "登录页改版",
      materials: [
        { kind: "file", name: "没有了.md", path: gone, missing: true },
        { kind: "link", name: "figma.com", url: "https://www.figma.com/design/x" },
        { kind: "file", name: "讨论.md", path: here, missing: false },
        { kind: "link", name: "设计系统", url: "https://claude.ai/artifact/x" },
      ],
      tasks: [],
    });
  });

  it("knows the type of the card, which may be missing", () => {
    createCard(db, root, { type: "spike", title: "怎么存" });
    createCard(db, root, { title: "刚记下的" });
    expect(["C2", "C3"].map((id) => cardTree(ctx, id).type)).toEqual(["spike", null]);
  });

  it("shows a task inside the tree of its card, with its two documents", () => {
    addTask("第一步");
    addTask("第二步");
    const paths = taskPaths(root, "C1", "T2");
    const tree = taskTree(ctx, "t2");
    expect(tree).toEqual({
      ...cardTree(ctx, "C1"),
      openTask: {
        id: "T2",
        handoff: { path: paths.handoff, missing: false },
        implementation: { path: paths.implementation, missing: true },
      },
    });
    expect(tree.tasks).toEqual([
      { id: "T1", title: "第一步" },
      { id: "T2", title: "第二步" },
    ]);
    writeFileSync(paths.implementation, "");
    rmSync(paths.handoff);
    expect(taskTree(ctx, "T2").openTask).toMatchObject({
      handoff: { missing: true },
      implementation: { missing: false },
    });
  });

  it("splits versions into unreleased and released, newest first", () => {
    for (const released of [true, true, false, false]) addVersion(released);
    addEpic(ctx, "登录");
    addEpic(ctx, "结算");
    changeMaterials(ctx, { kind: "add", source: "https://example.com/spec" });
    expect(projectTree(ctx)).toEqual({
      kind: "project",
      unreleased: [
        { id: "V4", label: "V4" },
        { id: "V3", label: "V3" },
      ],
      released: [
        { id: "V2", label: "0.0.2" },
        { id: "V1", label: "0.0.1" },
      ],
      epics: [
        { id: "E1", name: "登录" },
        { id: "E2", name: "结算" },
      ],
      materials: [{ kind: "link", name: "example.com", url: "https://example.com/spec" }],
    });
  });

  it("knows the open version by its ID and by its number", () => {
    addVersion(true);
    expect(projectTree(ctx, "v1").openVersion).toBe("V1");
    expect(projectTree(ctx, "0.0.1").openVersion).toBe("V1");
  });
});
