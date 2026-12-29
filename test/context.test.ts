import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fail, openProject } from "../src/cli/context.ts";
import { RefusedError } from "../src/services/errors.ts";
import type { Db } from "../src/store/db/db.ts";
import { JsonFileError } from "../src/store/json.ts";
import { LocateError } from "../src/store/locate.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { spyFail } from "./utils/capture.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { errorLine } from "./utils/result.ts";

describe("fail", () => {
  let lines: string[];

  beforeEach(() => {
    lines = spyFail();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("explains a LocateError with a hint", () => {
    expect(() => fail(new LocateError("/x/y"))).toThrow("exit");
    expect(lines).toEqual([errorLine(t("common.store.notProject", { from: "/x/y" }))]);
    expect(process.exit).toHaveBeenCalledWith(1);
  });

  it("lists every problem of a JsonFileError", () => {
    const file = "/p/.cairn/project.json";
    const error = new JsonFileError(file, [
      { field: "title", message: "required" },
      { field: "docs item 2", message: "要写路径" },
    ]);
    expect(() => fail(error)).toThrow("exit");
    expect(lines).toEqual([
      errorLine(`${t("common.invalidFile", { file })}\ntitle: required\ndocs item 2: 要写路径`),
    ]);
    expect(process.exit).toHaveBeenCalledWith(1);
  });

  it("rebuilds the whole sentence of a RefusedError, next command included", () => {
    const error = new RefusedError({ kind: "backCardFirst", card: "C5" });
    expect(() => fail(error)).toThrow("exit");
    expect(lines).toEqual([errorLine(t("common.refusal.backCardFirst", { card: "C5" }))]);
    expect(process.exit).toHaveBeenCalledWith(1);
  });

  it("prints the message of any other Error", () => {
    expect(() => fail(new Error("UNIQUE constraint failed: epics.name"))).toThrow("exit");
    expect(lines).toEqual([errorLine("UNIQUE constraint failed: epics.name")]);
    expect(process.exit).toHaveBeenCalledWith(1);
  });

  it("stringifies a thrown non-Error", () => {
    expect(() => fail("oops")).toThrow("exit");
    expect(lines).toEqual([errorLine("oops")]);
    expect(process.exit).toHaveBeenCalledWith(1);
  });
});

describe("openProject", () => {
  let fakeProject: FakeProject;
  let originalCwd: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    originalCwd = process.cwd();
    process.chdir(fakeProject.root);
  });

  afterEach(() => {
    process.chdir(originalCwd);
    fakeProject.cleanup();
  });

  it("gives the root, the paths and an open connection", () => {
    using project = openProject(fakeProject.base);
    expect(project.root).toBe(fakeProject.root);
    expect(project.paths).toEqual(cairnPaths(fakeProject.root));
    expect(project.db.open).toBe(true);
    expect(project.db.pragma("user_version", { simple: true })).toBe(6);
  });

  it("carries the home it was given", () => {
    using project = openProject("/h");
    expect(project.home).toBe("/h");
  });

  it("closes the connection when the using block ends", () => {
    let db: Db | undefined;
    {
      using project = openProject(fakeProject.base);
      db = project.db;
    }
    expect(db.open).toBe(false);
  });

  it("closes the connection when the block throws", () => {
    let db: Db | undefined;
    expect(() => {
      using project = openProject(fakeProject.base);
      db = project.db;
      throw new Error("boom");
    }).toThrow("boom");
    expect(db?.open).toBe(false);
  });

  it("finds the project folder from a nested directory", () => {
    const nested = join(fakeProject.root, "project", "src");
    mkdirSync(nested, { recursive: true });
    process.chdir(nested);
    using project = openProject(fakeProject.base);
    expect(project.root).toBe(fakeProject.root);
  });

  it("throws a LocateError outside the project folder", () => {
    process.chdir(fakeProject.base);
    expect(() => openProject(fakeProject.base)).toThrow(LocateError);
  });

  it("refuses a project folder whose cairn.db is gone", () => {
    rmSync(cairnPaths(fakeProject.root).db);
    expect(() => openProject(fakeProject.base)).toThrow(
      new Error(t("common.store.databaseNotFound", { file: cairnPaths(fakeProject.root).db })),
    );
  });
});
