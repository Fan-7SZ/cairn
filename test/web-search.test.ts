import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { ObjectBrief } from "../src/services/related.ts";
import { rememberProject } from "../src/services/web.ts";
import type { SearchData } from "../src/services/web-lists.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { cairnPaths, cardPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { loader } from "../src/web/app/routes/search.tsx";
import { searchAll } from "../src/web/app/search.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 侧栏的搜索: 搜到哪些, 怎么分组、怎么排, 读不出来时返回什么

describe("searchAll", () => {
  const data: SearchData = {
    objects: [
      { kind: "task", id: "T14", title: "表头 Header", state: "todo" },
      { kind: "card", id: "C141", title: "登录页", state: "done" },
      { kind: "card", id: "C140", title: "登录失败的提示", state: "inbox" },
      { kind: "task", id: "T1", title: "登录表单", state: "dropped" },
      { kind: "card", id: "C14", title: "照 V2 的目标改首页", state: "dropped" },
    ],
    versions: [
      { id: "V4", number: null, state: "open" },
      { id: "V3", number: "0.1.1", goal: "修登录", state: "released" },
      { id: "V2", number: null, goal: "能登录", state: "verified" },
      { id: "V1", number: "0.1.0", goal: "First release", state: "released" },
    ],
  };
  /** 取搜到的几组和每组的编号 */
  const found = (query: string) =>
    searchAll(data, query).groups.map(({ kind, items }) => [kind, items.map(({ id }) => id)]);

  it("groups cards, tasks and versions, the unfinished ones first in each group", () => {
    expect(found("登录")).toEqual([
      ["card", ["C140", "C141"]],
      ["task", ["T1"]],
      ["version", ["V2", "V3"]],
    ]);
  });

  it("ignores case and outer spaces and leaves out empty groups", () => {
    expect(found(" header ")).toEqual([["task", ["T14"]]]);
    expect(found("FIRST")).toEqual([["version", ["V1"]]]);
    expect(found("nothing")).toEqual([]);
  });

  it("puts the exact ID and its group first, even when it has ended", () => {
    expect(found("c14")).toEqual([["card", ["C14", "C140", "C141"]]]);
    expect(found("14")).toEqual([
      ["card", ["C140", "C141", "C14"]],
      ["task", ["T14"]],
    ]);
    expect(found("v2")).toEqual([
      ["version", ["V2"]],
      ["card", ["C14"]],
    ]);
  });

  it("finds a version by its ID, number and goal, the exact number first", () => {
    expect(found("0.1.0")).toEqual([["version", ["V1"]]]);
    expect(found("v1")).toEqual([["version", ["V1"]]]);
    expect(found("0.1")).toEqual([["version", ["V3", "V1"]]]);
    expect(found(" release ")).toEqual([["version", ["V1"]]]);
  });

  it("puts a version first when its ID or number matches exactly, even when it is released", () => {
    const versions: SearchData["versions"] = [
      { id: "V10", number: null, goal: "Fix what 0.1.0 left", state: "open" },
      { id: "V1", number: "0.1.0", goal: "First release", state: "released" },
    ];
    const ids = (query: string) =>
      searchAll({ objects: [], versions }, query).groups[0]?.items.map(({ id }) => id);
    expect(ids("v1")).toEqual(["V1", "V10"]);
    expect(ids("0.1.0")).toEqual(["V1", "V10"]);
    expect(ids("0.1")).toEqual(["V10", "V1"]);
  });

  it("keeps the whole item, with the kind of a version added", () => {
    expect(searchAll(data, "V1")).toEqual({
      groups: [
        {
          kind: "version",
          items: [
            {
              kind: "version",
              id: "V1",
              number: "0.1.0",
              goal: "First release",
              state: "released",
            },
          ],
        },
      ],
      rest: 0,
    });
  });

  it("lists 20 over all the groups and counts the rest", () => {
    const objects = (kind: "card" | "task", prefix: string, count: number): ObjectBrief[] =>
      Array.from({ length: count }, (_, index) => ({
        kind,
        id: `${prefix}${index + 1}`,
        title: "网页",
        state: "done",
      }));
    const many = (cards: number, tasks: number) => {
      const all = [...objects("card", "C", cards), ...objects("task", "T", tasks)];
      const { groups, rest } = searchAll({ objects: all, versions: [] }, "网页");
      return { counts: groups.map(({ kind, items }) => [kind, items.length]), rest };
    };
    expect(many(5, 30)).toEqual({
      counts: [
        ["card", 5],
        ["task", 15],
      ],
      rest: 15,
    });
    expect(many(20, 3)).toEqual({ counts: [["card", 20]], rest: 3 });
    expect(many(8, 12)).toEqual({
      counts: [
        ["card", 8],
        ["task", 12],
      ],
      rest: 0,
    });
  });
});

describe("the address that reads the data", () => {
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
    createCard(db, fake.root, { title: "登录页" });
    createTask(db, fake.root, { cardId: "C1", title: "表单" }, "en");
    createVersion(db, fake.root, { type: "y", goal: "能登录", gates: [] });
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const read = () => loader({ params: { project: FAKE_ID } } as unknown as LoaderFunctionArgs);

  it("returns every card, task and version", async () => {
    const { objects, versions } = await read();
    expect(objects.toSorted((a, b) => a.id.localeCompare(b.id))).toEqual([
      { kind: "card", id: "C1", title: "登录页", state: "inbox" },
      { kind: "task", id: "T1", title: "表单", state: "todo" },
    ]);
    expect(versions).toEqual([{ id: "V1", number: null, goal: "能登录", state: "open" }]);
  });

  it("returns the file and the fields when a card.json is broken", async () => {
    const file = cardPaths(fake.root, "C1").json;
    writeFileSync(file, JSON.stringify({ title: "" }));
    await expect(read()).rejects.toMatchObject({
      data: {
        kind: "invalidFile",
        file,
        problems: [{ field: "title", message: t("common.json.empty") }],
      },
      init: { status: 500 },
    });
  });
});
