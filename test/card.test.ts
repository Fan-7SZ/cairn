import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  type CardGaps,
  cardGaps,
  commitBackCard,
  commitPick,
  finishCardDirectly,
  prepareBackCard,
  prepareEditCard,
  preparePick,
} from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { type Refusal, RefusedError } from "../src/services/errors.ts";
import { createNewVersion } from "../src/services/versions.ts";
import { nextCheckRecord } from "../src/store/check-records.ts";
import { createCard, createEpic, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { openDb } from "../src/store/db/db.ts";
import { releaseVersion } from "../src/store/db/versions.ts";
import {
  cairnDataPaths,
  cairnPaths,
  cardPaths,
  taskPaths,
  versionPaths,
} from "../src/store/paths.ts";
import { readCard, writeCard } from "../src/store/schemas/card.ts";
import { readVersion } from "../src/store/schemas/version.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn, cairnInHome } from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { errorLine, failed, ok, success, successLine, warnLine } from "./utils/result.ts";

// card 命令: 原 pool 的流转、退弃删、关系, 加上合并后的 rm 和不带警告的 show

describe("card: transitions, exits, relations", () => {
  let fakeProject: FakeProject;
  let root: string;
  // 依赖、关联和拒绝的句子里说的是卡片
  const object = t("common.object.card");

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  /** 在库里直接摆好一张卡的状态, 绕过命令 */
  function card(type: "story" | "bug" | "debt" | "spike", state: string, extra = ""): string {
    const db = openDb(cairnPaths(root).db);
    const id = createCard(db, root, { type, title: `${type} ${state}` });
    db.prepare(`UPDATE cards SET state = '${state}' ${extra} WHERE id = '${id}'`).run();
    db.close();
    return id;
  }

  function query<T>(sql: string): T {
    const db = openDb(cairnPaths(root).db);
    try {
      return db.prepare(sql).get() as T;
    } finally {
      db.close();
    }
  }

  /** 查出全部行 */
  function rows<T>(sql: string): T[] {
    const db = openDb(cairnPaths(root).db);
    try {
      return db.prepare(sql).all() as T[];
    } finally {
      db.close();
    }
  }

  /** 在库里直接加一条依赖, 绕过命令, 摆测试要的状态 */
  function seedBlock(blocked: string, by: string): void {
    const db = openDb(cairnPaths(root).db);
    addBlock(db, blocked, by);
    db.close();
  }

  async function run(...args: string[]) {
    return await cairn(root, "card", ...args);
  }

  /** 卡片换状态后打的 Success 行, 不带换行; note 是后面括号里的说明 */
  function moved(id: string, from: string, to: string, note?: string): string {
    const text = t("card.moved", { id, from, to });
    return successLine(note === undefined ? text : `${text} ${note}`);
  }

  /** V1 已发布成 0.1.0, V2 没发布 */
  function versions(): void {
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "y", "首版");
    createNewVersion({ db, root, home: fakeProject.base }, "y", "二版");
    releaseVersion(db, "V1", "0.1.0");
    db.close();
  }

  /** 取出用例层拒绝的种类和数据 */
  function refusalOf(fn: () => unknown): Refusal {
    try {
      fn();
    } catch (error) {
      if (error instanceof RefusedError) return error.refusal;
      throw error;
    }
    throw new Error("没有拒绝");
  }

  /** show 输出里某一节 (标题行之后、以 │ 开头的行); 没有这一节是 [] */
  function section(stdout: string, title: string): string[] {
    const lines = stdout.split("\n");
    const start = lines.indexOf(title);
    if (start === -1) return [];
    const end = lines.findIndex((line, i) => i > start && !line.startsWith("│"));
    return lines.slice(start + 1, end);
  }

  /** 挡着它的, 按加入先后 */
  function blockersOf(id: string): string[] {
    return rows<{ blocker_id: string }>(
      `SELECT blocker_id FROM blocks WHERE blocked_id = '${id}' ORDER BY rowid`,
    ).map((r) => r.blocker_id);
  }

  /** 在卡片下按顺序摆好几个 Task, 状态照给的, 标题就是状态 */
  function tasksOf(cardId: string, states: string[]): string[] {
    const db = openDb(cairnPaths(root).db);
    const ids = states.map((s) => {
      const id = createTask(db, root, { cardId, title: s }, "en");
      db.prepare(`UPDATE tasks SET state = '${s}' WHERE id = '${id}'`).run();
      return id;
    });
    db.close();
    return ids;
  }

  /** 开库调一次用例, 用完关掉 */
  function withCtx<T>(use: (ctx: Ctx) => T): T {
    const db = openDb(cairnPaths(root).db);
    try {
      return use({ db, root, home: fakeProject.base });
    } finally {
      db.close();
    }
  }

  /** 按给的顺序查出 Task 的状态 */
  function statesOf(ids: string[]): string[] {
    return ids.map(
      (id) => query<{ state: string }>(`SELECT state FROM tasks WHERE id = '${id}'`).state,
    );
  }

  /** 全部标记, 按对象编号排 */
  function flags(): [string, string][] {
    return rows<{ object_id: string; flag: string }>("SELECT object_id, flag FROM flags")
      .map((r): [string, string] => [r.object_id, r.flag])
      .sort(([a], [b]) => Number(a.slice(1)) - Number(b.slice(1)));
  }

  /** task show 的标题行 */
  async function head(id: string): Promise<string> {
    return (await cairn(root, "task", "show", id)).stdout.split("\n")[0] ?? "";
  }

  it("refine and ready walk pool → refining → ready; spikes skip both", async () => {
    const c = card("story", "pool");
    expect((await run("refine", c)).stdout).toBe(`${moved(c, "pool", "refining")}\n`);
    expect((await run("ready", c)).stdout).toBe(`${moved(c, "refining", "ready")}\n`);
    expect(
      query<{ n: number }>(`SELECT count(*) AS n FROM history WHERE object_id = '${c}'`).n,
    ).toBe(2);
    const s = card("spike", "pool");
    expect((await run("refine", s)).stderr).toBe(
      `${errorLine(t("common.refusal.spikeUsePick", { card: s, step: "refining" }))}\n`,
    );
    expect((await run("ready", s)).stderr).toBe(
      `${errorLine(t("common.refusal.spikeUsePick", { card: s, step: "ready" }))}\n`,
    );
    expect(query<{ state: string }>(`SELECT state FROM cards WHERE id = '${s}'`).state).toBe(
      "pool",
    );
    expect((await run("ready", c)).stderr).toBe(
      `${errorLine(t("card.cannot.ready", { id: c, state: "ready", allowed: "refining" }))}\n`,
    );
  }, 30_000);

  // cairn() 不算 agent (utils/cli.ts): 没有终端也能跑 deny 档的命令, 只有要提问的地方问不了; agent 被拒在 permissions-check.test.ts
  it("a non-agent runs user-only commands without a terminal; pick without -i or --product is refused because it cannot ask", async () => {
    const c = card("story", "ready");
    expect((await run("pick", c)).stderr).toBe(`${errorLine(t("card.pickNeedsTarget"))}\n`);
    const v = card("story", "validating");
    expect((await run("done", v, "-m", "过了")).stdout).toBe(`${moved(v, "validating", "done")}\n`);
    // 开发中的不能直接完成, 要先进确认中
    const d = card("story", "developing");
    expect((await run("done", d, "-m", "过了")).stderr).toBe(
      `${errorLine(t("common.refusal.validateCardFirst", { card: d }))}\n`,
    );
  }, 30_000);

  // "待你过目" 去掉了: 没有 card ack 了
  it("card ack is gone: not in the help, and running it is an unknown command", async () => {
    expect((await run("--help")).stdout).not.toMatch(/\back\b/);
    expect((await cairn(root, "--help")).stdout).not.toMatch(/\back\b/);
    const c = card("story", "pool");
    const { stderr, status } = await run("ack", c);
    expect(status).toBe(1);
    expect(stderr).toBe("error: unknown command 'ack'\n(Did you mean back?)\n");
  });

  it("dev lists what is missing, then starts development once tasks have handoffs and blockers are done", async () => {
    const c = card("story", "discussing");
    const blocker = card("bug", "pool");
    expect(await run("dev", c)).toEqual(
      failed(`${t("card.cannotStartDevelopment", { id: c })}\n${t("card.noTasks")}`),
    );
    const db = openDb(cairnPaths(root).db);
    const taskId = createTask(db, root, { cardId: c, title: "t" }, "en");
    db.close();
    rmSync(taskPaths(root, c, taskId).handoff); // 模板是 createTask 建的, 删掉它看 dev 的检查
    await run("block", c, "--by", blocker);
    expect(await run("dev", c)).toEqual(
      failed(
        [
          t("card.cannotStartDevelopment", { id: c }),
          t("card.noHandoff", { task: taskId }),
          t("card.blockedBy", { id: blocker }),
        ].join("\n"),
      ),
    );
    expect(query<{ state: string }>(`SELECT state FROM cards WHERE id = '${c}'`).state).toBe(
      "discussing",
    );
    writeFileSync(taskPaths(root, c, taskId).handoff, "# handoff\n");
    await run("unblock", c, "--by", blocker);
    const started = await run("dev", c);
    expect(started.status).toBe(0);
    expect(started.stdout.split("\n")[0]).toBe(moved(c, "discussing", "developing"));
    expect(started.stdout.split("\n")[1]).toBe(
      `│  ${taskId}  ${taskPaths(root, c, taskId).handoff}`,
    );
  }, 30_000);

  it("dev: a dropped blocker lets go, its open upstream does not take over", async () => {
    // c ← dropped ← upstream: 废弃即放行, 上游没结束也不挡 c
    const c = card("story", "discussing");
    const dropped = card("bug", "pool");
    const upstream = card("bug", "pool");
    const db = openDb(cairnPaths(root).db);
    createTask(db, root, { cardId: c, title: "t" }, "en");
    db.close();
    await run("block", c, "--by", dropped);
    await run("block", dropped, "--by", upstream);
    expect(await run("dev", c)).toEqual(
      failed(
        `${t("card.cannotStartDevelopment", { id: c })}\n${t("card.blockedBy", { id: dropped })}`,
      ),
    );
    const db2 = openDb(cairnPaths(root).db);
    db2.prepare(`UPDATE cards SET state = 'dropped' WHERE id = '${dropped}'`).run();
    db2.close();
    expect((await run("dev", c)).stdout.split("\n")[0]).toBe(moved(c, "discussing", "developing"));
  }, 30_000);

  it("validate needs every task finished, shows the evidence, and is idempotent", async () => {
    const c = card("story", "developing");
    const db = openDb(cairnPaths(root).db);
    const taskId = createTask(db, root, { cardId: c, title: "t" }, "en");
    db.close();
    expect((await run("validate", c)).stderr).toBe(
      `${errorLine(`${t("card.openTasks", { id: c })}\n${taskId} (todo)`)}\n`,
    );
    const db2 = openDb(cairnPaths(root).db);
    db2.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${taskId}'`).run();
    db2.close();
    writeCard(cardPaths(root, c).json, {
      title: "x",
      acceptance: ["看得到", { tag: "样例", text: "样例.md" }],
      materials: [
        { source: "https://a.b/c" },
        { source: "没有的.md", description: "第 2 节", tag: "讨论" },
      ],
    });
    // 原样显示: 相对路径不换算, 验收标准是 [tag] 内容, 资料是 [tag] 来源 描述
    const first = await run("validate", c);
    const evidence = [
      `${t("card.validation.tasks")} ${taskId} done`,
      t("card.show.section.acceptance"),
      "│  1. 看得到",
      "│  2. [样例] 样例.md",
      t("card.show.section.materials"),
      "│  https://a.b/c",
      "│  [讨论] 没有的.md 第 2 节",
      t("common.checkRecord", { path: nextCheckRecord(cardPaths(root, c).checks) }),
      t("card.validation.next", { id: c }),
      "",
    ];
    expect(first.stdout.split("\n")).toEqual([moved(c, "developing", "validating"), ...evidence]);
    const again = await run("validate", c);
    expect(again.stdout.split("\n")).toEqual([
      successLine(t("card.alreadyValidating", { id: c })),
      ...evidence,
    ]);
    expect(
      query<{ n: number }>(`SELECT count(*) AS n FROM history WHERE object_id = '${c}'`).n,
    ).toBe(1);
  }, 30_000);

  // 没有命令显示 confirmed_on, 只能查库
  it("done --build finishes the card and records the build it was confirmed on", async () => {
    const c = card("bug", "validating");
    expect(await run("done", c, "-m", "ok", "--build", "b12")).toEqual(
      success(t("card.moved", { id: c, from: "validating", to: "done" })),
    );
    expect(query(`SELECT state, confirmed_on FROM cards WHERE id = '${c}'`)).toEqual({
      state: "done",
      confirmed_on: "b12",
    });
  });

  it("done seals a product-bound spike", async () => {
    const s = card("spike", "exploring", ", product_bound = 1");
    expect(await run("done", s, "-m", "ok")).toEqual(
      success(
        `${t("card.moved", { id: s, from: "exploring", to: "done" })} ${t("card.moveNote.sealed")}`,
      ),
    );
    expect(query(`SELECT state, locked FROM cards WHERE id = '${s}'`)).toEqual({
      state: "done",
      locked: 1,
    });
  });

  describe("finishing a developing card directly", () => {
    const stored = (id: string) =>
      query(`SELECT state, locked, confirmed_on, assignee FROM cards WHERE id = '${id}'`);
    const historyOf = (id: string) =>
      rows(`SELECT from_state, to_state, message FROM history WHERE object_id = '${id}'`);
    const finish = (id: string) => withCtx((ctx) => finishCardDirectly(ctx, id, "不用确认"));

    it("goes from developing to done with one history row once every task has ended", () => {
      const c = card("story", "developing");
      tasksOf(c, ["done", "dropped"]);
      expect(finish(c.toLowerCase())).toEqual({ id: c, from: "developing", to: "done" });
      expect(stored(c)).toEqual({ state: "done", locked: 0, confirmed_on: null, assignee: null });
      expect(historyOf(c)).toEqual([
        { from_state: "developing", to_state: "done", message: "不用确认" },
      ]);
    });

    it("refuses while a task is open, in the same words as card validate", async () => {
      const c = card("story", "developing");
      const [, doing, todo] = tasksOf(c, ["done", "doing", "todo"]);
      const message = `${t("card.openTasks", { id: c })}\n${doing} (doing)\n${todo} (todo)`;
      expect(() => finish(c)).toThrow(new Error(message));
      expect(await run("validate", c)).toEqual(failed(message));
      expect(query(`SELECT state FROM cards WHERE id = '${c}'`)).toEqual({ state: "developing" });
      expect(historyOf(c)).toEqual([]);
    });

    it.each(["pool", "discussing", "validating", "done", "dropped"])(
      "refuses a card in %s",
      (state) => {
        const c = card("story", state);
        expect(() => finish(c)).toThrow(
          new Error(t("card.cannot.finish", { id: c, state, allowed: "developing" })),
        );
        expect(query(`SELECT state FROM cards WHERE id = '${c}'`)).toEqual({ state });
      },
    );

    it("refuses a locked card", () => {
      const c = card("story", "developing", ", locked = 1");
      expect(() => finish(c)).toThrow(new Error(t("card.locked", { id: c })));
    });
  });

  describe("what a card is missing", () => {
    const gaps = (id: string): CardGaps => withCtx((ctx) => cardGaps(ctx, id));
    const nothing: CardGaps = {
      dev: { noTasks: false, noHandoff: [], blockedBy: [] },
      validate: [],
      drop: [],
    };

    it("development: no tasks and every open blocker at once; a dropped task does not count", () => {
      const c = card("story", "discussing");
      const [task = ""] = tasksOf(c, ["dropped"]);
      rmSync(taskPaths(root, c, task).handoff);
      const other = card("story", "developing");
      const [blocker = ""] = tasksOf(other, ["doing"]);
      const ended = card("bug", "done");
      for (const by of [other, ended, blocker]) seedBlock(c, by);
      expect(gaps(c)).toEqual({
        ...nothing,
        dev: { noTasks: true, noHandoff: [], blockedBy: [other, blocker] },
      });
    });

    it("development: every task without a handoff and every open blocker at once", () => {
      const c = card("story", "discussing");
      const [first = "", second = "", third = ""] = tasksOf(c, ["todo", "todo", "todo"]);
      for (const task of [first, third]) rmSync(taskPaths(root, c, task).handoff);
      const blocker = card("bug", "pool");
      seedBlock(c, blocker);
      expect(existsSync(taskPaths(root, c, second).handoff)).toBe(true);
      expect(gaps(c).dev).toEqual({
        noTasks: false,
        noHandoff: [first, third],
        blockedBy: [blocker],
      });
    });

    it("validation: tasks that are not done or dropped; dropping: tasks out of todo, dropped ones aside", () => {
      const c = card("story", "developing");
      const states = ["todo", "doing", "verifying", "done", "dropped"];
      const [todo, doing, verifying, done] = tasksOf(c, states);
      expect(gaps(c)).toEqual({
        ...nothing,
        validate: [
          { id: todo, state: "todo" },
          { id: doing, state: "doing" },
          { id: verifying, state: "verifying" },
        ],
        drop: [
          { id: doing, state: "doing" },
          { id: verifying, state: "verifying" },
          { id: done, state: "done" },
        ],
      });
    });

    it("nothing when the card can go on", () => {
      const c = card("story", "discussing");
      tasksOf(c, ["todo"]);
      expect(gaps(c)).toEqual({ ...nothing, validate: [{ id: "T1", state: "todo" }] });
    });
  });

  it("back takes --to from the earlier stages of the same segment and records the reason; leaving the version is left to card delay", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const stored = (id: string) =>
      query<{ state: string; version: string | null }>(
        `SELECT state, version FROM cards WHERE id = '${id}'`,
      );
    // 版本内: 退到版本外的阶段都拒绝, 状态和版本不变
    const c = card("story", "validating", ", version = 'V1'");
    for (const to of ["ready", "refining", "pool"]) {
      expect(await run("back", c, "-m", "x", "--to", to)).toEqual(
        failed(
          t("common.refusal.useCardDelayAllowed", {
            card: c,
            state: "validating",
            allowed: "developing | discussing",
          }),
        ),
      );
    }
    expect(stored(c)).toEqual({ state: "validating", version: "V1" });
    expect((await run("back", c, "-m", "漏了一个情况", "--to", "developing")).stdout).toBe(
      `${moved(c, "validating", "developing")}\n`,
    );
    expect(
      query<{ message: string }>(`SELECT message FROM history WHERE object_id = '${c}'`).message,
    ).toBe("漏了一个情况");
    // 同一段里更晚的阶段不是退回, 不提 card delay
    expect((await run("back", c, "-m", "x", "--to", "validating")).stderr).toBe(
      `${errorLine(t("card.canOnlyGoBackTo", { id: c, state: "developing", allowed: "discussing" }))}\n`,
    );
    expect((await run("back", c, "-m", "实现方式不对", "--to", "discussing")).stdout).toBe(
      `${moved(c, "developing", "discussing")}\n`,
    );
    expect(stored(c)).toEqual({ state: "discussing", version: "V1" });
    // 版本内的第一个阶段没有能退的
    expect((await run("back", c, "-m", "x", "--to", "refining")).stderr).toBe(
      `${errorLine(t("common.refusal.useCardDelay", { card: c, state: "discussing" }))}\n`,
    );
    // 版本外: 可以开工直接退到待办池
    const r = card("story", "ready");
    expect((await run("back", r, "-m", "先放一放", "--to", "pool")).stdout).toBe(
      `${moved(r, "ready", "pool")}\n`,
    );
    const f = card("story", "refining");
    expect((await run("back", f, "-m", "x", "--to", "ready")).stderr).toBe(
      `${errorLine(t("card.canOnlyGoBackTo", { id: f, state: "refining", allowed: "pool" }))}\n`,
    );
    const done = card("story", "done");
    expect((await run("back", done, "-m", "x", "--to", "validating")).stderr).toBe(
      `${errorLine(t("card.cannotGoBack", { id: done, state: "done" }))}\n`,
    );
  }, 30_000);

  it("a card in a version goes back to refining by delay then back, and its version can be removed", async () => {
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "y", "首版");
    db.close();
    const c = card("story", "developing", ", version = 'V1'");
    const db2 = openDb(cairnPaths(root).db);
    createTask(db2, root, { cardId: c, title: "没开始的" }, "en");
    db2.close();
    const stored = () =>
      query<{ state: string; version: string | null }>(
        `SELECT state, version FROM cards WHERE id = '${c}'`,
      );
    expect((await run("delay", c, "-m", "要重新梳理")).stdout).toBe(
      `${moved(c, "developing", "ready", t("card.moveNote.outOf", { version: "V1" }))}\n`,
    );
    expect(stored()).toEqual({ state: "ready", version: null });
    expect((await run("back", c, "-m", "要重新梳理", "--to", "refining")).stdout).toBe(
      `${moved(c, "ready", "refining")}\n`,
    );
    expect(stored()).toEqual({ state: "refining", version: null });
    expect((await run("show", c)).stdout.split("\n")[1]).toBe(
      `${t("card.show.fact.type")}: ${t("card.type.story")}`,
    );
    expect(await cairn(root, "version", "rm", "V1")).toEqual(
      success(t("version.removed", { number: "V1" })),
    );
  }, 30_000);

  it("back without a terminal needs both --to and -m, checked before anything else", async () => {
    const c = card("story", "validating");
    const needs = failed(t("card.backNeedsTarget"));
    for (const args of [["-m", "bug"], ["--to", "developing"], []]) {
      expect(await run("back", c, ...args)).toEqual(needs);
    }
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);
    expect(query<{ state: string }>(`SELECT state FROM cards WHERE id = '${c}'`).state).toBe(
      "validating",
    );
    // 参数先于状态: 待办池里的卡缺 -m 也报缺参数; 先于找项目: 不在项目里也一样
    expect(await run("back", card("story", "pool"), "--to", "refining")).toEqual(needs);
    expect(await cairn(fakeProject.base, "card", "back", "C1")).toEqual(needs);
  }, 30_000);

  it("prepareBackCard checks before asking; commitBackCard writes the state and the reason", () => {
    const ctx = { db: openDb(cairnPaths(root).db), root, home: fakeProject.base };
    try {
      const c = card("story", "developing");
      const prep = prepareBackCard(ctx, c);
      expect(prep.row.id).toBe(c);
      expect(prep.options).toEqual([
        { state: "discussing", allowed: true },
        { state: "ready", allowed: false },
        { state: "refining", allowed: false },
        { state: "pool", allowed: false },
      ]);
      expect(prepareBackCard(ctx, c, "discussing").options).toEqual(prep.options);
      for (const to of ["ready", "refining", "pool"] as const) {
        expect(refusalOf(() => prepareBackCard(ctx, c, to))).toEqual({
          kind: "useCardDelay",
          card: c,
          state: "developing",
          allowed: ["discussing"],
        });
      }
      expect(() => prepareBackCard(ctx, c, "done")).toThrow(
        new Error(t("card.canOnlyGoBackTo", { id: c, state: "developing", allowed: "discussing" })),
      );
      for (const state of ["pool", "inbox", "done", "dropped"]) {
        const other = card("story", state);
        expect(() => prepareBackCard(ctx, other)).toThrow(
          new Error(t("card.cannotGoBack", { id: other, state })),
        );
      }
      const discussing = card("story", "discussing");
      expect(refusalOf(() => prepareBackCard(ctx, discussing))).toEqual({
        kind: "useCardDelay",
        card: discussing,
        state: "discussing",
        allowed: [],
      });
      const spike = card("spike", "exploring");
      expect(refusalOf(() => prepareBackCard(ctx, spike))).toEqual({
        kind: "useCardDelay",
        card: spike,
        state: "exploring",
        allowed: [],
      });
      const sealed = card("story", "validating", ", locked = 1");
      expect(() => prepareBackCard(ctx, sealed)).toThrow(
        new Error(t("card.locked", { id: sealed })),
      );
      // 先算不写
      expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);

      expect(commitBackCard(ctx, prep.row, "discussing", "实现方式不对")).toEqual({
        id: c,
        from: "developing",
        to: "discussing",
      });
      expect(query<{ state: string }>(`SELECT state FROM cards WHERE id = '${c}'`).state).toBe(
        "discussing",
      );
      expect(
        query<{ from_state: string; to_state: string; message: string }>(
          `SELECT from_state, to_state, message FROM history WHERE object_id = '${c}'`,
        ),
      ).toEqual({ from_state: "developing", to_state: "discussing", message: "实现方式不对" });
    } finally {
      ctx.db.close();
    }
  }, 30_000);

  it("box → pool is one-way: a pool card has nowhere to go back to", async () => {
    const accepted = card("bug", "inbox");
    await cairn(root, "box", "accept", accepted);
    expect((await run("back", accepted, "-m", "接收错了", "--to", "inbox")).stderr).toBe(
      `${errorLine(t("card.cannotGoBack", { id: accepted, state: "pool" }))}\n`,
    );
  }, 30_000);

  it("spikes are picked straight from the pool into exploring; delivery cards still need ready", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const s = card("spike", "pool");
    expect((await run("pick", s, "--product")).stdout).toBe(
      `${moved(s, "pool", "exploring", t("card.moveNote.productLayer"))}\n`,
    );
    const v = card("spike", "pool");
    expect((await run("pick", v, "-i", "V1")).stdout).toBe(
      `${moved(v, "pool", "exploring", t("card.moveNote.version", { version: "V1" }))}\n`,
    );
    expect((await run("pick", s, "--product")).stderr).toBe(
      `${errorLine(t("card.cannot.pick", { id: s, state: "exploring", allowed: "pool" }))}\n`,
    );
    const c = card("story", "pool");
    expect((await run("pick", c, "-i", "V1")).stderr).toBe(
      `${errorLine(t("card.cannot.pick", { id: c, state: "pool", allowed: "ready" }))}\n`,
    );
    // 已经 verified 的版本不再收卡
    const db2 = openDb(cairnPaths(root).db);
    db2
      .prepare("INSERT INTO versions VALUES ('V2', NULL, 'y', NULL, '', '', 'x', NULL, NULL)")
      .run();
    db2.close();
    const r = card("story", "ready");
    expect((await run("pick", r, "-i", "V2")).stderr).toBe(
      `${errorLine(t("common.refusal.unverifyVersionFirst", { number: "V2" }))}\n`,
    );
  }, 30_000);

  // agent、子 agent 正在核时不收卡, 停下来等你时收, 收了就清标记; 测试名前的编号是验收条目的序号
  describe("pick and a version being checked", () => {
    /** 建一个有完成卡片的 V1, 标上 mark */
    function checked(mark: string): void {
      const db = openDb(cairnPaths(root).db);
      createNewVersion({ db, root, home: fakeProject.base }, "y", "二版");
      db.prepare(`UPDATE versions SET ${mark}`).run();
      db.close();
      card("bug", "done", ", version = 'V1'");
    }
    const mark = () => query("SELECT assignee, check_result FROM versions WHERE id = 'V1'");
    const none = { assignee: null, check_result: null };
    const place = (id: string) => query(`SELECT state, version FROM cards WHERE id = '${id}'`);

    it.each([
      ["agent", "common.refusal.versionCheckedByAgent"],
      ["subagent", "common.refusal.versionCheckedBySubagent"],
    ] as const)(
      "1 / 4: -i refuses while %s is checking, changing nothing; once it is the user's the card goes in and the label is gone",
      async (who, key) => {
        checked(`assignee = '${who}'`);
        const c = card("story", "ready");
        expect(await run("pick", c, "-i", "v1")).toEqual(failed(t(key, { number: "V1" })));
        expect(place(c)).toEqual({ state: "ready", version: null });
        expect(mark()).toEqual({ assignee: who, check_result: null });

        expect((await cairn(root, "version", "reviewer", "V1", "user")).status).toBe(0);
        expect(await run("pick", c, "-i", "V1")).toEqual(
          ok(`${moved(c, "ready", "discussing", t("card.moveNote.version", { version: "V1" }))}\n`),
        );
        expect(place(c)).toEqual({ state: "discussing", version: "V1" });
        expect(mark()).toEqual(none);
      },
    );

    it.each(["passed", "failed"])(
      "5: takes a card when the checks %s, clearing the label",
      async (result) => {
        checked(`assignee = 'user', check_result = '${result}'`);
        const c = card("story", "ready");
        expect((await run("pick", c, "-i", "V1")).status).toBe(0);
        expect(place(c)).toEqual({ state: "discussing", version: "V1" });
        expect(mark()).toEqual(none);
      },
    );

    it("7: a verified version being checked asks for version unverify first", async () => {
      checked("verified_at = 'x', assignee = 'agent'");
      const c = card("story", "ready");
      expect(await run("pick", c, "-i", "V1")).toEqual(
        failed(t("common.refusal.unverifyVersionFirst", { number: "V1" })),
      );
      expect(mark()).toEqual({ assignee: "agent", check_result: null });
    });

    it("checks again when it writes: a version marked while it was asking takes no card, and the tasks keep their flags", () => {
      checked("assignee = NULL");
      const c = card("story", "ready");
      const [task = ""] = tasksOf(c, ["todo"]);
      const db = openDb(cairnPaths(root).db);
      const ctx = { db, root, home: fakeProject.base };
      try {
        const { row } = preparePick(ctx, c, {});
        db.prepare("UPDATE versions SET assignee = 'subagent'").run();
        expect(refusalOf(() => commitPick(ctx, row, { kind: "existing", id: "V1" }))).toEqual({
          kind: "reassignVersionFirst",
          number: "V1",
          checker: "subagent",
        });
      } finally {
        db.close();
      }
      expect(place(c)).toEqual({ state: "ready", version: null });
      expect(flags()).toEqual([]);
      expect(statesOf([task])).toEqual(["todo"]);
    });
  });

  it("pick -i refuses a version that does not exist; the card stays", async () => {
    const c = card("story", "ready");
    expect(await run("pick", c, "-i", "v9")).toEqual(
      failed(t("card.versionNotFound", { version: "V9" })),
    );
    expect(query(`SELECT state, version, product_bound FROM cards WHERE id = '${c}'`)).toEqual({
      state: "ready",
      version: null,
      product_bound: 0,
    });
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);
  });

  it("pick -i refuses a released version; the card stays", async () => {
    versions();
    const c = card("story", "ready");
    // 写版本号、写编号都认, 报错写版本号
    for (const ref of ["0.1.0", "v1"]) {
      expect(await run("pick", c, "-i", ref)).toEqual(
        failed(t("card.versionReleased", { version: "0.1.0" })),
      );
    }
    expect(query(`SELECT state, version, product_bound FROM cards WHERE id = '${c}'`)).toEqual({
      state: "ready",
      version: null,
      product_bound: 0,
    });
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);
  });

  it("pick -i refuses a story into a patch (Z) version in progress; the card stays", async () => {
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "z", "扫码修复");
    db.close();
    const c = card("story", "ready");
    expect(await run("pick", c, "-i", "V1")).toEqual(
      failed(t("card.patchTakesNoStory", { version: "V1" })),
    );
    expect(query(`SELECT state, version, product_bound FROM cards WHERE id = '${c}'`)).toEqual({
      state: "ready",
      version: null,
      product_bound: 0,
    });
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);
  });

  it("pick --product refuses a card that is not a spike; the card stays", async () => {
    const c = card("story", "ready");
    expect(await run("pick", c, "--product")).toEqual(
      failed(t("card.productNeedsSpike", { id: c, type: "story" })),
    );
    expect(query(`SELECT state, version, product_bound FROM cards WHERE id = '${c}'`)).toEqual({
      state: "ready",
      version: null,
      product_bound: 0,
    });
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);
  });

  it("delay sends an exploring spike back to the pool and unbinds it", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const p = card("spike", "exploring", ", product_bound = 1");
    expect((await run("delay", p, "-m", "先不探索")).stdout).toBe(
      `${moved(p, "exploring", "pool")}\n`,
    );
    expect(
      query<{ product_bound: number }>(`SELECT product_bound FROM cards WHERE id = '${p}'`)
        .product_bound,
    ).toBe(0);
    const v = card("spike", "exploring", ", version = 'V1'");
    expect((await run("delay", v, "-m", "下个版本")).stdout).toBe(
      `${moved(v, "exploring", "pool", t("card.moveNote.outOf", { version: "V1" }))}\n`,
    );
    expect(
      query<{ version: string | null }>(`SELECT version FROM cards WHERE id = '${v}'`).version,
    ).toBeNull();
  }, 30_000);

  it("delay sends the card back to ready and clears the version; tasks stay as they are, every one not dropped is marked delayed", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const c = card("story", "discussing", ", version = 'V1'");
    expect((await run("delay", c, "-m", "下个版本")).stdout).toBe(
      `${moved(c, "discussing", "ready", t("card.moveNote.outOf", { version: "V1" }))}\n`,
    );
    expect(
      query<{ version: string | null }>(`SELECT version FROM cards WHERE id = '${c}'`).version,
    ).toBeNull();
    // 改过代码的 Task 不挡推迟: 不先撤代码, 五种状态都原样留着
    const busy = card("story", "developing", ", version = 'V1'");
    const all = ["done", "doing", "verifying", "todo", "dropped"];
    const ts = tasksOf(busy, all);
    expect((await run("delay", busy, "-m", "x")).stdout).toBe(
      `${moved(busy, "developing", "ready", t("card.moveNote.outOf", { version: "V1" }))}\n`,
    );
    expect(statesOf(ts)).toEqual(all);
    expect(flags()).toEqual(ts.slice(0, 4).map((taskId) => [taskId, "delayed"]));
    const pooled = card("story", "pool");
    expect(await run("delay", pooled, "-m", "x")).toEqual(
      failed(
        t("card.cannot.delay", {
          id: pooled,
          state: "pool",
          allowed: "discussing | developing | validating | exploring",
        }),
      ),
    );
  }, 30_000);

  it("pick turns delayed into review, a second delay turns review back, dev clears it; task ls shows Delayed only while delayed", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const c = card("story", "developing", ", version = 'V1'");
    const [done, todo] = tasksOf(c, ["done", "todo"]);
    expect((await run("delay", c, "-m", "下个版本")).stdout).toBe(
      `${moved(c, "developing", "ready", t("card.moveNote.outOf", { version: "V1" }))}\n`,
    );
    expect(flags()).toEqual([
      [done, "delayed"],
      [todo, "delayed"],
    ]);
    expect(await head(done)).toBe(
      `${done} done  ${t("task.state.done")}   ${t("task.flag.delayed")}`,
    );
    // 推迟的 Task 照常在 Todo 列; 卡片行在版本徽章的位置是 Delayed, Task 行不加徽章
    expect((await cairn(root, "task", "ls", "-s", "todo")).stdout.split("\n")).toEqual([
      t("task.state.todo"),
      "─".repeat(80),
      `${c} story developing  ${t("card.type.story")}   ${t("task.board.delayed")}`,
      `│  ${todo} todo`,
      "",
    ]);
    // 挑回版本: 随卡片推迟换成待审查, 卡片行换回版本号
    expect((await run("pick", c, "-i", "V1")).stdout).toBe(
      `${moved(c, "ready", "discussing", t("card.moveNote.version", { version: "V1" }))}\n`,
    );
    expect(flags()).toEqual([
      [done, "review"],
      [todo, "review"],
    ]);
    expect(await head(todo)).toBe(
      `${todo} todo  ${t("task.state.todo")}   ${t("task.flag.review")}`,
    );
    expect((await cairn(root, "task", "ls", "-s", "todo")).stdout.split("\n")).toEqual([
      t("task.state.todo"),
      "─".repeat(80),
      `${c} story developing  ${t("card.type.story")}   V1`,
      `│  ${todo} todo`,
      "",
    ]);
    // 技术讨论里新加的不带标记; 再推迟: 待审查换回随卡片推迟, 新加的也打上
    const added = "T3";
    expect((await cairn(root, "task", "add", c, "新加的")).stdout.split("\n")[0]).toBe(
      successLine(t("task.added", { id: added, card: c })),
    );
    expect(await head(added)).toBe(`${added} 新加的  ${t("task.state.todo")}`);
    expect((await run("delay", c, "-m", "再推迟")).stdout).toBe(
      `${moved(c, "discussing", "ready", t("card.moveNote.outOf", { version: "V1" }))}\n`,
    );
    expect(flags()).toEqual([
      [done, "delayed"],
      [todo, "delayed"],
      [added, "delayed"],
    ]);
    await run("pick", c, "-i", "V1");
    expect(flags()).toEqual([
      [done, "review"],
      [todo, "review"],
      [added, "review"],
    ]);
    // 进开发中: 待审查全部清掉
    expect((await run("dev", c)).stdout.split("\n")[0]).toBe(moved(c, "discussing", "developing"));
    expect(flags()).toEqual([]);
    expect(await head(todo)).toBe(`${todo} todo  ${t("task.state.todo")}`);
  }, 60_000);

  it("back to discussing from developing or validating marks every task not dropped review and leaves the states; dev clears it, back to developing does not mark", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const c = card("story", "developing", ", version = 'V1'");
    const all = ["done", "doing", "verifying", "todo", "dropped"];
    const ts = tasksOf(c, all);
    expect((await run("back", c, "-m", "实现方式不对", "--to", "discussing")).stdout).toBe(
      `${moved(c, "developing", "discussing")}\n`,
    );
    expect(statesOf(ts)).toEqual(all);
    expect(flags()).toEqual(ts.slice(0, 4).map((taskId) => [taskId, "review"]));
    expect(await head(ts[1] ?? "")).toBe(
      `${ts[1]} doing  ${t("task.state.doing")}   ${t("task.flag.review")}`,
    );
    expect(await head(ts[4] ?? "")).toBe(`${ts[4]} dropped  ${t("task.state.dropped")}`);
    expect((await run("dev", c)).stdout.split("\n")[0]).toBe(moved(c, "discussing", "developing"));
    expect(flags()).toEqual([]);
    // 确认中退回技术讨论一样打; 退回开发中不打
    const v = card("story", "validating", ", version = 'V1'");
    const vs = tasksOf(v, ["done", "done", "dropped"]);
    const w = card("story", "validating", ", version = 'V1'");
    tasksOf(w, ["done"]);
    expect((await run("back", w, "-m", "漏了", "--to", "developing")).stdout).toBe(
      `${moved(w, "validating", "developing")}\n`,
    );
    expect(flags()).toEqual([]);
    expect((await run("back", v, "-m", "漏了", "--to", "discussing")).stdout).toBe(
      `${moved(v, "validating", "discussing")}\n`,
    );
    expect(flags()).toEqual([
      [vs[0], "review"],
      [vs[1], "review"],
    ]);
  }, 60_000);

  it("going back out of the version (refining, pool) and ready leave the flags as they are", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const c = card("story", "discussing", ", version = 'V1'");
    const ts = tasksOf(c, ["todo", "doing"]);
    await run("delay", c, "-m", "要重新梳理");
    const delayed = ts.map((taskId) => [taskId, "delayed"]);
    expect(flags()).toEqual(delayed);
    expect((await run("back", c, "-m", "要重新梳理", "--to", "refining")).stdout).toBe(
      `${moved(c, "ready", "refining")}\n`,
    );
    expect(flags()).toEqual(delayed);
    expect((await run("ready", c)).stdout).toBe(`${moved(c, "refining", "ready")}\n`);
    expect(flags()).toEqual(delayed);
    expect((await run("back", c, "-m", "先放回待办池", "--to", "pool")).stdout).toBe(
      `${moved(c, "ready", "pool")}\n`,
    );
    expect(flags()).toEqual(delayed);
  }, 30_000);

  it("drop still refuses a card with done tasks in the same words; once they are back in todo it drops them and clears every flag", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const c = card("story", "developing", ", version = 'V1'");
    const [done, todo] = tasksOf(c, ["done", "todo"]);
    await run("delay", c, "-m", "下个版本");
    expect((await run("drop", c, "-m", "不做了")).stderr).toBe(
      `${errorLine(t("card.tasksChangedCode", { id: c, tasks: `${done} (done)` }))}\n`,
    );
    expect(flags()).toEqual([
      [done, "delayed"],
      [todo, "delayed"],
    ]);
    expect(
      (await cairn(root, "task", "back", done, "-m", "改动撤掉了", "--to", "todo")).stdout,
    ).toBe(`${successLine(t("task.moved", { id: done, from: "done", to: "todo" }))}\n`);
    expect((await run("drop", c, "-m", "不做了")).stdout).toBe(
      [
        moved(c, "ready", "dropped"),
        successLine(t("task.moved", { id: done, from: "todo", to: "dropped" })),
        successLine(t("task.moved", { id: todo, from: "todo", to: "dropped" })),
        "",
      ].join("\n"),
    );
    expect(flags()).toEqual([]);
    expect(await head(done)).toBe(`${done} done  ${t("task.state.dropped")}`);
  }, 30_000);

  it("a delayed card shows Delayed in every column it appears in, the Dropped column of task ls -a included", async () => {
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.close();
    const c = card("story", "developing", ", version = 'V1'");
    const db2 = openDb(cairnPaths(root).db);
    const gone = createTask(db2, root, { cardId: c, title: "换方案了" }, "en");
    const left = createTask(db2, root, { cardId: c, title: "没开始的" }, "en");
    db2.close();
    // 推迟前先废弃一个: 废弃的不带标记, 卡片下还有带标记的 left, 卡片照样算推迟的
    await cairn(root, "task", "start", gone);
    await cairn(root, "task", "drop", gone, "-m", "不做了");
    expect((await run("delay", c, "-m", "下个版本")).stdout).toBe(
      `${moved(c, "developing", "ready", t("card.moveNote.outOf", { version: "V1" }))}\n`,
    );
    // 没有终端: 五个状态各一段上下排
    const rule = "─".repeat(80);
    expect((await cairn(root, "task", "ls", "-a")).stdout.split("\n")).toEqual([
      t("task.state.todo"),
      rule,
      `${c} story developing  ${t("card.type.story")}   ${t("task.board.delayed")}`,
      `│  ${left} 没开始的`,
      "",
      t("task.state.doing"),
      rule,
      "—",
      "",
      t("task.state.verifying"),
      rule,
      "—",
      "",
      t("task.state.done"),
      rule,
      "—",
      "",
      t("task.state.dropped"),
      rule,
      `${c} story developing  ${t("card.type.story")}   ${t("task.board.delayed")}`,
      `│  ${gone} 换方案了`,
      "",
    ]);
    expect((await cairn(root, "task", "ls", "-s", "dropped")).stdout.split("\n")).toEqual([
      t("task.state.dropped"),
      "─".repeat(80),
      `${c} story developing  ${t("card.type.story")}   ${t("task.board.delayed")}`,
      `│  ${gone} 换方案了`,
      "",
    ]);
  }, 30_000);

  it("drop needs every task back in todo and takes the todo tasks with it", async () => {
    const c = card("story", "discussing");
    const db = openDb(cairnPaths(root).db);
    const t1 = createTask(db, root, { cardId: c, title: "a" }, "en");
    const t2 = createTask(db, root, { cardId: c, title: "b" }, "en");
    db.prepare(`UPDATE tasks SET state = 'verifying' WHERE id = '${t2}'`).run();
    db.close();
    expect((await run("drop", c, "-m", "不做了")).stderr).toBe(
      `${errorLine(t("card.tasksChangedCode", { id: c, tasks: `${t2} (verifying)` }))}\n`,
    );
    await cairn(root, "task", "back", t2, "-m", "撤掉", "--to", "todo");
    expect((await run("drop", c, "-m", "不做了")).stdout).toBe(
      [
        moved(c, "discussing", "dropped"),
        successLine(t("task.moved", { id: t1, from: "todo", to: "dropped" })),
        successLine(t("task.moved", { id: t2, from: "todo", to: "dropped" })),
        "",
      ].join("\n"),
    );
    expect(
      query<{ message: string }>(`SELECT message FROM history WHERE object_id = '${t1}'`).message,
    ).toBe(`dropped with card ${c}`);
  }, 30_000);

  it("drop records the reason or the duplicate, and seals a product-bound spike", async () => {
    const a = card("story", "pool");
    const b = card("story", "pool");
    expect((await run("drop", b)).stderr).toBe(`${errorLine(t("card.dropNeedsReason"))}\n`);
    expect((await run("drop", b, "--dup", a)).stdout).toBe(
      `${moved(b, "pool", "dropped", t("card.moveNote.duplicateOf", { card: a }))}\n`,
    );
    expect(
      query<{ dup_of: string; message: string }>(
        `SELECT dup_of, message FROM cards JOIN history ON history.object_id = cards.id WHERE cards.id = '${b}'`,
      ),
    ).toEqual({ dup_of: a, message: `duplicate of ${a}` });
    const s = card("spike", "exploring", ", product_bound = 1");
    expect((await run("drop", s, "-m", "不值得做")).stdout).toBe(
      `${moved(s, "exploring", "dropped")}\n`,
    );
    expect(query<{ locked: number }>(`SELECT locked FROM cards WHERE id = '${s}'`).locked).toBe(1);
    expect((await run("drop", s, "-m", "x")).stderr).toBe(
      `${errorLine(t("card.locked", { id: s }))}\n`,
    );
    expect((await run("drop", b, "-m", "x")).stderr).toBe(
      `${errorLine(t("card.alreadyEnded", { id: b, state: "dropped" }))}\n`,
    );
    const inbox = card("story", "inbox");
    expect((await run("drop", inbox, "-m", "x")).stderr).toBe(
      `${errorLine(t("common.refusal.useCardRm", { card: inbox }))}\n`,
    );
    // 参数错误先于状态错误: 已完成的卡不给 -m / --dup, 报的是缺参数
    expect((await run("drop", card("story", "done"))).stderr).toBe(
      `${errorLine(t("card.dropNeedsReason"))}\n`,
    );
  }, 30_000);

  it("drop --dup refuses the card itself; the card stays", async () => {
    const c = card("story", "pool");
    expect(await run("drop", c, "--dup", c)).toEqual(failed(t("card.duplicateItself", { id: c })));
    expect(
      query(`SELECT state, version, product_bound, dup_of FROM cards WHERE id = '${c}'`),
    ).toEqual({ state: "pool", version: null, product_bound: 0, dup_of: null });
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);
  });

  it("drop reminds what each dropped card or task no longer blocks", async () => {
    // c 挡着 a、b 和已完成的 done; 它待开始的 t1 挡着 a、e, t2 什么都不挡
    const c = card("story", "discussing");
    const a = card("story", "ready");
    const b = card("bug", "pool");
    const done = card("story", "done");
    const e = card("debt", "pool");
    const db = openDb(cairnPaths(root).db);
    const t1 = createTask(db, root, { cardId: c, title: "a" }, "en");
    const t2 = createTask(db, root, { cardId: c, title: "b" }, "en");
    db.close();
    for (const x of [a, b]) await run("block", x, "--by", c);
    seedBlock(done, c); // 直接摆进库里
    for (const x of [a, e]) await run("block", x, "--by", t1);
    await run("block", t2, "--by", c); // 一起废弃, 不列
    expect((await run("drop", c, "-m", "这版不做")).stdout).toBe(
      [
        moved(c, "discussing", "dropped"),
        successLine(t("task.moved", { id: t1, from: "todo", to: "dropped" })),
        successLine(t("task.moved", { id: t2, from: "todo", to: "dropped" })),
        t("common.relations.released", { count: 2, ids: `${a}, ${b}`, blocker: c }),
        t("common.relations.released", { count: 2, ids: `${a}, ${e}`, blocker: t1 }),
        "",
      ].join("\n"),
    );
    // 单独废弃, 只挡着一个: is
    const f = card("story", "pool");
    await run("block", b, "--by", f);
    expect((await run("drop", f, "-m", "x")).stdout).toBe(
      [
        moved(f, "pool", "dropped"),
        t("common.relations.released", { count: 1, ids: b, blocker: f }),
        "",
      ].join("\n"),
    );
    // --dup 废弃同样提醒
    const g = card("story", "pool");
    await run("block", e, "--by", g);
    expect((await run("drop", g, "--dup", a)).stdout).toBe(
      [
        moved(g, "pool", "dropped", t("card.moveNote.duplicateOf", { card: a })),
        t("common.relations.released", { count: 1, ids: e, blocker: g }),
        "",
      ].join("\n"),
    );
    // 挡着的都已结束: 不打
    const h = card("story", "pool");
    seedBlock(done, h);
    expect((await run("drop", h, "-m", "x")).stdout).toBe(`${moved(h, "pool", "dropped")}\n`);
  }, 30_000);

  it("rm deletes inbox cards only; anything in the pool is dropped instead", async () => {
    const inbox = card("story", "inbox");
    expect((await run("rm", inbox)).stdout).toBe(
      `${successLine(t("card.removed", { id: inbox }))}\n`,
    );
    expect(existsSync(cardPaths(root, inbox).dir)).toBe(false);
    // 进了待办池的, 哪怕刚接收进来什么都没做, 也只能废弃
    const accepted = card("bug", "inbox");
    await cairn(root, "box", "accept", accepted);
    expect((await run("rm", accepted)).stderr).toBe(
      `${errorLine(t("common.refusal.useCardDrop", { card: accepted, state: "pool" }))}\n`,
    );
    expect(existsSync(cardPaths(root, accepted).dir)).toBe(true);
    const refining = card("story", "refining");
    expect((await run("rm", refining)).stderr).toBe(
      `${errorLine(t("common.refusal.useCardDrop", { card: refining, state: "refining" }))}\n`,
    );
    const developing = card("story", "developing");
    expect((await run("rm", developing)).stderr).toBe(
      `${errorLine(t("common.refusal.useCardDelayOrDrop", { card: developing, state: "developing" }))}\n`,
    );
    const done = card("story", "done");
    expect((await run("rm", done)).stderr).toBe(
      `${errorLine(t("card.alreadyFinished", { id: done, state: "done" }))}\n`,
    );
  }, 40_000);

  it("block and link check their targets; unblock and unlink refuse what is not there", async () => {
    const c = card("story", "pool");
    const other = card("bug", "pool");
    expect((await run("block", c, "--by", c)).stderr).toBe(
      `${errorLine(t("common.relations.blockSelf", { object, id: c }))}\n`,
    );
    expect((await run("block", c, "--by", "T9")).stderr).toBe(
      `${errorLine(t("common.store.taskNotFound", { id: "T9" }))}\n`,
    );
    expect((await run("block", c, "--by", "x")).stderr).toBe(
      `${errorLine(t("common.store.notCardOrTask", { reference: "x" }))}\n`,
    );
    expect((await run("block", c, "--by", other.toLowerCase())).stdout).toBe(
      `${successLine(t("common.relations.blocked", { object, id: c, blocker: other }))}\n`,
    );
    expect((await run("unblock", c, "--by", other)).stdout).toBe(
      `${successLine(t("common.relations.unblocked", { object, id: c, blocker: other }))}\n`,
    );
    expect((await run("unblock", c, "--by", other)).stderr).toBe(
      `${errorLine(t("common.store.notBlocked", { blocked: c, blocker: other }))}\n`,
    );
    expect((await run("link", c, other)).stdout).toBe(
      `${successLine(t("common.relations.linked", { object, id: c, target: other }))}\n`,
    );
    expect((await run("link", c, other)).stderr).toBe(
      `${errorLine(t("common.store.alreadyLinked", { id: c, target: other }))}\n`,
    );
    // 关联只收编号: 网址报不是编号, 关联不变
    expect(await run("link", c, "https://x.y/z")).toEqual(
      failed(t("common.store.notCardOrTask", { reference: "https://x.y/z" })),
    );
    expect(section((await run("show", c)).stdout, t("card.show.section.links"))).toEqual([
      `│  ${other} bug pool`,
    ]);
    await run("block", c, "--by", other);
    expect((await run("block", c, "--by", other)).stderr).toBe(
      `${errorLine(t("common.store.alreadyBlocked", { blocked: c, blocker: other }))}\n`,
    );
    await run("unblock", c, "--by", other);
    expect((await run("unlink", c, other)).status).toBe(0);
    expect((await run("unlink", c, other)).stderr).toBe(
      `${errorLine(t("common.store.notLinked", { id: c, target: other }))}\n`,
    );
  }, 30_000);

  it("show works on any card without a warning; box show and pool show reuse it and add theirs", async () => {
    const inbox = card("bug", "inbox");
    const pooled = card("story", "pool");
    expect((await run("show", inbox)).stdout).not.toContain(t("common.badge.warn"));
    expect((await run("show", pooled)).stdout).not.toContain(t("common.badge.warn"));
    expect((await run("show", inbox)).stdout.split("\n")[0]).toBe(
      `${inbox} bug inbox  ${t("card.state.inbox")}`,
    );
    expect((await cairn(root, "pool", "show", inbox)).stdout).toContain(
      `\n\n${warnLine(t("pool.stillInBox", { id: inbox }))}\n`,
    );
    expect((await cairn(root, "box", "show", pooled)).stdout).toContain(
      `\n\n${warnLine(t("box.notInBox", { id: pooled }))}\n`,
    );
    expect((await cairn(root, "box", "show", inbox)).stdout).not.toContain(t("common.badge.warn"));
    // 旧前缀不认
    expect((await cairn(root, "pool", "refine", pooled)).status).toBe(1);
    expect((await cairn(root, "box", "rm", inbox)).status).toBe(1);
  }, 30_000);

  // 缺参数时的提问; 按键之后 clack 会重画, 空着回车的 Required 要在那一刻比
  // 标记确认中的卡片是谁在核, 只记录和显示; 测试名前的编号是验收条目的序号
  // 两种语言的提示文字在 card-text.test.ts, pool ls 的整张表在 pool.test.ts
  describe("assign marks who is checking a card", () => {
    const agentLabel = t("common.assignee.agent");
    const subagentLabel = t("common.assignee.subagent");
    const userLabel = t("common.assignee.user");

    /** 库里记的是谁在核 */
    const stored = (id: string) =>
      query<{ assignee: string | null }>(`SELECT assignee FROM cards WHERE id = '${id}'`).assignee;
    /** pool ls -a 里这张卡的那一行 */
    const poolLine = async (id: string) =>
      (await cairn(root, "pool", "ls", "-a")).stdout
        .split("\n")
        .find((line) => line.startsWith(`${id} `));
    /** card show 的标题行 */
    const title = async (id: string) => (await run("show", id)).stdout.split("\n")[0];
    const assigned = (key: "agent" | "subagent" | "user", id: string) =>
      t(`card.assigned.${key}`, { id });

    it("1 / 2: agent, subagent and user each replace the label in pool ls and card show; a card never marked has none", async () => {
      versions();
      const c = card("story", "validating", ", version = 'V2'");
      const bare = `${c}  Story  story validating   ${t("card.state.validating")}`;
      const head = `${c} story validating  ${t("card.state.validating")}`;
      expect([await poolLine(c), await title(c)]).toEqual([`${bare}   V2`, head]);
      for (const [who, label] of [
        ["agent", agentLabel],
        ["subagent", subagentLabel],
        ["user", userLabel],
      ] as const) {
        // 编号小写也认
        expect(await run("assign", c.toLowerCase(), who)).toEqual(success(assigned(who, c)));
        expect(stored(c)).toBe(who);
        expect([await poolLine(c), await title(c)]).toEqual([
          `${bare}   ${label}   V2`,
          `${head}   ${label}`,
        ]);
      }
      // 别处列出这张卡的地方不加标签
      const listed = (await cairn(root, "version", "show", "V2")).stdout;
      expect(section(listed, t("version.section.cards"))).toEqual([
        `│  ${c} story validating (${t("card.state.validating")})`,
      ]);
    });

    it("3: any other <who> is refused by commander with the three choices, --worktree is unknown; the mark stays", async () => {
      const c = card("story", "validating");
      expect((await run("assign", c, "subagent")).status).toBe(0);
      expect(await run("assign", c, "abc")).toEqual({
        stdout: "",
        stderr:
          "error: command-argument value 'abc' is invalid for argument 'who'. Allowed choices are agent, subagent, user.\n",
        status: 1,
      });
      expect(await run("assign", c, "agent", "--worktree", "/wt/a")).toEqual({
        stdout: "",
        stderr: "error: unknown option '--worktree'\n",
        status: 1,
      });
      expect(stored(c)).toBe("subagent");
    });

    it("4: every other state is refused with it, a sealed card as locked, a missing one as not found", async () => {
      for (const state of [
        "inbox",
        "pool",
        "refining",
        "ready",
        "exploring",
        "discussing",
        "developing",
        "done",
        "dropped",
      ]) {
        const c = card("story", state);
        expect(await run("assign", c, "agent")).toEqual(
          failed(t("card.cannot.assign", { id: c, state, allowed: "validating" })),
        );
        expect(stored(c)).toBeNull();
      }
      const sealed = card("story", "validating", ", locked = 1");
      expect(await run("assign", sealed, "agent")).toEqual(
        failed(t("card.locked", { id: sealed })),
      );
      expect(await run("assign", "C99", "agent")).toEqual(
        failed(t("common.store.cardNotFound", { id: "C99" })),
      );
    });

    it("5 / 6: leaving validating by back, delay, done or drop clears the mark; validating again starts without one", async () => {
      const leave: [string[], string][] = [
        [["back", "--to", "developing"], "developing"],
        [["back", "--to", "discussing"], "discussing"],
        [["delay"], "ready"],
        [["done"], "done"],
        [["drop"], "dropped"],
      ];
      for (const who of ["agent", "user"]) {
        for (const [[command = "", ...options], to] of leave) {
          const c = card("story", "validating");
          expect((await run("assign", c, who)).status).toBe(0);
          expect(await run(command, c, "-m", "x", ...options)).toEqual(
            ok(`${moved(c, "validating", to)}\n`),
          );
          expect(stored(c)).toBeNull();
          if (to !== "developing") continue;
          expect((await run("validate", c)).status).toBe(0);
          expect(stored(c)).toBeNull();
          expect(await title(c)).toBe(`${c} story validating  ${t("card.state.validating")}`);
        }
      }
    }, 40_000);

    it("card validate on a card already validating only shows the evidence: the mark stays", async () => {
      const c = card("story", "validating");
      expect((await run("assign", c, "agent")).status).toBe(0);
      expect((await run("validate", c)).status).toBe(0);
      expect(stored(c)).toBe("agent");
    });

    it("7: a card never marked goes through done; marking writes no history but updates updated_at", async () => {
      const c = card("story", "validating");
      expect(await run("done", c, "-m", "x")).toEqual(ok(`${moved(c, "validating", "done")}\n`));
      const marked = card("story", "validating", ", updated_at = '2000-01-01'");
      for (const who of ["agent", "subagent", "user"]) {
        expect((await run("assign", marked, who)).status).toBe(0);
      }
      expect(rows(`SELECT * FROM history WHERE object_id = '${marked}'`)).toEqual([]);
      const { updated_at } = query<{ updated_at: string }>(
        `SELECT updated_at FROM cards WHERE id = '${marked}'`,
      );
      expect(updated_at > "2000-01-01").toBe(true);
    });

    it("8: agents may run it by default; set to deny it refuses agents and still runs for the user", async () => {
      const c = card("story", "validating");
      const home = join(fakeProject.base, "home");
      const agent = { AI_AGENT: "test-agent" };
      mkdirSync(home);
      expect(await cairnInHome(home, agent, root, "card", "assign", c, "agent")).toEqual(
        success(assigned("agent", c)),
      );
      writeFileSync(
        cairnDataPaths(home, FAKE_ID).configure,
        JSON.stringify({ commands: { "card assign": "deny" } }),
      );
      expect(await cairnInHome(home, agent, root, "card", "assign", c, "subagent")).toEqual(
        failed(t("common.permission.denied", { command: "card assign" })),
      );
      expect(stored(c)).toBe("agent");
      expect(await cairnInHome(home, {}, root, "card", "assign", c, "user")).toEqual(
        success(assigned("user", c)),
      );
    });
  });

  // 标成 user 时说明核成什么样; 测试名前的编号是验收条目的序号
  describe("assign user takes the check result", () => {
    const stored = (id: string) =>
      query<{ assignee: string | null; check_result: string | null }>(
        `SELECT assignee, check_result FROM cards WHERE id = '${id}'`,
      );
    const none = { assignee: null, check_result: null };
    /** pool ls -a 里这张卡的那一行 */
    const poolLine = async (id: string) =>
      (await cairn(root, "pool", "ls", "-a")).stdout
        .split("\n")
        .find((line) => line.startsWith(`${id} `));
    /** card show 的标题行 */
    const title = async (id: string) => (await run("show", id)).stdout.split("\n")[0];

    it("1: --passed, --failed and neither each replace the label in pool ls and card show; the result does not outlive the mark", async () => {
      versions();
      const c = card("story", "validating", ", version = 'V2'");
      const bare = `${c}  Story  story validating   ${t("card.state.validating")}`;
      const head = `${c} story validating  ${t("card.state.validating")}`;
      const steps = [
        [["user", "--passed"], "passed", "passed", t("common.assignee.passed")],
        [["user", "--failed"], "failed", "failed", t("common.assignee.failed")],
        [["user"], "user", null, t("common.assignee.user")],
        [["user", "--passed"], "passed", "passed", t("common.assignee.passed")],
        [["agent"], "agent", null, t("common.assignee.agent")],
        [["user"], "user", null, t("common.assignee.user")],
      ] as const;
      for (const [args, key, result, label] of steps) {
        expect(await run("assign", c, ...args)).toEqual(
          success(t(`card.assigned.${key}`, { id: c })),
        );
        expect(stored(c)).toEqual({ assignee: args[0], check_result: result });
        expect([await poolLine(c), await title(c)]).toEqual([
          `${bare}   ${label}   V2`,
          `${head}   ${label}`,
        ]);
      }
      expect(rows(`SELECT * FROM history WHERE object_id = '${c}'`)).toEqual([]);
    });

    it("4: a result needs user, before looking for a project; the two exclude each other; the mark stays", async () => {
      const c = card("story", "validating");
      expect((await run("assign", c, "user", "--failed")).status).toBe(0);
      const refused = failed(t("common.checkResult.needsUser"));
      expect(await run("assign", c, "agent", "--passed")).toEqual(refused);
      expect(await run("assign", c, "subagent", "--failed")).toEqual(refused);
      expect(await cairn(fakeProject.base, "card", "assign", c, "agent", "--passed")).toEqual(
        refused,
      );
      expect(await run("assign", c, "user", "--passed", "--failed")).toEqual({
        stdout: "",
        stderr: "error: option '--passed' cannot be used with option '--failed'\n",
        status: 1,
      });
      expect(stored(c)).toEqual({ assignee: "user", check_result: "failed" });
    });

    it("5 / 6: back and validate again leaves no label; done takes either result and clears it", async () => {
      const c = card("story", "validating");
      expect((await run("assign", c, "user", "--failed")).status).toBe(0);
      expect((await run("back", c, "-m", "x", "--to", "developing")).status).toBe(0);
      expect(stored(c)).toEqual(none);
      expect((await run("validate", c)).status).toBe(0);
      expect(await title(c)).toBe(`${c} story validating  ${t("card.state.validating")}`);

      for (const result of ["--passed", "--failed"]) {
        const own = card("story", "validating");
        expect((await run("assign", own, "user", result)).status).toBe(0);
        expect(await run("done", own, "-m", "x")).toEqual(
          ok(`${moved(own, "validating", "done")}\n`),
        );
        expect(stored(own)).toEqual(none);
        expect(await title(own)).toBe(`${own} story validating  ${t("card.state.done")}`);
      }
    });
  });

  // 核对记录在 checks/ 里一轮一个文件; 测试名前的编号是验收条目的节和序号
  describe("check records", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /** 在卡片的 checks/ 里放文件, 内容随意; 返回绝对路径 */
    function put(id: string, ...names: string[]): string[] {
      const { checks } = cardPaths(root, id);
      mkdirSync(checks, { recursive: true });
      return names.map((name) => {
        writeFileSync(join(checks, name), "{ 不是 json, 也不是表格 |");
        return join(checks, name);
      });
    }

    it("1.1 / 1.2 / 1.4 / 1.6: show draws them as a section after materials; without records nothing is said, validation.md is ignored", async () => {
      const c = card("story", "validating");
      const { dir, json, checks } = cardPaths(root, c);
      const show = async () => (await run("show", c)).stdout;
      const head = [
        `${c} story validating  ${t("card.state.validating")}`,
        `${t("card.show.fact.type")}: ${t("card.type.story")}`,
        "",
      ];
      writeFileSync(join(dir, "validation.md"), "旧的写法");
      expect((await show()).split("\n")).toEqual([...head, json, ""]);
      mkdirSync(checks);
      expect((await show()).split("\n")).toEqual([...head, json, ""]);

      const [note, second, first] = put(
        c,
        "随手记.md",
        "2026-12-22-round-2.md",
        "2026-12-20-round-1.md",
      );
      writeCard(json, {
        title: "story validating",
        materials: [{ source: "m1" }],
        acceptance: ["a"],
      });
      expect((await show()).split("\n")).toEqual([
        ...head,
        t("card.show.section.materials"),
        "│  m1",
        "",
        t("card.show.section.checkRecords"),
        `│  ${second}`,
        `│  ${first}`,
        `│  ${note}`,
        "",
        t("card.show.section.acceptance"),
        "│  1. a",
        "",
        json,
        "",
      ]);
      expect((await cairn(root, "lint", c)).status).toBe(0);
    });

    it("1.8: show lists them on a finished card too", async () => {
      const c = card("story", "done");
      const [record] = put(c, "2026-12-20-round-1.md");
      expect(section((await run("show", c)).stdout, t("card.show.section.checkRecords"))).toEqual([
        `│  ${record}`,
      ]);
    });

    it("2.1 / 2.2 / 2.5: validate prints the next round and makes no folder; same path until it is written", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 0, 30) });
      const c = card("story", "validating");
      const { checks } = cardPaths(root, c);
      const expected = (round: number) =>
        success(
          [
            t("card.alreadyValidating", { id: c }),
            `${t("card.validation.tasks")} ${t("card.validation.none")}`,
            t("common.checkRecord", { path: join(checks, `2026-12-24-round-${round}.md`) }),
            t("card.validation.next", { id: c }),
          ].join("\n"),
        );
      expect(await run("validate", c)).toEqual(expected(1));
      expect(await run("validate", c)).toEqual(expected(1));
      expect(existsSync(checks)).toBe(false);
      put(c, "2026-12-20-round-1.md", "2026-12-22-round-2.md", "随手记.md");
      expect(await run("validate", c)).toEqual(expected(3));
    });

    it("5.1: done works without records", async () => {
      const c = card("story", "validating");
      expect((await run("done", c, "-m", "x")).status).toBe(0);
    });
  });

  describe("in a real terminal", () => {
    let term: PtyTerminal;

    beforeEach(() => {
      term = openPty(100, 24);
    });

    afterEach(() => {
      term.dispose();
    });

    it("back asks where to and why, insists on a reason and records it without the spaces around it", async () => {
      const c = card("story", "ready");
      term.run(root, "card", "back", c);
      await term.waitFor(t("common.back.question", { id: c }));
      await term.press("\r"); // 光标一开始就在 refining 上
      await term.waitFor(t("common.back.reason"));
      await term.press("\r");
      await term.waitFor(t("common.prompt.required"));
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("common.back.question", { id: c })}`,
        "│  refining",
        "│",
        `▲  ${t("common.back.reason")}`,
        "│  _", // clack 在空输入框的光标处画的隐藏字符
        `└  ${t("common.prompt.required")}`,
      ]);
      await term.press("  还没想清楚  ");
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("common.back.question", { id: c })}`,
        "│  refining",
        "│",
        `◇  ${t("common.back.reason")}`,
        "│    还没想清楚  ", // 画面照原样显示输入的空格
        moved(c, "ready", "refining"),
      ]);
      expect(query(`SELECT state, version FROM cards WHERE id = '${c}'`)).toEqual({
        state: "refining",
        version: null,
      });
      expect(rows("SELECT object_id, from_state, to_state, message FROM history")).toEqual([
        { object_id: c, from_state: "ready", to_state: "refining", message: "还没想清楚" },
      ]);
    });

    it("back with -m asks only where to; ↓ picks the next stage", async () => {
      const c = card("story", "ready");
      term.run(root, "card", "back", c, "-m", "先放一放");
      await term.waitFor(t("common.back.question", { id: c }));
      await term.press("\x1b[B"); // refining → pool
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("common.back.question", { id: c })}`,
        "│  pool",
        moved(c, "ready", "pool"),
      ]);
      expect(query(`SELECT state, version FROM cards WHERE id = '${c}'`)).toEqual({
        state: "pool",
        version: null,
      });
      expect(rows("SELECT object_id, from_state, to_state, message FROM history")).toEqual([
        { object_id: c, from_state: "ready", to_state: "pool", message: "先放一放" },
      ]);
    });

    it("back with --to asks only why", async () => {
      const c = card("story", "ready");
      term.run(root, "card", "back", c, "--to", "refining");
      await term.waitFor(t("common.back.reason"));
      await term.press("还没想清楚");
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("common.back.reason")}`,
        "│  还没想清楚",
        moved(c, "ready", "refining"),
      ]);
      expect(query(`SELECT state, version FROM cards WHERE id = '${c}'`)).toEqual({
        state: "refining",
        version: null,
      });
      expect(rows("SELECT object_id, from_state, to_state, message FROM history")).toEqual([
        { object_id: c, from_state: "ready", to_state: "refining", message: "还没想清楚" },
      ]);
    });

    it("back leaves quietly on Esc at where to; the card stays", async () => {
      const c = card("story", "ready");
      term.run(root, "card", "back", c);
      await term.waitFor(t("common.back.question", { id: c }));
      await term.press("\x1b");
      expect(await term.exited()).toBe(0);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `■  ${t("common.back.question", { id: c })}`,
        "│  refining",
        "│",
      ]);
      expect(query(`SELECT state, version FROM cards WHERE id = '${c}'`)).toEqual({
        state: "ready",
        version: null,
      });
      expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);
    });

    /** 建三个进行中的版本: V1 修复没写目标, V2 新功能已确认, V3 新功能 */
    function pickable(): void {
      const db = openDb(cairnPaths(root).db);
      const ctx = { db, root, home: fakeProject.base };
      createNewVersion(ctx, "z");
      createNewVersion(ctx, "y", "导出");
      createNewVersion(ctx, "y", "分享");
      db.prepare("UPDATE versions SET verified_at = 'x' WHERE id = 'V2'").run();
      db.close();
    }

    it("pick lists the versions in progress newest first with type and goal, greys out the ones the story cannot go into, and moves it into the one picked", async () => {
      pickable();
      const c = card("story", "ready");
      term.run(root, "card", "pick", c);
      await term.waitFor(t("version.prompt.newVersion"));
      expect(term.screen().filter((line) => line !== "")).toEqual([
        "│",
        `◆  ${t("version.prompt.pickQuestion")}`,
        `│  ● V3  ${t("version.type.y")}  分享`,
        `│  ○ V2  ${t("version.type.y")}  导出 (${t("version.prompt.verifiedUnverifyFirst")})`,
        `│  ○ V1  ${t("version.type.z")} (${t("version.prompt.storyNotInPatch")})`,
        `│  ○ ${t("version.prompt.newVersion")}`,
        "│  ↑/↓ to navigate • Enter: confirm", // clack 自带的按键提示
        "└",
      ]);
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("version.prompt.pickQuestion")}`,
        `│  V3  ${t("version.type.y")}  分享`,
        moved(c, "ready", "discussing", t("card.moveNote.version", { version: "V3" })),
      ]);
      expect(query(`SELECT state, version FROM cards WHERE id = '${c}'`)).toEqual({
        state: "discussing",
        version: "V3",
      });
    });

    it("pick greys out a version being checked, behind the reasons that come first", async () => {
      pickable();
      const db = openDb(cairnPaths(root).db);
      db.prepare("UPDATE versions SET assignee = 'agent'").run();
      db.close();
      const c = card("story", "ready");
      term.run(root, "card", "pick", c);
      await term.waitFor(t("version.prompt.newVersion"));
      expect(
        term
          .screen()
          .filter((line) => line !== "")
          .slice(2, -2),
      ).toEqual([
        `│  ○ V3  ${t("version.type.y")}  分享 (${t("version.prompt.checkingReviewerFirst")})`,
        `│  ○ V2  ${t("version.type.y")}  导出 (${t("version.prompt.verifiedUnverifyFirst")})`,
        `│  ○ V1  ${t("version.type.z")} (${t("version.prompt.storyNotInPatch")})`,
        `│  ● ${t("version.prompt.newVersion")}`,
      ]);
    });

    it("pick offers a new version last: asks the type with Z greyed out for a story, then the goal, creates it and moves the card in", async () => {
      pickable();
      const c = card("story", "ready");
      term.run(root, "card", "pick", c);
      await term.waitFor(t("version.prompt.newVersion"));
      await term.press("\x1b[B"); // V3 → New version…, 置灰的跳过
      await term.press("\r");
      await term.waitFor(t("version.prompt.typeQuestion"));
      expect(
        term
          .screen()
          .filter((line) => line !== "")
          .slice(-6),
      ).toEqual([
        `◆  ${t("version.prompt.typeQuestion")}`,
        `│  ○ ${t("version.type.x")}  ${t("version.typeHint.x")}`,
        `│  ● ${t("version.type.y")}  ${t("version.typeHint.y")}`,
        `│  ○ ${t("version.type.z")}  ${t("version.typeHint.z")} (${t("version.prompt.storyNotInPatch")})`,
        "│  ↑/↓ to navigate • Enter: confirm",
        "└",
      ]);
      await term.press("\r");
      await term.waitFor(t("version.prompt.goalQuestion", { id: "V4" }));
      await term.press("分享清单");
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      const { json } = versionPaths(root, "V4");
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("version.prompt.pickQuestion")}`,
        `│  ${t("version.prompt.newVersion")}`,
        "│",
        `◇  ${t("version.prompt.typeQuestion")}`,
        `│  ${t("version.type.y")}  ${t("version.typeHint.y")}`,
        "│",
        `◇  ${t("version.prompt.goalQuestion", { id: "V4" })}`,
        "│  分享清单",
        successLine(t("version.created", { id: "V4", type: t("version.type.y") })),
        `  ${json}`,
        moved(c, "ready", "discussing", t("card.moveNote.version", { version: "V4" })),
      ]);
      expect(readVersion(json)).toEqual({ goal: "分享清单" });
      expect(rows("SELECT id, number, type FROM versions WHERE id = 'V4'")).toEqual([
        { id: "V4", number: null, type: "y" },
      ]);
      expect(query(`SELECT state, version FROM cards WHERE id = '${c}'`)).toEqual({
        state: "discussing",
        version: "V4",
      });
    });

    it("pick for a bug can create a patch version, and Enter at the goal leaves it out", async () => {
      const c = card("bug", "ready");
      term.run(root, "card", "pick", c);
      await term.waitFor(t("version.prompt.newVersion"));
      await term.press("\r");
      await term.waitFor(t("version.prompt.typeQuestion"));
      await term.press("\x1b[B"); // Y → Z, bug 能放进修复版本
      await term.press("\r");
      await term.waitFor(t("version.prompt.goalQuestion", { id: "V1" }));
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      const { json } = versionPaths(root, "V1");
      expect(
        term
          .buffer()
          .filter((line) => line !== "")
          .slice(-3),
      ).toEqual([
        successLine(t("version.created", { id: "V1", type: t("version.type.z") })),
        `  ${json}`,
        moved(c, "ready", "discussing", t("card.moveNote.version", { version: "V1" })),
      ]);
      expect(readVersion(json)).toEqual({});
      expect(rows("SELECT id, type FROM versions")).toEqual([{ id: "V1", type: "z" }]);
    });

    it("pick for a spike in the pool also offers the product layer, after New version…", async () => {
      pickable();
      const c = card("spike", "pool");
      term.run(root, "card", "pick", c);
      await term.waitFor(t("version.prompt.productLayer"));
      expect(
        term
          .screen()
          .filter((line) => line !== "")
          .slice(2, -1),
      ).toEqual([
        `│  ● V3  ${t("version.type.y")}  分享`,
        `│  ○ V2  ${t("version.type.y")}  导出 (${t("version.prompt.verifiedUnverifyFirst")})`,
        `│  ○ V1  ${t("version.type.z")}`,
        `│  ○ ${t("version.prompt.newVersion")}`,
        `│  ○ ${t("version.prompt.productLayer")}`,
        "│  ↑/↓ to navigate • Enter: confirm",
      ]);
      await term.press("\x1b[B\x1b[B\x1b[B"); // V3 → V1 → New version… → product layer
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(
        term
          .buffer()
          .filter((line) => line !== "")
          .slice(-1),
      ).toEqual([moved(c, "pool", "exploring", t("card.moveNote.productLayer"))]);
    });
  });

  // 编号形状的输入大小写都认, 存储、成功提示、报错一律大写; 不是编号形状的原样显示
  describe("lowercase ids", () => {
    const low = (id: string) => id.toLowerCase();

    it("walks the whole card flow with lowercase ids and prints uppercase ones", async () => {
      const db = openDb(cairnPaths(root).db);
      db.prepare(
        "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
      ).run();
      db.close();
      const c = card("story", "pool");
      expect((await run("refine", low(c))).stdout).toBe(`${moved(c, "pool", "refining")}\n`);
      expect((await run("ready", low(c))).stdout).toBe(`${moved(c, "refining", "ready")}\n`);
      expect((await run("pick", low(c), "-i", "v1")).stdout).toBe(
        `${moved(c, "ready", "discussing", t("card.moveNote.version", { version: "V1" }))}\n`,
      );
      const db2 = openDb(cairnPaths(root).db);
      const taskId = createTask(db2, root, { cardId: c, title: "t" }, "en");
      db2.close();
      expect((await run("dev", low(c))).stdout.split("\n")[0]).toBe(
        moved(c, "discussing", "developing"),
      );
      const db3 = openDb(cairnPaths(root).db);
      db3.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${taskId}'`).run();
      db3.close();
      expect((await run("validate", low(c))).stdout.split("\n")[0]).toBe(
        moved(c, "developing", "validating"),
      );
      expect((await run("back", low(c), "-m", "没过", "--to", "developing")).stdout).toBe(
        `${moved(c, "validating", "developing")}\n`,
      );
      await run("validate", c);
      expect((await run("done", low(c), "-m", "过了")).stdout).toBe(
        `${moved(c, "validating", "done")}\n`,
      );
      expect(query<{ state: string }>(`SELECT state FROM cards WHERE id = '${c}'`).state).toBe(
        "done",
      );

      const delayed = card("story", "discussing", ", version = 'V1'");
      expect((await run("delay", low(delayed), "-m", "下个版本")).stdout).toBe(
        `${moved(delayed, "discussing", "ready", t("card.moveNote.outOf", { version: "V1" }))}\n`,
      );
      const inbox = card("story", "inbox");
      expect((await run("rm", low(inbox))).stdout).toBe(
        `${successLine(t("card.removed", { id: inbox }))}\n`,
      );
      expect(existsSync(cardPaths(root, inbox).dir)).toBe(false);
    }, 60_000);

    it("show gives the same page for c1 and C1, also through box show and pool show", async () => {
      const inbox = card("story", "inbox");
      const pooled = card("story", "pool");
      expect(await run("show", low(inbox))).toEqual(await run("show", inbox));
      expect((await run("show", low(inbox))).status).toBe(0);
      expect(await cairn(root, "box", "show", low(inbox))).toEqual(
        await cairn(root, "box", "show", inbox),
      );
      expect((await cairn(root, "pool", "show", low(inbox))).stdout).toContain(
        `\n\n${warnLine(t("pool.stillInBox", { id: inbox }))}\n`,
      );
      expect((await cairn(root, "box", "show", low(pooled))).stdout).toContain(
        `\n\n${warnLine(t("box.notInBox", { id: pooled }))}\n`,
      );
    }, 30_000);

    it("block, unblock, link, unlink and drop --dup store and print uppercase ids", async () => {
      const c = card("story", "pool");
      const other = card("bug", "pool");
      expect((await run("block", low(c), "--by", low(other))).stdout).toBe(
        `${successLine(t("common.relations.blocked", { object, id: c, blocker: other }))}\n`,
      );
      expect(
        query<{ blocked_id: string; blocker_id: string }>(
          "SELECT blocked_id, blocker_id FROM blocks",
        ),
      ).toEqual({ blocked_id: c, blocker_id: other });
      expect((await run("show", low(c))).stdout).toContain(other);
      expect((await run("unblock", low(c), "--by", low(other))).stdout).toBe(
        `${successLine(t("common.relations.unblocked", { object, id: c, blocker: other }))}\n`,
      );
      expect((await run("link", low(c), low(other))).stdout).toBe(
        `${successLine(t("common.relations.linked", { object, id: c, target: other }))}\n`,
      );
      expect(
        query<{ object_id: string; target: string }>("SELECT object_id, target FROM links"),
      ).toEqual({ object_id: c, target: other });
      expect((await run("unlink", low(c), low(other))).stdout).toBe(
        `${successLine(t("common.relations.unlinked", { object, id: c, target: other }))}\n`,
      );
      expect((await run("drop", low(c), "--dup", low(other))).stdout).toBe(
        `${moved(c, "pool", "dropped", t("card.moveNote.duplicateOf", { card: other }))}\n`,
      );
      expect(query<{ dup_of: string }>(`SELECT dup_of FROM cards WHERE id = '${c}'`).dup_of).toBe(
        other,
      );
    }, 30_000);

    // card edit 要真实终端, cairn() 走不到; 查行这一步直接调
    it("card edit finds the card for a lowercase id", () => {
      const c = card("story", "pool");
      const db = openDb(cairnPaths(root).db);
      try {
        const target = prepareEditCard({ db, root, home: fakeProject.base }, low(c));
        expect(target.id).toBe(c);
        expect(target.jsonPath).toBe(cardPaths(root, c).json);
      } finally {
        db.close();
      }
    });

    it("a lowercase task id as the link target is stored and removed in uppercase", async () => {
      const c = card("story", "developing");
      const db = openDb(cairnPaths(root).db);
      const taskId = createTask(db, root, { cardId: c, title: "t" }, "en");
      db.close();
      expect((await run("link", low(c), low(taskId))).stdout).toBe(
        `${successLine(t("common.relations.linked", { object, id: c, target: taskId }))}\n`,
      );
      expect(rows("SELECT object_id, target FROM links")).toEqual([
        { object_id: c, target: taskId },
      ]);
      expect((await run("unlink", low(c), low(taskId))).stdout).toBe(
        `${successLine(t("common.relations.unlinked", { object, id: c, target: taskId }))}\n`,
      );
      expect(rows("SELECT object_id, target FROM links")).toEqual([]);
    }, 30_000);

    it("not found shows the id in uppercase; anything else as typed", async () => {
      expect(await run("show", "c999")).toEqual(
        failed(t("common.store.cardNotFound", { id: "C999" })),
      );
      expect((await run("refine", "c999")).stderr).toBe(
        `${errorLine(t("common.store.cardNotFound", { id: "C999" }))}\n`,
      );
      expect(await run("show", "foo")).toEqual(
        failed(t("common.store.cardNotFound", { id: "foo" })),
      );
      const c = card("story", "pool");
      expect((await run("block", c, "--by", "c999")).stderr).toBe(
        `${errorLine(t("common.store.cardNotFound", { id: "C999" }))}\n`,
      );
      expect((await run("block", c, "--by", "foo")).stderr).toBe(
        `${errorLine(t("common.store.notCardOrTask", { reference: "foo" }))}\n`,
      );
      expect((await run("unlink", c, "foo")).stderr).toBe(
        `${errorLine(t("common.store.notLinked", { id: c, target: "foo" }))}\n`,
      );
      expect((await run("drop", c, "--dup", "c999")).stderr).toBe(
        `${errorLine(t("common.store.cardNotFound", { id: "C999" }))}\n`,
      );
    }, 30_000);
  });

  // 已结束 (完成或废弃) 的卡只能补资料 (card material add)、挂摘分组、改关联; 封存的连资料也不能补, 关联、分组照旧
  // 测试名前的编号是验收条目的序号; card edit (第 3 条) 要真终端, 在 edit-commands.test.ts
  describe("after the card has finished", () => {
    describe.each([
      {
        name: "a done card whose version is not released (A)",
        state: "done",
        extra: ", version = 'V2'",
      },
      { name: "a card dropped in the pool, no version (B)", state: "dropped", extra: "" },
    ] as const)("$name", ({ state, extra }) => {
      let id: string;
      let other: string;
      let json: string;
      let before: string;
      const seeded = { materials: [{ source: "m1" }, { source: "m2" }], acceptance: ["a1", "a2"] };

      beforeEach(() => {
        versions();
        other = card("bug", "pool");
        id = card("story", state, extra);
        json = cardPaths(root, id).json;
        writeCard(json, { title: `story ${state}`, ...seeded });
        before = readFileSync(json, "utf8");
      });

      // block / unblock 不再拒绝, 见 "dependencies only block starting work"
      it("1 / 5: set -n, set -d, acceptance add / modify / rm and task add are refused; card.json stays", async () => {
        const refused = failed(
          t("common.refusal.onlyMaterialAdd", { object, id, state, command: "card material add" }),
        );
        expect(await run("set", id, "-n", "新标题")).toEqual(refused);
        expect(await run("set", id, "-d", "新描述")).toEqual(refused);
        expect(await run("acceptance", "add", id, "a3")).toEqual(refused);
        expect(await run("acceptance", "modify", id, "1", "改")).toEqual(refused);
        expect(await run("acceptance", "rm", id, "1")).toEqual(refused);
        expect(await cairn(root, "task", "add", id, "补一个")).toEqual(
          failed(
            t("task.cardCannotAddTasks", {
              id,
              state: t(`card.state.${state}`),
              allowed: `${t("card.state.discussing")} | ${t("card.state.developing")}`,
            }),
          ),
        );
        expect(readFileSync(json, "utf8")).toBe(before);
        expect(query<{ n: number }>("SELECT count(*) AS n FROM tasks").n).toBe(0);
      }, 40_000);

      it("2 / 5: material add works; material modify / rm / mv are refused", async () => {
        expect(await run("material", "add", id, "踩坑.md")).toEqual(
          ok("1  m1\n2  m2\n3  踩坑.md\n"),
        );
        const refused = failed(
          t("common.refusal.onlyMaterialAdd", { object, id, state, command: "card material add" }),
        );
        expect(await run("material", "modify", id, "1", "改")).toEqual(refused);
        expect(await run("material", "rm", id, "1")).toEqual(refused);
        expect(await run("material", "mv", id, "3", "--to", "1")).toEqual(refused);
        expect(readCard(json)).toEqual({
          title: `story ${state}`,
          materials: [{ source: "m1" }, { source: "m2" }, { source: "踩坑.md" }],
          acceptance: ["a1", "a2"],
        });
      }, 30_000);

      it("4 / 5: link, unlink, epic attach and epic detach work; card show lists the link", async () => {
        const db = openDb(cairnPaths(root).db);
        const epic = createEpic(db, "食材库");
        db.close();
        expect(await run("link", id, other)).toEqual(
          success(t("common.relations.linked", { object, id, target: other })),
        );
        const done = card("debt", "done", ", version = 'V2'");
        expect(await run("link", id, done)).toEqual(
          success(t("common.relations.linked", { object, id, target: done })),
        );
        expect(await run("unlink", id, done)).toEqual(
          success(t("common.relations.unlinked", { object, id, target: done })),
        );
        expect(section((await run("show", id)).stdout, t("card.show.section.links"))).toEqual([
          `│  ${other} bug pool`,
        ]);
        expect(await cairn(root, "epic", "attach", epic, id)).toEqual(
          success(t("epic.attached", { card: id, epic })),
        );
        expect(query<{ epic_id: string }>(`SELECT epic_id FROM cards WHERE id = '${id}'`)).toEqual({
          epic_id: epic,
        });
        expect(await cairn(root, "epic", "detach", epic, id)).toEqual(
          success(t("epic.detached", { card: id, epic })),
        );
        expect(readFileSync(json, "utf8")).toBe(before);
      }, 30_000);
    });

    it("6: a sealed card (C) refuses material add and the commands in 1 as locked; link, unlink, epic attach and detach work", async () => {
      versions();
      const other = card("bug", "pool");
      const c = card("story", "done", ", version = 'V1', locked = 1");
      const json = cardPaths(root, c).json;
      writeCard(json, { title: "story done", materials: [{ source: "m1" }], acceptance: ["a1"] });
      const before = readFileSync(json, "utf8");
      const locked = failed(t("card.locked", { id: c }));
      expect(await run("material", "add", c, "踩坑.md")).toEqual(locked);
      expect(await run("set", c, "-n", "新标题")).toEqual(locked);
      expect(await run("set", c, "-d", "新描述")).toEqual(locked);
      expect(await run("acceptance", "add", c, "a2")).toEqual(locked);
      expect(await run("acceptance", "modify", c, "1", "改")).toEqual(locked);
      expect(await run("acceptance", "rm", c, "1")).toEqual(locked);
      expect(await cairn(root, "task", "add", c, "补一个")).toEqual(locked);
      expect(await run("link", c, other)).toEqual(
        success(t("common.relations.linked", { object, id: c, target: other })),
      );
      expect(await run("unlink", c, other)).toEqual(
        success(t("common.relations.unlinked", { object, id: c, target: other })),
      );
      const db = openDb(cairnPaths(root).db);
      const epic = createEpic(db, "食材库");
      db.close();
      expect(await cairn(root, "epic", "attach", epic, c)).toEqual(
        success(t("epic.attached", { card: c, epic })),
      );
      expect(await cairn(root, "epic", "detach", epic, c)).toEqual(
        success(t("epic.detached", { card: c, epic })),
      );
      expect(readFileSync(json, "utf8")).toBe(before);
    }, 40_000);

    it("7: box add -l / -b and card drop --dup point at a finished or sealed card; neither card.json changes", async () => {
      versions();
      const a = card("story", "done", ", version = 'V2'");
      const c = card("story", "done", ", version = 'V1', locked = 1");
      const aBefore = readFileSync(cardPaths(root, a).json, "utf8");
      const cBefore = readFileSync(cardPaths(root, c).json, "utf8");
      expect(await cairn(root, "box", "add", "推翻 A 的新卡", "-t", "story", "-l", a)).toEqual(
        ok(
          [
            successLine(t("box.added", { id: "C3" })),
            `  ${cardPaths(root, "C3").json}`,
            successLine(t("common.relations.linked", { object, id: "C3", target: a })),
            "",
          ].join("\n"),
        ),
      );
      expect(await cairn(root, "box", "add", "等 C 的新卡", "-t", "bug", "-b", c)).toEqual(
        ok(
          [
            successLine(t("box.added", { id: "C4" })),
            `  ${cardPaths(root, "C4").json}`,
            successLine(t("common.relations.blocked", { object, id: "C4", blocker: c })),
            "",
          ].join("\n"),
        ),
      );
      const dup = card("story", "pool");
      expect(await run("drop", dup, "--dup", c)).toEqual(
        ok(`${moved(dup, "pool", "dropped", t("card.moveNote.duplicateOf", { card: c }))}\n`),
      );
      expect(rows("SELECT object_id, target FROM links")).toEqual([{ object_id: "C3", target: a }]);
      expect(blockersOf("C4")).toEqual([c]);
      expect(query<{ dup_of: string }>(`SELECT dup_of FROM cards WHERE id = '${dup}'`)).toEqual({
        dup_of: c,
      });
      expect(readFileSync(cardPaths(root, a).json, "utf8")).toBe(aBefore);
      expect(readFileSync(cardPaths(root, c).json, "utf8")).toBe(cBefore);
    }, 30_000);

    it("8: card rm of an inbox card (D) also removes the link a sealed card (C) had to it", async () => {
      versions();
      const d = card("story", "inbox");
      const c = card("story", "done", ", version = 'V1'");
      expect((await run("link", c, d)).status).toBe(0); // 封存前关联
      const db = openDb(cairnPaths(root).db);
      db.prepare(`UPDATE cards SET locked = 1 WHERE id = '${c}'`).run();
      db.close();
      expect(section((await run("show", c)).stdout, t("card.show.section.links"))).toEqual([
        `│  ${d} story inbox`,
      ]);
      expect(await run("rm", d)).toEqual(success(t("card.removed", { id: d })));
      expect(section((await run("show", c)).stdout, t("card.show.section.links"))).toEqual([]);
      expect(rows(`SELECT target FROM links WHERE object_id = '${c}'`)).toEqual([]);
    }, 30_000);

    // 挡着没结束的也照删, 见 "dependencies only block starting work" 的「删除」
    it("9: card rm of an inbox card (G) blocking a dropped card (H) also removes that dependency", async () => {
      const g = card("story", "inbox");
      const h = card("story", "pool");
      expect((await run("block", h, "--by", g)).status).toBe(0); // H 废弃前加的依赖
      expect((await run("drop", h, "-m", "不做了")).status).toBe(0);
      expect(await run("rm", g)).toEqual(success(t("card.removed", { id: g })));
      expect(blockersOf(h)).toEqual([]);
      expect(section((await run("show", h)).stdout, t("card.show.section.dependencies"))).toEqual(
        [],
      );
    }, 40_000);
  });

  // 依赖只挡开工 (card dev、task start); 依赖和关联一样不受状态限制, 只查对象存在; 删除照删, 结果后面提醒不再被它挡的
  // 测试名前是验收条目的节 (「依赖增删」「删除」) 和序号, 主语是卡片的在这里; Task 那一半和「退回待开始」在 task-commands.test.ts
  describe("dependencies only block starting work", () => {
    /** card show 依赖段里每行的编号, 从上往下 */
    const treeIds = async (id: string) =>
      section((await run("show", id)).stdout, t("card.show.section.dependencies")).map(
        (line) => /[CT]\d+/.exec(line)?.[0],
      );

    it("依赖增删 1: block and unblock work on a done card (A), a card dropped in the pool (B) and a sealed card (C); card show follows", async () => {
      versions();
      const f = card("story", "pool");
      const a = card("story", "done", ", version = 'V2'");
      const b = card("story", "dropped");
      const c = card("story", "done", ", version = 'V1', locked = 1");
      for (const x of [a, b, c]) {
        expect(await run("block", x, "--by", f)).toEqual(
          success(t("common.relations.blocked", { object, id: x, blocker: f })),
        );
        expect(blockersOf(x)).toEqual([f]);
        expect(await treeIds(x)).toEqual([f, x]);
        expect(await run("unblock", x, "--by", f)).toEqual(
          success(t("common.relations.unblocked", { object, id: x, blocker: f })),
        );
        expect(blockersOf(x)).toEqual([]);
        expect(await treeIds(x)).toEqual([]);
      }
    }, 40_000);

    it("依赖增删 3: self, cycle, duplicate, a missing dependency and a missing --by refuse a done (A) and a sealed card (C) exactly as an open one", async () => {
      versions();
      const open = card("story", "pool");
      const a = card("story", "done", ", version = 'V2'");
      const c = card("story", "done", ", version = 'V1', locked = 1");
      for (const x of [open, a, c]) {
        const f = card("story", "pool");
        const g = card("bug", "pool");
        expect((await run("block", x, "--by", f)).status).toBe(0);
        expect((await run("block", g, "--by", x)).status).toBe(0);
        const chain = `${g} ← ${x} ← ${g}`;
        expect([
          (await run("block", x, "--by", x)).stderr,
          (await run("block", x, "--by", g)).stderr,
          (await run("block", x, "--by", f)).stderr,
          (await run("unblock", x, "--by", g)).stderr,
          (await run("block", x, "--by", "C999")).stderr,
        ]).toEqual([
          `${errorLine(t("common.relations.blockSelf", { object, id: x }))}\n`,
          `${errorLine(t("common.store.blockCycle", { blocked: x, blocker: g, chain }))}\n`,
          `${errorLine(t("common.store.alreadyBlocked", { blocked: x, blocker: f }))}\n`,
          `${errorLine(t("common.store.notBlocked", { blocked: x, blocker: g }))}\n`,
          `${errorLine(t("common.store.cardNotFound", { id: "C999" }))}\n`,
        ]);
      }
    }, 60_000);

    it("依赖增删 4: set -n and acceptance add still refuse a done card (A) and a sealed card (C) with the same words", async () => {
      versions();
      const a = card("story", "done", ", version = 'V2'");
      const c = card("story", "done", ", version = 'V1', locked = 1");
      const done = failed(
        t("common.refusal.onlyMaterialAdd", {
          object,
          id: a,
          state: "done",
          command: "card material add",
        }),
      );
      expect(await run("set", a, "-n", "新标题")).toEqual(done);
      expect(await run("acceptance", "add", a, "a1")).toEqual(done);
      const locked = failed(t("card.locked", { id: c }));
      expect(await run("set", c, "-n", "新标题")).toEqual(locked);
      expect(await run("acceptance", "add", c, "a1")).toEqual(locked);
    }, 30_000);

    it("删除 1 / 4: card rm of an inbox card (G) goes ahead and names, in order, the open H and T6 it no longer blocks, not the dropped I", async () => {
      const g = card("story", "inbox");
      const h = card("story", "pool");
      const e = card("story", "developing");
      const db = openDb(cairnPaths(root).db);
      const t6 = createTask(db, root, { cardId: e, title: "待开始" }, "en");
      db.close();
      const i = card("story", "pool");
      seedBlock(h, g);
      seedBlock(t6, g);
      seedBlock(i, g);
      expect((await run("drop", i, "-m", "不做了")).status).toBe(0);
      expect(await run("rm", g)).toEqual(
        success(
          [
            t("card.removed", { id: g }),
            t("common.relations.released", { count: 2, ids: `${h}, ${t6}`, blocker: g }),
          ].join("\n"),
        ),
      );
      expect(existsSync(cardPaths(root, g).dir)).toBe(false);
      for (const x of [h, t6, i]) expect(blockersOf(x)).toEqual([]);
    }, 30_000);

    it("删除 3 / 4: card rm prints no reminder when the card blocks nothing (J) or only finished work", async () => {
      const j = card("story", "inbox");
      expect(await run("rm", j)).toEqual(success(t("card.removed", { id: j })));
      const k = card("story", "inbox");
      const done = card("story", "done");
      const dropped = card("bug", "dropped");
      seedBlock(done, k);
      seedBlock(dropped, k);
      expect(await run("rm", k)).toEqual(success(t("card.removed", { id: k })));
      expect(blockersOf(done)).toEqual([]);
      expect(blockersOf(dropped)).toEqual([]);
    }, 30_000);
  });
});
