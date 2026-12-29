import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ctx } from "../src/services/context.ts";
import { changeFocus } from "../src/services/focus.ts";
import { poolGroups } from "../src/services/pool.ts";
import { startTask } from "../src/services/tasks.ts";
import {
  commitRelease,
  mergeVersion,
  prepareRelease,
  unverifyVersion,
  verifyVersion,
} from "../src/services/versions.ts";
import {
  listPoolRows,
  listTaskRows,
  type RowVersion,
  searchData,
  sidebarCounts,
  versionPageData,
} from "../src/services/web-lists.ts";
import { createCard, createEpic, createTask, createVersion } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { addFlag, removeFlag } from "../src/store/db/flags.ts";
import { NotFoundError } from "../src/store/db/ids.ts";
import { addLink } from "../src/store/db/links.ts";
import { releaseVersion } from "../src/store/db/versions.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnPaths, cardPaths, versionPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 网页的卡片列表页、Task 页、版本页、侧栏的数字和搜索的数据

describe("rows of the pool and task pages", () => {
  let fake: FakeProject;
  let db: Db;
  let ctx: Ctx;

  const set = (table: "cards" | "tasks", id: string, values: Record<string, string | number>) => {
    for (const [column, value] of Object.entries(values)) {
      db.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`).run(value, id);
    }
  };
  const breakJson = (cardId: string) => writeFileSync(cardPaths(fake.root, cardId).json, "{");
  const poolIds = (withEnded = false) => listPoolRows(ctx, withEnded).map((row) => row.id);
  const taskIds = (withEnded = false) => listTaskRows(ctx, withEnded).map((row) => row.id);

  // V1 已发布, V2 和 V3 没发布
  // C1 收件箱; C2 没有版本; C3 产品层; C4 V1 里完成的; C5 V2 开发中; C6 V3 开发中; C7 没有版本, 废弃的
  // T1 T2 T3 在 C5, T4 在 C6, T5 完成的在 C4, T6 在 C2
  beforeEach(() => {
    fake = fakeInit();
    db = openDb(cairnPaths(fake.root).db);
    ctx = { db, root: fake.root, home: fake.base };
    for (const goal of ["一", "二", "三"]) {
      createVersion(db, fake.root, { type: "y", goal, gates: [] });
    }
    createEpic(db, "甲");
    createEpic(db, "乙");
    const states = ["inbox", "ready", "exploring", "done", "developing", "developing", "dropped"];
    for (const state of states) {
      const id = createCard(db, fake.root, { title: `卡片 ${state}`, type: "story" });
      set("cards", id, { state });
    }
    set("cards", "C3", { type: "spike", product_bound: 1, epic_id: "E2" });
    set("cards", "C4", { version: "V1", epic_id: "E1" });
    set("cards", "C5", { version: "V2", epic_id: "E1" });
    set("cards", "C6", { version: "V3" });
    releaseVersion(db, "V1", "0.1.0");
    for (const cardId of ["C5", "C5", "C5", "C6", "C4", "C2"]) {
      createTask(db, fake.root, { cardId, title: `${cardId} 的` }, "en");
    }
    set("tasks", "T2", { state: "doing" });
    set("tasks", "T5", { state: "done" });
  });

  afterEach(() => {
    db.close();
    fake.cleanup();
  });

  describe("which ones are shown", () => {
    it("leaves out the ended ones unless asked, and always the inbox", () => {
      expect(poolIds()).toEqual(["C5", "C3", "C2", "C6"]);
      expect(poolIds(true)).toEqual(["C5", "C4", "C3", "C2", "C6", "C7"]);
      expect(taskIds()).toEqual(["T1", "T2", "T3", "T4", "T6"]);
      expect(taskIds(true)).toEqual(["T1", "T2", "T3", "T4", "T5", "T6"]);
    });

    it("hides only what is in a version out of focus", () => {
      changeFocus(ctx, "V2", false);
      expect(poolIds(true)).toEqual(["C4", "C3", "C2", "C6", "C7"]);
      expect(taskIds(true)).toEqual(["T4", "T5", "T6"]);
    });

    it("shows a released version even if it was taken out before the release", () => {
      changeFocus(ctx, "V2", false);
      releaseVersion(db, "V2", "0.2.0");
      expect(poolIds(true)).toContain("C5");
      expect(taskIds(true)).toEqual(["T1", "T2", "T3", "T4", "T5", "T6"]);
    });

    it("does not read the card.json of an ended card unless asked", () => {
      breakJson("C4");
      expect(poolIds()).toEqual(["C5", "C3", "C2", "C6"]);
      expect(taskIds()).toEqual(["T1", "T2", "T3", "T4", "T6"]);
      expect(() => listPoolRows(ctx, true)).toThrow(JsonFileError);
      expect(() => listTaskRows(ctx, true)).toThrow(JsonFileError);
    });
  });

  describe("a row of the pool", () => {
    it("carries everything the page draws", () => {
      set("cards", "C5", { state: "validating", assignee: "user", check_result: "failed" });
      addBlock(db, "C5", "C2");
      addBlock(db, "C5", "C4");
      addBlock(db, "C5", "T4");
      addLink(db, "C5", "C1");
      expect(listPoolRows(ctx, false)[0]).toEqual({
        id: "C5",
        title: "卡片 developing",
        type: "story",
        state: "validating",
        delayed: false,
        assignment: { assignee: "user", result: "failed" },
        epic: { id: "E1", name: "甲" },
        version: { kind: "unreleased", id: "V2", type: "y" },
        blockers: ["C2", "T4"],
        links: ["C1"],
      });
      expect(listPoolRows(ctx, false).at(-1)).toEqual({
        id: "C6",
        title: "卡片 developing",
        type: "story",
        state: "developing",
        delayed: false,
        assignment: null,
        epic: null,
        version: { kind: "unreleased", id: "V3", type: "y" },
        blockers: [],
        links: [],
      });
    });

    it("is delayed while a task under it says so", () => {
      const delayed = () => listPoolRows(ctx, false).flatMap((row) => (row.delayed ? row.id : []));
      addFlag(db, "T6", "delayed");
      addFlag(db, "T1", "review");
      expect(delayed()).toEqual(["C2"]);
      removeFlag(db, "T6", "delayed");
      expect(delayed()).toEqual([]);
    });

    it("tells the four kinds of version apart", () => {
      const versions = Object.fromEntries(
        listPoolRows(ctx, true).map((row) => [row.id, row.version]),
      );
      expect(versions).toEqual<Record<string, RowVersion>>({
        C2: null,
        C3: { kind: "product" },
        C4: { kind: "released", id: "V1", number: "0.1.0" },
        C5: { kind: "unreleased", id: "V2", type: "y" },
        C6: { kind: "unreleased", id: "V3", type: "y" },
        C7: null,
      });
    });

    it("comes in the same order as pool ls", () => {
      set("cards", "C2", { epic_id: "E1" });
      set("cards", "C6", { epic_id: "E1", state: "discussing" });
      const listed = poolGroups(ctx, { all: true }).flatMap(({ rows }) => rows.map(({ id }) => id));
      expect(listed).toEqual(["C2", "C6", "C5", "C4", "C3", "C7"]);
      expect(poolIds(true)).toEqual(listed);
    });
  });

  describe("a row of the task page", () => {
    it("carries everything the page draws", () => {
      const worktree = "/tmp/wt";
      set("tasks", "T2", { assignee: "subagent", worktree });
      set("tasks", "T5", { assignee: "agent" });
      const rows = listTaskRows(ctx, true);
      expect(rows[1]).toStrictEqual({
        id: "T2",
        title: "C5 的",
        state: "doing",
        flag: undefined,
        assignment: { assignee: "subagent", result: null, worktree },
        card: {
          id: "C5",
          title: "卡片 developing",
          state: "developing",
          version: { kind: "unreleased", id: "V2", type: "y" },
        },
      });
      // 完成的不显示谁在做
      expect(rows[4]).toStrictEqual({
        id: "T5",
        title: "C4 的",
        state: "done",
        flag: undefined,
        assignment: undefined,
        card: {
          id: "C4",
          title: "卡片 done",
          state: "done",
          version: { kind: "released", id: "V1", number: "0.1.0" },
        },
      });
    });

    it("carries the flag: delayed with its card, or waiting for a review", () => {
      addFlag(db, "T1", "delayed");
      addFlag(db, "T2", "review");
      const flags = listTaskRows(ctx, false).map(({ id, flag }) => [id, flag]);
      expect(flags).toEqual([
        ["T1", "delayed"],
        ["T2", "review"],
        ["T3", undefined],
        ["T4", undefined],
        ["T6", undefined],
      ]);
    });

    it("says why a todo task cannot start, for the same reasons as task start", () => {
      // T1 能开始, 挡过它的 T5 已经完成; T3 被挡着; T4 的卡片不在开发中; T6 两样都有
      addBlock(db, "T1", "T5");
      addBlock(db, "T3", "T2");
      addBlock(db, "T3", "C2");
      set("cards", "C6", { state: "discussing" });
      addBlock(db, "T6", "C1");
      const gaps = Object.fromEntries(
        listTaskRows(ctx, false).map(({ id, startGaps }) => [id, startGaps]),
      );
      expect(gaps).toEqual({
        T1: { blockedBy: [], cardNotDeveloping: false },
        T2: undefined,
        T3: { blockedBy: ["T2", "C2"], cardNotDeveloping: false },
        T4: { blockedBy: [], cardNotDeveloping: true },
        T6: { blockedBy: ["C1"], cardNotDeveloping: true },
      });
      const refusal = (id: string) => {
        try {
          startTask(ctx, id);
        } catch (error) {
          return (error as Error).message;
        }
      };
      expect(refusal("T3")).toBe(
        [
          t("task.cannotStart", { id: "T3" }),
          t("task.blockedBy", { id: "T2" }),
          t("task.blockedBy", { id: "C2" }),
        ].join("\n"),
      );
      const cardFirst = (card: string, state: string) =>
        t("common.refusalFact.devCardFirst", { card, state, can: t("task.can.start") });
      expect(refusal("T4")).toBe(cardFirst("C6", "discussing"));
      expect(refusal("T6")).toBe(cardFirst("C2", "ready"));
      expect(refusal("T1")).toBeUndefined();
    });
  });

  describe("the numbers in the sidebar", () => {
    const rowCounts = () => ({ pool: poolIds().length, tasks: taskIds().length });

    it("count the rows without the ended ones, and follow the focus except for the inbox", () => {
      expect(sidebarCounts(ctx)).toEqual({ inbox: 1, pool: 4, tasks: 5 });
      expect(sidebarCounts(ctx)).toEqual({ inbox: 1, ...rowCounts() });
      changeFocus(ctx, "V2", false);
      expect(sidebarCounts(ctx)).toEqual({ inbox: 1, pool: 3, tasks: 2 });
      expect(sidebarCounts(ctx)).toEqual({ inbox: 1, ...rowCounts() });
    });

    it("still count when the JSON of a card is broken", () => {
      for (const id of ["C1", "C5"]) breakJson(id);
      expect(sidebarCounts(ctx)).toEqual({ inbox: 1, pool: 4, tasks: 5 });
    });
  });

  describe("what the version page needs beside the detail", () => {
    /** 往版本的 checks/ 里放一份核对记录, 返回路径 */
    const record = (id: string, file: string) => {
      const { checks } = versionPaths(fake.root, id);
      mkdirSync(checks, { recursive: true });
      writeFileSync(join(checks, file), "都对");
      return join(checks, file);
    };

    it("lists the cards of a version, still there after the release", () => {
      set("cards", "C2", { version: "V2", state: "dropped" });
      set("cards", "C5", { state: "done" });
      const cards = [
        { id: "C2", title: "卡片 ready", state: "dropped", type: "story" },
        { id: "C5", title: "卡片 developing", state: "done", type: "story" },
      ];
      expect(versionPageData(ctx, "V2")).toEqual({ cards, checkRecords: [] });
      verifyVersion(ctx, "V2");
      commitRelease(ctx, prepareRelease(ctx, "V2"), { message: "能登录了" });
      expect(versionPageData(ctx, "V2")).toEqual({ cards, checkRecords: [] });
      expect(versionPageData(ctx, "0.2.0")).toEqual({ cards, checkRecords: [] });
    });

    it("lists its own check records first, then the merged ones with the version they come from", () => {
      const file = "2026-12-20-round-1.md";
      const own = record("V2", file);
      record("V3", file);
      record("V3", "手写的.md");
      const { dir } = mergeVersion(ctx, "V3", "V2");
      const round = { file, round: 1, date: "2026-12-20" };
      expect(versionPageData(ctx, "V2").checkRecords).toEqual([
        { ...round, path: own },
        { ...round, path: join(dir, "checks", file), from: "V3" },
        {
          file: "手写的.md",
          name: "手写的.md",
          path: join(dir, "checks", "手写的.md"),
          from: "V3",
        },
      ]);
    });

    it("gives the number to release and the one before it only while verified", () => {
      set("cards", "C5", { state: "done" });
      const release = () => versionPageData(ctx, "V2").release;
      expect(release()).toBeUndefined();
      verifyVersion(ctx, "V2");
      expect(release()).toEqual({ number: "0.2.0", previous: "0.1.0" });
      unverifyVersion(ctx, "V2");
      expect(release()).toBeUndefined();
    });

    it("has no number before it at the first release", () => {
      set("cards", "C5", { state: "done" });
      db.prepare("UPDATE versions SET released_at = NULL, number = NULL WHERE id = 'V1'").run();
      verifyVersion(ctx, "V2");
      expect(versionPageData(ctx, "V2").release).toEqual({ number: "0.1.0", previous: null });
    });

    it("has a number before it once 0.0.0 is released", () => {
      set("cards", "C5", { state: "done" });
      db.prepare("UPDATE versions SET number = '0.0.0' WHERE id = 'V1'").run();
      verifyVersion(ctx, "V2");
      expect(versionPageData(ctx, "V2").release).toEqual({ number: "0.1.0", previous: "0.0.0" });
    });

    it("refuses a version that does not exist", () => {
      expect(() => versionPageData(ctx, "V9")).toThrow(
        new NotFoundError("V9", t("version.notFound", { number: "V9" })),
      );
    });
  });

  describe("the data to search", () => {
    it("has every card, task and version, ended, in the inbox or out of focus, the newest first", () => {
      changeFocus(ctx, "V2", false);
      set("cards", "C6", { state: "done" });
      verifyVersion(ctx, "V3");
      const { objects, versions } = searchData(ctx);
      expect(objects).toHaveLength(13);
      expect(objects).toContainEqual({
        kind: "card",
        id: "C1",
        title: "卡片 inbox",
        state: "inbox",
      });
      expect(objects).toContainEqual({ kind: "card", id: "C4", title: "卡片 done", state: "done" });
      expect(objects).toContainEqual({ kind: "task", id: "T1", title: "C5 的", state: "todo" });
      expect(objects).toContainEqual({ kind: "task", id: "T5", title: "C4 的", state: "done" });
      expect(versions).toEqual([
        { id: "V3", number: null, goal: "三", state: "verified" },
        { id: "V2", number: null, goal: "二", state: "open" },
        { id: "V1", number: "0.1.0", goal: "一", state: "released" },
      ]);
    });

    it("reports a broken version.json", () => {
      writeFileSync(versionPaths(fake.root, "V2").json, "{");
      expect(() => searchData(ctx)).toThrow(JsonFileError);
    });
  });
});
