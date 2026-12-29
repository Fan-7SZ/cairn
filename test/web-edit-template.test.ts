/// <reference types="vite/client" />
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openProjectAt, type ProjectContext } from "../src/services/context.ts";
import { readGateTemplate, writeGateTemplate } from "../src/store/schemas/gates.ts";
import { applyEdit } from "../src/web/app/edit.server.ts";
import type { FilledCheckpoint, ListEdit } from "../src/web/app/edit-request.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 设置页改检查点模板: 编辑、删除、排序先比整个列表

let fake: FakeProject;
let project: ProjectContext;

beforeEach(() => {
  fake = fakeInit();
  project = openProjectAt(fake.root, join(fake.base, "home"));
  put("a", "b", "a");
});

afterEach(() => {
  project[Symbol.dispose]();
  fake.cleanup();
});

const put = (...names: string[]) => writeGateTemplate(project.paths.gateTemplate, names);
const names = () => readGateTemplate(project.paths.gateTemplate);
const edit = (change: ListEdit<string, FilledCheckpoint>) =>
  applyEdit(project, { what: "checkpointTemplate", edit: change });

describe("editing the checkpoint template", () => {
  it("adds, renames, moves and removes one", () => {
    edit({ kind: "add", filled: { name: " c " } });
    expect(names()).toEqual(["a", "b", "a", "c"]);
    edit({ kind: "modify", seen: names(), old: "b", filled: { name: "B" } });
    expect(names()).toEqual(["a", "B", "a", "c"]);
    edit({ kind: "mv", seen: names(), from: 3, to: 0 });
    expect(names()).toEqual(["c", "a", "B", "a"]);
    expect(edit({ kind: "rm", seen: names(), old: "B" })).toMatchObject({ kind: "done" });
    expect(names()).toEqual(["c", "a", "a"]);
  });

  it("writes nothing when the template was changed elsewhere, then writes on the second try", () => {
    const seen = names();
    put("a", "b", "a", "new");
    const now = names();
    const changes: ListEdit<string, FilledCheckpoint>[] = [
      { kind: "modify", seen, old: "b", filled: { name: "B" } },
      { kind: "rm", seen, old: "b" },
      { kind: "mv", seen, from: 0, to: 1 },
    ];
    for (const change of changes) expect(edit(change)).toEqual({ kind: "changed", now });
    expect(names()).toEqual(now);
    edit({ kind: "modify", seen: now, old: "b", filled: { name: "B" } });
    expect(names()).toEqual(["a", "B", "a", "new"]);
  });

  it("adds to the end of the current template when it was changed elsewhere", () => {
    put("b", "new");
    expect(edit({ kind: "add", filled: { name: "c" } })).toMatchObject({ kind: "done" });
    expect(names()).toEqual(["b", "new", "c"]);
  });

  it("writes nothing when the one to change is gone", () => {
    const seen = names();
    put("a", "a");
    const now = names();
    expect(edit({ kind: "modify", seen, old: "b", filled: { name: "B" } })).toEqual({
      kind: "gone",
      now,
    });
    expect(edit({ kind: "rm", seen, old: "b" })).toEqual({ kind: "gone", now });
    expect(names()).toEqual(now);
  });
});
