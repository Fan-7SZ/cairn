import { readFileSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CardState } from "../src/domain/card.ts";
import type { TaskState } from "../src/domain/task.ts";
import type { Ctx } from "../src/services/context.ts";
import { changeFocus } from "../src/services/focus.ts";
import { openInbox } from "../src/services/inbox.ts";
import { type AttentionRow, countAttention, listOverview } from "../src/services/overview.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { releaseVersion } from "../src/store/db/versions.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnPaths, cardPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 网页的现状: 需要留意、正在处理各有哪几行、什么顺序, 和侧栏上的数字

describe("the overview", () => {
  let fake: FakeProject;
  let db: Db;
  let ctx: Ctx;

  beforeEach(() => {
    fake = fakeInit();
    db = openDb(cairnPaths(fake.root).db);
    ctx = { db, root: fake.root, home: fake.base };
  });

  afterEach(() => {
    db.close();
    fake.cleanup();
  });

  type Values = Record<string, string | number | null>;
  const set = (table: "cards" | "tasks" | "versions", id: string, values: Values) => {
    for (const [column, value] of Object.entries(values)) {
      db.prepare(`UPDATE ${table} SET ${column} = ? WHERE id = ?`).run(value, id);
    }
  };
  /** 造一张卡片, 返回编号 */
  const card = (state: CardState, values: Values = {}) => {
    const id = createCard(db, fake.root, { title: `${state} 的卡`, type: "story" });
    set("cards", id, { state, ...values });
    return id;
  };
  /** 造一个 Task, 返回编号 */
  const task = (cardId: string, state: TaskState, values: Values = {}) => {
    const id = createTask(db, fake.root, { cardId, title: `${state} 的 Task` }, "en");
    set("tasks", id, { state, ...values });
    return id;
  };
  /** 造一个没发布的版本, 返回编号 */
  const version = (values: Values = {}, goal?: string, gates: string[] = []) => {
    const { id } = createVersion(db, fake.root, { type: "y", goal, gates });
    set("versions", id, values);
    return id;
  };

  const agent = { assignee: "agent" };
  const subagent = { assignee: "subagent" };
  const byHand = { assignee: "user" };
  const failed = { assignee: "user", check_result: "failed" };
  const passed = { assignee: "user", check_result: "passed" };
  const verified = { verified_at: "2026-12-26T00:00:00.000Z" };

  /** 把标签写成一个词 */
  const labelOf = (row: AttentionRow) => {
    if (row.kind === "inbox") return `inbox ${row.count}`;
    if (typeof row.label === "string") return `${row.id} ${row.label}`;
    return `${row.id} ${row.label.assignee} ${row.label.result}`;
  };
  const attention = () => listOverview(ctx).attention.map(labelOf);
  const active = () => listOverview(ctx).active.map((row) => row.id);

  describe("what needs attention", () => {
    it("goes by label from what is to do by hand to the inbox", () => {
      card("inbox");
      const ended = card("developing");
      task(ended, "done");
      const release = version({ ...verified });
      const c = card("developing");
      const unchecked = task(c, "verifying");
      const ok = task(c, "verifying", passed);
      const bad = task(c, "verifying", failed);
      const hand = task(c, "verifying", byHand);
      expect(attention()).toEqual([
        `${hand} user null`,
        `${bad} user failed`,
        `${ok} user passed`,
        `${unchecked} needsCheck`,
        `${release} canRelease`,
        `${ended} canValidate`,
        "inbox 1",
      ]);
    });

    it("puts tasks, then cards, then versions under the same label, each by number", () => {
      const v = Array.from({ length: 10 }, () => version());
      const c = Array.from({ length: 10 }, () => card("developing"));
      const t = Array.from({ length: 10 }, () => task("C1", "todo"));
      expect([v[9], c[9], t[9]]).toEqual(["V10", "C10", "T10"]);
      // C2 到 C8 不留在需要留意里
      for (const id of c.slice(1, 8)) set("cards", id, { state: "pool" });
      for (const id of ["V10", "V9"]) set("versions", id, failed);
      for (const id of ["C10", "C9"]) set("cards", id, { state: "validating", ...failed });
      for (const id of ["T10", "T9"]) set("tasks", id, { state: "verifying", ...failed });
      expect(attention()).toEqual(
        ["T9", "T10", "C9", "C10", "V9", "V10"].map((id) => `${id} user failed`),
      );
    });

    it("goes by the type of the version before the number, for tasks, cards and versions alike", () => {
      for (const type of ["x", "y", "z", "y"]) version({ ...failed, type });
      const places: Values[] = [
        {},
        { version: "V1" },
        { version: "V4" },
        { version: "V2" },
        { version: "V3" },
      ];
      for (const place of places) task(card("developing", place), "verifying", failed);
      for (const place of places) card("validating", { ...failed, ...place });
      card("inbox");
      const order = "T5 T3 T4 T2 T1 C10 C8 C9 C7 C6 V3 V2 V4 V1".split(" ");
      expect(attention()).toEqual([...order.map((id) => `${id} user failed`), "inbox 1"]);
    });

    it("asks for a check of cards in confirmation that are not marked", () => {
      const [a, b, c, d] = [{}, byHand, failed, passed].map((mark) => card("validating", mark));
      expect(attention()).toEqual([
        `${b} user null`,
        `${c} user failed`,
        `${d} user passed`,
        `${a} needsCheck`,
      ]);
    });

    it("shows the mark of a version, or that it can be released once confirmed", () => {
      const labels = (marks: Values) => {
        set("versions", "V1", { assignee: null, check_result: null, verified_at: null, ...marks });
        return attention();
      };
      version();
      expect(labels({})).toEqual([]);
      expect(labels(byHand)).toEqual(["V1 user null"]);
      expect(labels(failed)).toEqual(["V1 user failed"]);
      expect(labels(passed)).toEqual(["V1 user passed"]);
      expect(labels(agent)).toEqual([]);
      expect(labels({ ...verified })).toEqual(["V1 canRelease"]);
      expect(labels({ ...verified, ...byHand })).toEqual(["V1 user null"]);
      expect(labels({ ...verified, ...failed })).toEqual(["V1 user failed"]);
      expect(labels({ ...verified, ...passed })).toEqual(["V1 canRelease"]);
      expect(labels({ ...verified, ...subagent })).toEqual([]);
    });

    it("says whether a version to do by hand is confirmed", () => {
      version(byHand);
      version({ ...byHand, ...verified });
      const label = { assignee: "user", result: null };
      expect(listOverview(ctx).attention).toEqual([
        { kind: "version", id: "V1", goal: undefined, state: "open", label },
        { kind: "version", id: "V2", goal: undefined, state: "verified", label },
      ]);
    });

    it("carries what the page writes in a row", () => {
      version({}, "目标一");
      version({ ...verified }, "目标二", ["检查点一", "检查点二", "检查点三"]);
      version(failed);
      const gates = versionPaths(fake.root, "V2").gates;
      writeFileSync(
        gates,
        JSON.stringify({
          gates: [
            { item: "检查点一", check: true },
            { item: "检查点二", check: false },
            { item: "检查点三", check: false },
          ],
        }),
      );
      const c = card("developing", { version: "V1" });
      task(c, "verifying", passed);
      card("validating", { version: "V1" });
      expect(listOverview(ctx).attention).toEqual([
        {
          kind: "version",
          id: "V3",
          goal: undefined,
          state: "open",
          label: { assignee: "user", result: "failed" },
        },
        {
          kind: "task",
          id: "T1",
          title: "verifying 的 Task",
          card: "C1",
          label: { assignee: "user", result: "passed", worktree: null },
        },
        {
          kind: "card",
          id: "C2",
          title: "validating 的卡",
          version: { kind: "unreleased", id: "V1", type: "y" },
          label: "needsCheck",
        },
        {
          kind: "version",
          id: "V2",
          goal: "目标二",
          state: "verified",
          label: "canRelease",
          uncheckedGates: 2,
        },
      ]);
    });

    it("makes one row of the inbox, and none when it is empty", () => {
      expect(listOverview(ctx).attention).toEqual([]);
      for (let i = 0; i < 3; i++) card("inbox");
      expect(listOverview(ctx).attention).toEqual([{ kind: "inbox", count: 3, hasNew: true }]);
      openInbox(ctx);
      expect(listOverview(ctx).attention).toEqual([{ kind: "inbox", count: 3, hasNew: false }]);
    });
  });

  describe("what is in progress", () => {
    it("goes from the versions agents check to the Spikes, each by number", () => {
      const cards = [
        card("exploring", { type: "spike", product_bound: 1 }),
        card("refining"),
        card("discussing"),
        card("developing"),
        card("validating", subagent),
        card("exploring", { type: "spike" }),
        card("refining"),
        card("discussing"),
        card("developing"),
        card("validating", agent),
      ];
      for (const id of ["C4", "C9"]) task(id, "doing");
      version(subagent);
      version(agent);
      expect(cards.at(-1)).toBe("C10");
      expect(active().join(" ")).toBe("V1 V2 C5 C10 C4 T1 C9 T2 C3 C8 C2 C7 C1 C6");
    });

    it("goes by the type of the version in the same state, with the tasks under their card", () => {
      for (const type of ["x", "y", "z", "y"]) version({ ...agent, type });
      const places: Values[] = [
        { type: "spike", product_bound: 1 },
        { version: "V1" },
        { version: "V4" },
        { version: "V2" },
        { version: "V3" },
      ];
      for (const place of places) card("exploring", place);
      for (const place of places.slice(1)) task(card("developing", place), "doing");
      expect(active().join(" ")).toBe("V3 V2 V4 V1 C9 T4 C7 T2 C8 T3 C6 T1 C5 C3 C4 C2 C1");
    });

    it("puts the tasks being done or checked by agents under their card, by number", () => {
      const [a, b] = [card("developing"), card("developing")];
      const tasks = [
        task(b, "doing"),
        task(a, "verifying", subagent),
        task(a, "doing"),
        task(a, "doing", agent),
        task(a, "verifying", agent),
        task(a, "todo"),
        task(a, "done"),
        task(a, "verifying"),
        task(a, "verifying", passed),
        task(a, "verifying", byHand),
      ];
      expect(tasks.at(-1)).toBe("T10");
      expect(active()).toEqual([a, "T2", "T3", "T4", "T5", b, "T1"]);
    });

    it("carries what the page writes in a row", () => {
      version({ ...agent, ...verified }, "目标一");
      card("developing", { version: "V1" });
      task("C1", "doing");
      task("C1", "verifying", { ...subagent, worktree: "/tmp/wt" });
      card("exploring", { type: "spike", product_bound: 1 });
      card("refining");
      expect(listOverview(ctx).active).toEqual([
        {
          kind: "version",
          id: "V1",
          goal: "目标一",
          state: "verified",
          assignment: { assignee: "agent", result: null },
        },
        {
          kind: "card",
          id: "C1",
          title: "developing 的卡",
          version: { kind: "unreleased", id: "V1", type: "y" },
          state: "developing",
          assignment: undefined,
        },
        {
          kind: "task",
          id: "T1",
          title: "doing 的 Task",
          card: "C1",
          state: "doing",
          indented: true,
          assignment: undefined,
        },
        {
          kind: "task",
          id: "T2",
          title: "verifying 的 Task",
          card: "C1",
          state: "verifying",
          indented: true,
          assignment: { assignee: "subagent", result: null, worktree: "/tmp/wt" },
        },
        {
          kind: "card",
          id: "C3",
          title: "refining 的卡",
          version: null,
          state: "refining",
          assignment: undefined,
        },
        {
          kind: "card",
          id: "C2",
          title: "exploring 的卡",
          version: { kind: "product" },
          state: "exploring",
          assignment: undefined,
        },
      ]);
    });
  });

  describe("which one of the two", () => {
    it("lists a developing card with no open task only as ready to confirm", () => {
      const ended = card("developing");
      task(ended, "done");
      task(ended, "dropped");
      const empty = card("developing");
      expect(attention()).toEqual([`${ended} canValidate`, `${empty} canValidate`]);
      expect(active()).toEqual([]);
    });

    it("leaves out the tasks of cards that are postponed or back in discussion", () => {
      const cards = [card("pool"), card("ready"), card("discussing")];
      for (const id of cards) {
        task(id, "doing", agent);
        task(id, "verifying");
        task(id, "verifying", subagent);
        task(id, "verifying", passed);
      }
      expect(attention()).toEqual([]);
      expect(active()).toEqual([cards[2]]);
    });

    it("leaves out versions nobody checks, released ones, and cards that wait to be picked", () => {
      const open = version();
      card("done", { version: open });
      const released = version({ ...passed, ...verified });
      card("done", { version: released });
      releaseVersion(db, released, "0.1.0");
      set("versions", released, passed);
      card("pool");
      card("ready");
      card("dropped");
      expect(listOverview(ctx)).toEqual({ attention: [], active: [] });
      expect(countAttention(ctx)).toBe(0);
    });

    it("never lists one in both", () => {
      const marks = [{}, agent, subagent, byHand, failed, passed];
      for (const mark of marks) {
        version(mark);
        version({ ...mark, ...verified });
        card("validating", mark);
      }
      const developing = card("developing");
      for (const mark of marks) {
        for (const state of ["doing", "verifying"] as const) task(developing, state, mark);
      }
      for (const state of ["pool", "refining", "ready", "exploring", "discussing"] as const) {
        const id = card(state);
        for (const mark of [{}, agent, passed]) task(id, "verifying", mark);
      }
      const ended = card("developing");
      task(ended, "done");
      card("inbox");
      const overview = listOverview(ctx);
      const ids = overview.attention.flatMap((row) => (row.kind === "inbox" ? [] : [row.id]));
      const both = [...ids, ...overview.active.map((row) => row.id)];
      expect(both).toHaveLength(new Set(both).size);
      // 开发中的卡片下: 需要留意 4 个; 正在处理是实现中的 6 个和 agent、子 agent 在核的 2 个
      expect(ids.filter((id) => id.startsWith("T"))).toHaveLength(4);
      expect(overview.active.filter((row) => row.kind === "task")).toHaveLength(8);
    });
  });

  describe("focus and broken files", () => {
    /** 返回读两块的内容时坏在哪个文件, 都读得出来是 undefined */
    const brokenFile = () => {
      try {
        listOverview(ctx);
      } catch (error) {
        if (error instanceof JsonFileError) return error.file;
        throw error;
      }
    };

    beforeEach(() => {
      version(failed, "目标一");
      version(agent, "目标二");
      version(passed, "目标三");
      for (const id of ["V1", "V2"]) {
        const c = card("developing", { version: id });
        task(c, "verifying");
        task(c, "doing");
      }
      card("validating");
      card("inbox");
      card("exploring", { type: "spike", product_bound: 1 });
      card("refining");
    });

    it("hides a version out of focus with its cards and tasks, and keeps what is in none", () => {
      expect(attention()).toEqual([
        "V1 user failed",
        "V3 user passed",
        "T1 needsCheck",
        "T3 needsCheck",
        "C3 needsCheck",
        "inbox 1",
      ]);
      expect(active()).toEqual(["V2", "C1", "T2", "C2", "T4", "C6", "C5"]);
      expect(countAttention(ctx)).toBe(6);

      changeFocus(ctx, "V1", false);
      expect(attention()).toEqual(["V3 user passed", "T3 needsCheck", "C3 needsCheck", "inbox 1"]);
      expect(active()).toEqual(["V2", "C2", "T4", "C6", "C5"]);
      expect(countAttention(ctx)).toBe(4);

      changeFocus(ctx, "V2", false);
      expect(attention()).toEqual(["V3 user passed", "C3 needsCheck", "inbox 1"]);
      expect(active()).toEqual(["C6", "C5"]);
      expect(countAttention(ctx)).toBe(3);
    });

    it("still counts when a file is broken, and names it when the rows are read", () => {
      const files = [
        cardPaths(fake.root, "C3").json,
        cardPaths(fake.root, "C5").json,
        taskPaths(fake.root, "C1", "T1").json,
        versionPaths(fake.root, "V1").json,
        versionPaths(fake.root, "V2").json,
      ];
      for (const file of files) {
        const good = readFileSync(file, "utf8");
        writeFileSync(file, "{");
        expect(countAttention(ctx)).toBe(6);
        expect(brokenFile()).toBe(file);
        writeFileSync(file, good);
      }
      expect(brokenFile()).toBeUndefined();
    });
  });
});
