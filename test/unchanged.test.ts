import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  changeCardAcceptance,
  changeCardMaterials,
  delayCard,
  finishCard,
  listCardAcceptance,
  listCardMaterials,
  setCard,
} from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { commitBackTask, dropTask, prepareBackTask } from "../src/services/tasks.ts";
import {
  editIfUnchanged,
  editItemIfUnchanged,
  runIfUnchanged,
  type Seen,
  seenOf,
} from "../src/services/unchanged.ts";
import {
  assignVersion,
  commitRelease,
  deleteVersion,
  mergeVersion,
  prepareRelease,
  unverifyVersion,
  verifyVersion,
} from "../src/services/versions.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { type HistoryKind, listHistory } from "../src/store/db/history.ts";
import { NotFoundError } from "../src/store/db/ids.ts";
import { cairnPaths, cardPaths, versionPaths } from "../src/store/paths.ts";
import { type Card, readCard, writeCard } from "../src/store/schemas/card.ts";
import { readGates, writeGates } from "../src/store/schemas/gates.ts";
import { readVersion, type Version, writeVersion } from "../src/store/schemas/version.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { refusalOf } from "./utils/refused.ts";
import { failed } from "./utils/result.ts";

// 先比对: 标题前的编号是验收条目的序号; "别处" 都是跑真的 cairn 命令改的

/** 过一遍 JSON, 和内容从浏览器带回来时一样 */
function fromPage<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

