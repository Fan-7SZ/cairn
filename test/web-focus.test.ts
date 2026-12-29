import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ctx } from "../src/services/context.ts";
import { changeFocus, listFocusVersions } from "../src/services/focus.ts";
import { createNewVersion, deleteVersion, mergeVersion } from "../src/services/versions.ts";
import { changeProjectWeb } from "../src/services/web.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { releaseVersion } from "../src/store/db/versions.ts";
import { cairnDataPaths, cairnPaths, versionPaths } from "../src/store/paths.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 网页上聚焦的版本: 默认都聚焦, 记的是取消了哪些, 一个都不剩时回到都聚焦

describe("focused versions", () => {
  let fake: FakeProject;
  let db: Db;
  let ctx: Ctx;
  let file: string;

  beforeEach(() => {
    fake = fakeInit();
    db = openDb(cairnPaths(fake.root).db);
    ctx = { db, root: fake.root, home: fake.base };
    file = cairnDataPaths(fake.base, FAKE_ID).web;
  });

  afterEach(() => {
    db.close();
    fake.cleanup();
  });

  /** 新建 V1 到 V3 */
  const threeVersions = () => {
    createNewVersion(ctx, "y", "目标一");
    createNewVersion(ctx, "z");
    createNewVersion(ctx, "x", "目标三");
  };
  const saved = () => JSON.parse(readFileSync(file, "utf8"));
  const focused = () =>
    Object.fromEntries(listFocusVersions(ctx).map((version) => [version.id, version.focused]));

  it("focuses every unreleased version when nothing was saved, the newest first", () => {
    threeVersions();
    createNewVersion(ctx, "y", "发布了的");
    releaseVersion(db, "V4", "0.1.0");
    expect(listFocusVersions(ctx)).toEqual([
      { id: "V3", type: "x", goal: "目标三", focused: true },
      { id: "V2", type: "z", goal: undefined, focused: true },
      { id: "V1", type: "y", goal: "目标一", focused: true },
    ]);
    expect(existsSync(file)).toBe(false);
  });

  it("takes one out and puts it back, leaving the others and the inbox time alone", () => {
    threeVersions();
    changeProjectWeb(fake.base, FAKE_ID, { inboxOpenedAt: "2026-12-24T01:00:00.000Z" });
    changeFocus(ctx, "V1", false);
    changeFocus(ctx, "V3", false);
    expect(focused()).toEqual({ V1: false, V2: true, V3: false });
    expect(saved()).toEqual({
      hiddenVersions: ["V1", "V3"],
      inboxOpenedAt: "2026-12-24T01:00:00.000Z",
    });
    changeFocus(ctx, "V1", true);
    expect(focused()).toEqual({ V1: true, V2: true, V3: false });
    expect(saved().hiddenVersions).toEqual(["V3"]);
  });

  it("records a version once when it is taken out twice", () => {
    threeVersions();
    changeFocus(ctx, "V1", false);
    changeFocus(ctx, "V1", false);
    expect(saved().hiddenVersions).toEqual(["V1"]);
  });

  it("focuses all again and empties the list when the last one is taken out", () => {
    threeVersions();
    for (const id of ["V1", "V2", "V3"]) changeFocus(ctx, id, false);
    expect(saved()).toEqual({ hiddenVersions: [] });
    expect(focused()).toEqual({ V1: true, V2: true, V3: true });
  });

  it("focuses a new version, the ones taken out stay out", () => {
    threeVersions();
    changeFocus(ctx, "V2", false);
    createNewVersion(ctx, "y");
    expect(focused()).toEqual({ V1: true, V2: false, V3: true, V4: true });
  });

  it.each<[string, () => void]>([
    ["released", () => releaseVersion(db, "V1", "0.1.0")],
    ["merged", () => mergeVersion(ctx, "V1", "V3")],
    ["deleted", () => deleteVersion(ctx, "V1")],
  ])("focuses all again once the only focused one is %s", (_name, end) => {
    threeVersions();
    changeFocus(ctx, "V2", false);
    changeFocus(ctx, "V3", false);
    end();
    expect(focused()).toEqual({ V2: true, V3: true });
    expect(saved()).toEqual({ hiddenVersions: [] });
  });

  it("keeps the rest out when one that was taken out is released", () => {
    threeVersions();
    changeFocus(ctx, "V1", false);
    changeFocus(ctx, "V2", false);
    releaseVersion(db, "V1", "0.1.0");
    expect(focused()).toEqual({ V2: false, V3: true });
  });

  it("lists nothing and writes nothing without an unreleased version", () => {
    expect(listFocusVersions(ctx)).toEqual([]);
    expect(existsSync(file)).toBe(false);
    createNewVersion(ctx, "y");
    changeProjectWeb(fake.base, FAKE_ID, { hiddenVersions: ["V1"] });
    releaseVersion(db, "V1", "0.1.0");
    expect(listFocusVersions(ctx)).toEqual([]);
    expect(saved()).toEqual({ hiddenVersions: ["V1"] });
  });

  it("still lists a version whose version.json is broken, without a goal", () => {
    threeVersions();
    writeFileSync(versionPaths(fake.root, "V1").json, "{");
    expect(listFocusVersions(ctx)).toEqual([
      { id: "V3", type: "x", goal: "目标三", focused: true },
      { id: "V2", type: "z", goal: undefined, focused: true },
      { id: "V1", type: "y", goal: undefined, focused: true },
    ]);
  });
});