describe("run or edit only when unchanged", () => {
  let fakeProject: FakeProject;
  let root: string;
  let db: Db;
  let ctx: Ctx;
  let card: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    db = openDb(cairnPaths(root).db);
    ctx = { db, root, home: fakeProject.base };
    card = createCard(db, root, { type: "story", title: "登录页改版" });
    setState("cards", card, "developing");
  });

  afterEach(() => {
    db.close();
    fakeProject.cleanup();
  });

  const setState = (table: "cards" | "tasks", id: string, state: string) =>
    db.prepare(`UPDATE ${table} SET state = ? WHERE id = ?`).run(state, id);

  /** 在别处跑一条命令, 没成功就停 */
  const elsewhere = async (...args: string[]) => {
    const run = await cairn(root, ...args);
    expect({ stderr: run.stderr, status: run.status }).toEqual({ stderr: "", status: 0 });
  };

  /** 页面打开时看到的样子 */
  const look = (kind: HistoryKind, id: string) => fromPage(seenOf(ctx, kind, id));

  /** 列出状态历史里每一条变成了什么 */
  const states = (kind: HistoryKind, id: string) =>
    listHistory(db, kind, id).map((row) => row.to_state);

  const newTask = (state: string) => {
    const id = createTask(db, root, { cardId: card, title: "表单" }, "en");
    setState("tasks", id, state);
    return id;
  };

  describe("moving a state", () => {
    const finish = (seen: Seen) =>
      runIfUnchanged(ctx, "card", card, seen, () => finishCard(ctx, card, { message: "都对" }));

    it("1. nothing changed: runs and returns the result", async () => {
      await elsewhere("card", "validate", card);
      expect(finish(look("card", card))).toEqual({
        kind: "done",
        value: { move: { id: card, from: "validating", to: "done" }, sealed: false },
      });
      expect(seenOf(ctx, "card", card).state).toBe("done");
      expect(states("card", card)).toEqual(["validating", "done"]);
    });

    it("2. the state changed and it can still be done: not run, runs when confirmed again", async () => {
      const task = newTask("verifying");
      const redo = (seen: Seen) =>
        runIfUnchanged(ctx, "task", task, seen, () =>
          commitBackTask(ctx, prepareBackTask(ctx, task, "todo").row, "todo", "重做"),
        );
      const seen = look("task", task);
      await elsewhere("task", "back", task, "--to", "doing", "-m", "漏了一处");
      const now = seenOf(ctx, "task", task);
      expect(now.state).toBe("doing");

      expect(redo(seen)).toEqual({ kind: "changed", now });
      expect(seenOf(ctx, "task", task)).toEqual(now);

      expect(redo(fromPage(now))).toEqual({
        kind: "done",
        value: { move: { id: task, from: "doing", to: "todo" }, started: [] },
      });
      expect(states("task", task)).toEqual(["doing", "todo"]);
    });

    it("3. the state changed and it can no longer be done: not run, returns the current state", async () => {
      await elsewhere("card", "validate", card);
      const seen = look("card", card);
      await elsewhere("card", "back", card, "--to", "developing", "-m", "还有问题");
      const now = seenOf(ctx, "card", card);
      expect(now.state).toBe("developing");

      expect(finish(seen)).toEqual({ kind: "changed", now });
      expect(seenOf(ctx, "card", card)).toEqual(now);

      expect(refusalOf(() => finish(fromPage(now)))).toEqual({
        refusal: { kind: "validateCardFirst", card },
        message: t("common.refusalFact.validateCardFirst", { card }),
      });
      expect(seenOf(ctx, "card", card)).toEqual(now);
      expect(states("card", card)).toEqual(["validating", "developing"]);
    });

    it("4. sent back and handed in again, the state has the same name: not run", async () => {
      await elsewhere("card", "validate", card);
      const seen = look("card", card);
      await elsewhere("card", "back", card, "--to", "developing", "-m", "还有问题");
      await elsewhere("card", "validate", card);
      const now = seenOf(ctx, "card", card);
      expect(now).toEqual({ ...seen, historyId: now.historyId });

      expect(finish(seen)).toEqual({ kind: "changed", now });
      expect(states("card", card)).toEqual(["validating", "developing", "validating"]);
      expect(finish(fromPage(now)).kind).toBe("done");
    });

    it("5. only who is on it changed: not run", async () => {
      await elsewhere("card", "validate", card);
      const seen = look("card", card);
      await elsewhere("card", "assign", card, "agent");
      const now = seenOf(ctx, "card", card);
      expect(now).toEqual({
        ...seen,
        assignment: { assignee: "agent", result: null, worktree: null },
      });

      expect(finish(seen)).toEqual({ kind: "changed", now });
      expect(states("card", card)).toEqual(["validating"]);
      expect(finish(fromPage(now)).kind).toBe("done");
    });

    it("5. only the check result or the worktree changed: not run", async () => {
      const task = newTask("verifying");
      const drop = (seen: Seen) =>
        runIfUnchanged(ctx, "task", task, seen, () => dropTask(ctx, task, "不做了"));

      await elsewhere("task", "assign", task, "user");
      const waiting = look("task", task);
      await elsewhere("task", "assign", task, "user", "--passed");
      const passed = seenOf(ctx, "task", task);
      expect(passed.assignment).toEqual({ assignee: "user", result: "passed", worktree: null });
      expect(drop(waiting)).toEqual({ kind: "changed", now: passed });

      await elsewhere("task", "assign", task, "agent");
      const here = look("task", task);
      await elsewhere("task", "assign", task, "agent", "--worktree", "/w/t1");
      const inWorktree = seenOf(ctx, "task", task);
      expect(inWorktree.assignment).toEqual({
        assignee: "agent",
        result: null,
        worktree: "/w/t1",
      });
      expect(drop(here)).toEqual({ kind: "changed", now: inWorktree });
      expect(states("task", task)).toEqual([]);
    });

    it("5. the card was delayed, so its task got a flag: not run, the flag alone is enough", async () => {
      const task = newTask("doing");
      const seen = look("task", task);
      await elsewhere("card", "delay", card, "-m", "先做别的");
      const now = seenOf(ctx, "task", task);
      expect(now).toEqual({ ...seen, flags: ["delayed"], cardState: "ready" });

      const drop = (page: Seen) =>
        runIfUnchanged(ctx, "task", task, page, () => dropTask(ctx, task, "不做了"));
      for (const page of [seen, { ...now, flags: [] }]) {
        expect(drop(page)).toEqual({ kind: "changed", now });
      }
      expect(seenOf(ctx, "task", task)).toEqual(now);
      expect(drop(fromPage(now)).kind).toBe("done");
    });

    it("a task under the card started, was marked, was checked, was added or removed: the card is not moved", async () => {
      const task = newTask("todo");
      const delay = (seen: Seen) =>
        runIfUnchanged(ctx, "card", card, seen, () => delayCard(ctx, card, "先做别的"));
      const changes = [
        ["task", "start", task],
        ["task", "assign", task, "subagent"],
        ["task", "assign", task, "subagent", "--worktree", "/w/t1"],
        ["task", "verify", task],
        ["task", "assign", task, "user"],
        ["task", "assign", task, "user", "--failed"],
        ["task", "add", card, "新加的"],
        ["task", "rm", "T2"],
      ];
      for (const change of changes) {
        const seen = look("card", card);
        await elsewhere(...change);
        const now = seenOf(ctx, "card", card);
        expect(now).toEqual({ ...seen, tasks: now.tasks });
        expect(delay(seen)).toEqual({ kind: "changed", now });
      }
      const now = seenOf(ctx, "card", card);
      expect(now.tasks).toEqual([
        {
          id: task,
          state: "verifying",
          assignment: { assignee: "user", result: "failed", worktree: null },
        },
      ]);
      expect(states("card", card)).toEqual([]);
      expect(delay(fromPage(now)).kind).toBe("done");
    });

    it("a task of another card changed: the card is moved", async () => {
      newTask("done");
      await elsewhere("card", "validate", card);
      const other = createCard(db, root, { type: "story", title: "别的" });
      setState("cards", other, "developing");
      const id = createTask(db, root, { cardId: other, title: "别的" }, "en");
      const seen = look("card", card);
      await elsewhere("task", "start", id);
      expect(finish(seen).kind).toBe("done");
    });

    describe("what is around a task", () => {
      /** 把 Task 退回待开始, 照 seen 比对 */
      const redo = (task: string, seen: Seen) =>
        runIfUnchanged(ctx, "task", task, seen, () =>
          commitBackTask(ctx, prepareBackTask(ctx, task, "todo").row, "todo", "重做"),
        );

      it("its card went on, it got another open blocker, or a task or card depending on it started: not run", async () => {
        const task = newTask("doing");
        const dependent = newTask("todo");
        const blocker = newTask("todo");
        await elsewhere("task", "block", dependent, "--by", task);
        const other = createCard(db, root, { type: "story", title: "别的" });
        createTask(db, root, { cardId: other, title: "别的" }, "en");
        setState("cards", other, "discussing");
        await elsewhere("card", "block", other, "--by", task);

        /** 改了以后, 照旧样子不执行, 除了 change 里的都没变 */
        const refused = (seen: Seen, change: Partial<Seen>) => {
          const now = seenOf(ctx, "task", task);
          expect(now).toEqual({ ...seen, ...change });
          expect(redo(task, seen)).toEqual({ kind: "changed", now });
          expect(seenOf(ctx, "task", task)).toEqual(now);
        };

        let seen = look("task", task);
        expect(seen).toMatchObject({
          cardState: "developing",
          blockedBy: [],
          startedDependents: [],
        });
        await elsewhere("task", "block", task, "--by", blocker);
        refused(seen, { blockedBy: [blocker] });

        // 依赖它的要开始, 先让它完成
        setState("tasks", task, "done");
        seen = look("task", task);
        await elsewhere("task", "start", dependent);
        refused(seen, { startedDependents: [dependent] });

        seen = look("task", task);
        await elsewhere("card", "dev", other);
        refused(seen, { startedDependents: [dependent, other] });

        for (const id of [dependent, blocker]) setState("tasks", id, "done");
        seen = look("task", task);
        await elsewhere("card", "validate", card);
        refused(seen, { cardState: "validating" });
        expect(states("task", task)).toEqual([]);

        await elsewhere("card", "back", card, "--to", "developing", "-m", "还有问题");
        expect(redo(task, look("task", task)).kind).toBe("done");
      });

      it("a started dependent went on, one that has not started was added, or an open blocker went on: runs", async () => {
        const task = newTask("doing");
        const dependent = newTask("doing");
        const blocker = newTask("doing");
        await elsewhere("task", "block", dependent, "--by", task);
        await elsewhere("task", "block", task, "--by", blocker);
        const seen = look("task", task);
        await elsewhere("task", "verify", dependent);
        await elsewhere("task", "verify", blocker);
        await elsewhere("task", "add", card, "还没开工的", "-b", task);
        expect(redo(task, seen)).toEqual({
          kind: "done",
          value: {
            move: { id: task, from: "doing", to: "todo" },
            started: [{ id: dependent, state: "verifying" }],
          },
        });
      });
    });

    it("only a card carries its tasks, only a task what is around it, only a version its content", () => {
      const task = newTask("todo");
      const { id: version } = createVersion(db, root, { type: "y", gates: [] });
      const own = ["state", "flags", "assignment", "historyId"];
      expect(seenOf(ctx, "card", card).tasks).toEqual([
        { id: task, state: "todo", assignment: null },
      ]);
      expect(Object.keys(seenOf(ctx, "card", card))).toEqual([...own, "tasks"]);
      expect(Object.keys(seenOf(ctx, "task", task))).toEqual([
        ...own,
        "cardState",
        "blockedBy",
        "startedDependents",
      ]);
      const content = [...own, "goal", "criteria", "cards"];
      expect(Object.keys(seenOf(ctx, "version", version))).toEqual(content);
      verifyVersion(ctx, version);
      expect(Object.keys(seenOf(ctx, "version", version))).toEqual([
        ...content,
        "number",
        "firstRelease",
        "uncheckedGates",
        "build",
        "tag",
      ]);
      commitRelease(ctx, prepareRelease(ctx, version), { message: "能登录了" });
      expect(Object.keys(seenOf(ctx, "version", version))).toEqual(content);
    });

    it("6. run from the page, then from the command line: refused with the current state, one history row", async () => {
      await elsewhere("card", "validate", card);
      expect(finish(look("card", card)).kind).toBe("done");
      const finished = { id: card, state: "done", allowed: "validating" };
      expect(await cairn(root, "card", "done", card, "-m", "都对")).toEqual(
        failed(t("card.cannot.finish", finished)),
      );
      expect(states("card", card)).toEqual(["validating", "done"]);
    });

    it("6. run from the command line, then from the page: not run, one history row", async () => {
      await elsewhere("card", "validate", card);
      const seen = look("card", card);
      await elsewhere("card", "done", card, "-m", "都对");
      const now = seenOf(ctx, "card", card);
      expect(now.state).toBe("done");

      expect(finish(seen)).toEqual({ kind: "changed", now });
      const finished = { id: card, state: "done", allowed: "validating" };
      expect(() => finish(fromPage(now))).toThrow(new Error(t("card.cannot.finish", finished)));
      expect(states("card", card)).toEqual(["validating", "done"]);
    });

    it("works out the state of a version from when it was verified and released", async () => {
      const { id } = createVersion(db, root, { type: "y", gates: [] });
      const release = (seen: Seen) =>
        runIfUnchanged(ctx, "version", id, seen, () =>
          commitRelease(ctx, prepareRelease(ctx, id), { message: "能登录了" }),
        );
      const open = look("version", id);
      expect(open).toEqual({
        state: "open",
        flags: [],
        assignment: null,
        historyId: null,
        goal: null,
        criteria: [],
        cards: [],
      });

      await elsewhere("version", "verify", id);
      const verified = seenOf(ctx, "version", id);
      expect(verified).toEqual({
        ...open,
        state: "verified",
        historyId: verified.historyId,
        number: "0.1.0",
        firstRelease: true,
        uncheckedGates: [],
        build: null,
        tag: null,
      });
      expect(release(open)).toEqual({ kind: "changed", now: verified });
      expect(states("version", id)).toEqual(["verified"]);

      expect(release(fromPage(verified)).kind).toBe("done");
      expect(seenOf(ctx, "version", id).state).toBe("released");
      expect(states("version", id)).toEqual(["verified", "released"]);
    });

    describe("what a version holds", () => {
      let version: string;

      beforeEach(() => {
        version = createVersion(db, root, {
          type: "y",
          goal: "能登录",
          gates: ["手动回归", "提审"],
        }).id;
        putIn(card, "done");
      });

      /** 把卡片放进版本, 定好状态 */
      const putIn = (id: string, state: string) => {
        db.prepare("UPDATE cards SET version = ? WHERE id = ?").run(version, id);
        setState("cards", id, state);
      };

      /** 直接改 gates.json 里一项的勾选 */
      const check = (no: number, checked: boolean) => {
        const { gates } = versionPaths(root, version);
        writeGates(
          gates,
          readGates(gates).map((gate, i) => (i === no - 1 ? { ...gate, check: checked } : gate)),
        );
      };

      /** 推进版本的每一种操作 */
      const moves: Record<string, () => unknown> = {
        assign: () => assignVersion(ctx, version, { assignee: "user", result: "passed" }),
        verify: () => verifyVersion(ctx, version),
        unverify: () => unverifyVersion(ctx, version),
        release: () => commitRelease(ctx, prepareRelease(ctx, version), { message: "能登录了" }),
        merge: () =>
          mergeVersion(ctx, version, createVersion(db, root, { type: "y", gates: [] }).id),
        remove: () => deleteVersion(ctx, version),
      };

      /** 只有 change 里的变了: 哪种推进都不执行, 什么都没写 */
      const refused = (seen: Seen, change: Partial<Seen>) => {
        const now = seenOf(ctx, "version", version);
        expect(now).toEqual({ ...seen, ...change });
        for (const move of Object.values(moves)) {
          expect(runIfUnchanged(ctx, "version", version, seen, move)).toEqual({
            kind: "changed",
            now,
          });
        }
        expect(seenOf(ctx, "version", version)).toEqual(now);
      };

      /** 没确认、已确认的都要拦下的: 改什么, 改了以后哪几样变了 */
      const changes: [string, () => unknown, Partial<Seen>][] = [
        ["the goal", () => setGoal("能登录和注册"), { goal: "能登录和注册" }],
        ["the goal, cleared", () => setGoal(undefined), { goal: null }],
        [
          "the criteria",
          () => setCriteria(["能登录", { tag: "指标", text: "打开率" }]),
          { criteria: ["能登录", { tag: "指标", text: "打开率" }] },
        ],
        [
          "one more card",
          () => putIn(createCard(db, root, { type: "bug", title: "新加的" }), "done"),
          {
            cards: [
              { id: "C1", state: "done" },
              { id: "C2", state: "done" },
            ],
          },
        ],
        [
          "the state of a card",
          () => setState("cards", card, "dropped"),
          { cards: [{ id: "C1", state: "dropped" }] },
        ],
      ];

      /** 直接改 version.json: 已确认的命令会拒绝, 文件还是改得了 */
      const rewrite = (change: Partial<Version>) => {
        const { json } = versionPaths(root, version);
        writeVersion(json, { ...readVersion(json), ...change });
      };
      const setGoal = (goal: string | undefined) => rewrite({ goal });
      const setCriteria = (criteria: Version["criteria"]) => rewrite({ criteria });

      describe.each(["open", "verified"] as const)("%s", (state) => {
        beforeEach(() => {
          if (state === "verified") verifyVersion(ctx, version);
        });

        it.each(changes)("%s changed: no move runs", (_, change, expected) => {
          const seen = look("version", version);
          change();
          refused(seen, expected);
        });
      });

      describe("verified", () => {
        beforeEach(async () => {
          check(1, true);
          await elsewhere("version", "verify", version);
        });

        it("another version was released, so the number changed: no move runs", () => {
          const other = createVersion(db, root, { type: "y", gates: [] }).id;
          verifyVersion(ctx, other);
          const seen = look("version", version);
          expect(seen.number).toBe("0.1.0");
          commitRelease(ctx, prepareRelease(ctx, other), { message: "能登录了" });
          refused(seen, { number: "0.2.0", firstRelease: false });
        });

        it("a gate was unchecked: no move runs", () => {
          const seen = look("version", version);
          expect(seen.uncheckedGates).toEqual(["提审"]);
          check(1, false);
          refused(seen, { uncheckedGates: ["手动回归", "提审"] });
        });

        it("the build or the tag was filled, changed or cleared: no move runs", async () => {
          for (const [option, key] of [
            ["--build", "build"],
            ["--tag", "tag"],
          ] as const) {
            for (const value of ["7", "8", ""]) {
              const seen = look("version", version);
              await elsewhere("version", "set", version, option, value);
              refused(seen, { [key]: value === "" ? null : value });
            }
          }
        });

        it("another version was the first one released, without moving the number: no move runs", () => {
          const other = createVersion(db, root, { type: "z", gates: [] }).id;
          verifyVersion(ctx, other);
          const seen = look("version", version);
          commitRelease(ctx, prepareRelease(ctx, other), { message: "能登录了" });
          refused(seen, { firstRelease: false });
        });

        it("a later version was released without moving the number, or a checked gate was renamed: runs", async () => {
          await elsewhere("version", "set", version, "-t", "x");
          const [first, other] = [1, 2].map(() => {
            const { id } = createVersion(db, root, { type: "y", gates: [] });
            verifyVersion(ctx, id);
            return id;
          }) as [string, string];
          commitRelease(ctx, prepareRelease(ctx, first), { message: "先发的" });
          const seen = look("version", version);
          commitRelease(ctx, prepareRelease(ctx, other), { message: "能登录了" });
          await elsewhere("version", "gate", "modify", version, "1", "回归");
          expect(runIfUnchanged(ctx, "version", version, seen, moves.release).kind).toBe("done");
        });
      });

      it("open: the number, the gates, the build and the tag do not matter yet", async () => {
        const other = createVersion(db, root, { type: "y", gates: [] }).id;
        verifyVersion(ctx, other);
        const seen = look("version", version);
        commitRelease(ctx, prepareRelease(ctx, other), { message: "能登录了" });
        check(1, true);
        await elsewhere("version", "set", version, "--build", "7", "--tag", "v1");
        expect(runIfUnchanged(ctx, "version", version, seen, moves.verify)).toEqual({
          kind: "done",
          value: { id: version, changed: true },
        });
      });

      it("nothing changed: every move runs, with or without a goal and criteria, through JSON", () => {
        for (const change of [{}, { goal: undefined }, { criteria: ["能登录"] }]) {
          rewrite(change);
          const run = (move: string) =>
            runIfUnchanged(ctx, "version", version, look("version", version), moves[move]).kind;
          expect([run("assign"), run("verify"), run("unverify")]).toEqual(["done", "done", "done"]);
        }
        verifyVersion(ctx, version);
        const page = look("version", version);
        expect(runIfUnchanged(ctx, "version", version, page, moves.release).kind).toBe("done");
        expect(seenOf(ctx, "version", version).state).toBe("released");
      });

      it("nothing changed: merges, and removes one without cards", () => {
        const from = createVersion(db, root, { type: "y", gates: [] }).id;
        const merged = runIfUnchanged(ctx, "version", from, look("version", from), () =>
          mergeVersion(ctx, from, version),
        );
        expect(merged.kind).toBe("done");
        const empty = createVersion(db, root, { type: "z", gates: [] }).id;
        expect(
          runIfUnchanged(ctx, "version", empty, look("version", empty), () =>
            deleteVersion(ctx, empty),
          ),
        ).toEqual({ kind: "done", value: empty });
      });
    });

    it("throws what run throws and rolls back what run wrote", async () => {
      await elsewhere("card", "validate", card);
      const seen = look("card", card);
      const stop = new Error("stop");
      expect(() =>
        runIfUnchanged(ctx, "card", card, seen, () => {
          finishCard(ctx, card, { message: "都对" });
          throw stop;
        }),
      ).toThrow(stop);
      expect(seenOf(ctx, "card", card)).toEqual(seen);
    });

    it("holds the write lock before run writes anything", () => {
      const other = openDb(cairnPaths(root).db);
      other.pragma("busy_timeout = 0");
      try {
        runIfUnchanged(ctx, "card", card, look("card", card), () => {
          expect(() => other.prepare("UPDATE cards SET locked = 1").run()).toThrow(
            "database is locked",
          );
        });
      } finally {
        other.close();
      }
    });

    it("throws when the object does not exist", () => {
      const seen = look("card", card);
      const run = (kind: HistoryKind, id: string) => () =>
        runIfUnchanged(ctx, kind, id, seen, () => "ran");
      expect(run("card", "C9")).toThrow(
        new NotFoundError("C9", t("common.store.cardNotFound", { id: "C9" })),
      );
      expect(run("task", "T9")).toThrow(
        new NotFoundError("T9", t("common.store.taskNotFound", { id: "T9" })),
      );
      expect(run("version", "V9")).toThrow(
        new NotFoundError("V9", t("version.notFound", { number: "V9" })),
      );
    });
  });

  describe("editing content", () => {
    const a = { source: "https://a", description: "原型" };
    const b = { source: "https://b", tag: "规范" };
    const added = { source: "https://new" };

    const cardJson = () => readCard(cardPaths(root, card).json);
    const materials = () => listCardMaterials(ctx, card).items;

    beforeEach(() => {
      const full: Card = {
        title: "登录页改版",
        description: "支持手机号登录",
        materials: [a, b],
        acceptance: ["能登录", { tag: "边界", text: "号码写错有提示" }],
      };
      writeCard(cardPaths(root, card).json, full);
    });

    /** 在别处把一条资料加到最前面 */
    const addInFront = async () => {
      await elsewhere("card", "material", "add", card, added.source);
      await elsewhere("card", "material", "mv", card, "3", "--to", "1");
    };

    it("7. a material was added elsewhere: not written, then written on top of the latest list", async () => {
      const swap = (seen: ReturnType<typeof materials>) =>
        editIfUnchanged(materials, seen, () =>
          changeCardMaterials(ctx, card, { kind: "mv", no: "2", to: 1 }),
        );
      const seen = fromPage(materials());
      await elsewhere("card", "material", "add", card, added.source);

      expect(swap(seen)).toEqual({ kind: "changed", now: [a, b, added] });
      expect(cardJson().materials).toEqual([a, b, added]);

      expect(swap(fromPage(materials()))).toEqual({
        kind: "done",
        value: { owner: card, items: [b, a, added] },
      });
      expect(cardJson().materials).toEqual([b, a, added]);
    });

    it("8. the title changed elsewhere while editing the description: written, the new title stays", async () => {
      const describeCard = (seen: string | undefined, description: string) =>
        editIfUnchanged(
          () => cardJson().description,
          seen,
          () => setCard(ctx, card, { description }).id,
        );
      const seen = cardJson().description;
      await elsewhere("card", "set", card, "-n", "登录页");

      expect(describeCard(seen, "支持邮箱登录")).toEqual({ kind: "done", value: card });
      expect(cardJson()).toMatchObject({ title: "登录页", description: "支持邮箱登录" });

      // 描述自己被改了就不写
      expect(describeCard(seen, "支持扫码登录")).toEqual({ kind: "changed", now: "支持邮箱登录" });
      expect(cardJson().description).toBe("支持邮箱登录");
    });

    it("9. one was added in front: not written, then edits the same material", async () => {
      const edit = (seen: ReturnType<typeof materials>) =>
        editItemIfUnchanged(materials, seen, fromPage(b), (no) =>
          changeCardMaterials(ctx, card, { kind: "modify", no: `${no}`, source: "https://b2" }),
        );
      const seen = fromPage(materials());
      await addInFront();

      expect(edit(seen)).toEqual({ kind: "changed", now: [added, a, b] });
      expect(cardJson().materials).toEqual([added, a, b]);

      expect(edit(fromPage(materials())).kind).toBe("done");
      expect(cardJson().materials).toEqual([added, a, { ...b, source: "https://b2" }]);
    });

    it("9. one was added in front: not written, then removes the same material", async () => {
      const remove = (seen: ReturnType<typeof materials>) =>
        editItemIfUnchanged(materials, seen, fromPage(a), (no) =>
          changeCardMaterials(ctx, card, { kind: "rm", no: `${no}` }),
        );
      const seen = fromPage(materials());
      await addInFront();

      expect(remove(seen)).toEqual({ kind: "changed", now: [added, a, b] });
      expect(cardJson().materials).toEqual([added, a, b]);

      expect(remove(fromPage(materials())).kind).toBe("done");
      expect(cardJson().materials).toEqual([added, b]);
    });

    it("9. it was removed elsewhere: not written, returns gone, also when confirmed again", async () => {
      const edit = (seen: ReturnType<typeof materials>) =>
        editItemIfUnchanged(materials, seen, fromPage(a), (no) =>
          changeCardMaterials(ctx, card, { kind: "modify", no: `${no}`, source: "https://a2" }),
        );
      const seen = fromPage(materials());
      await elsewhere("card", "material", "rm", card, "1");

      expect(edit(seen)).toEqual({ kind: "gone", now: [b] });
      expect(edit(fromPage(materials()))).toEqual({ kind: "gone", now: [b] });
      expect(cardJson().materials).toEqual([b]);
    });

    it("9. the same goes for a list of plain and tagged items", async () => {
      const acceptance = () => listCardAcceptance(ctx, card).items;
      const tagged = { tag: "边界", text: "号码写错有提示" };
      const remove = (seen: ReturnType<typeof acceptance>) =>
        editItemIfUnchanged(acceptance, seen, tagged, (no) =>
          changeCardAcceptance(ctx, card, { kind: "rm", no: `${no}` }),
        );
      const seen = fromPage(acceptance());
      await elsewhere("card", "acceptance", "rm", card, "1");

      expect(remove(seen)).toEqual({ kind: "changed", now: [tagged] });
      expect(remove(fromPage(acceptance())).kind).toBe("done");
      expect(cardJson().acceptance).toBeUndefined();
    });
  });
});
