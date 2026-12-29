import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { commitBackCard, delayCard } from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import {
  commitBackTask,
  finishTaskDirectly,
  finishTaskWithoutImplementation,
  prepareBackTask,
  taskGaps,
} from "../src/services/tasks.ts";
import { createNewVersion } from "../src/services/versions.ts";
import { nextCheckRecord } from "../src/store/check-records.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { getRowById } from "../src/store/db/cards.ts";
import { openDb } from "../src/store/db/db.ts";
import { addFlag } from "../src/store/db/flags.ts";
import { releaseVersion } from "../src/store/db/versions.ts";
import { cairnDataPaths, cairnPaths, taskPaths } from "../src/store/paths.ts";
import { readTask, writeTask } from "../src/store/schemas/task.ts";
import { fixedT, t } from "../src/utils/i18n.ts";
import { cairn, cairnInHome } from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { refusalOf } from "./utils/refused.ts";
import { errorLine, failed, ok, success, successLine } from "./utils/result.ts";

// task add / start / verify / done / back / drop / rm / block / unblock / link / unlink
// back 缺参数时的提问用伪终端测 (utils/pty.ts), 用例层直接调函数测

describe("task commands", () => {
  let fakeProject: FakeProject;
  let root: string;
  // 依赖、关联和拒绝的句子里说的是 Task
  const object = t("common.object.task");

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  /** 在库里直接摆好一张卡的状态, 绕过命令 */
  function card(state: string, extra = ""): string {
    const db = openDb(cairnPaths(root).db);
    const id = createCard(db, root, { type: "story", title: `story ${state}` });
    db.prepare(`UPDATE cards SET state = '${state}' ${extra} WHERE id = '${id}'`).run();
    db.close();
    return id;
  }

  /** 摆好一个 Task 的状态 */
  function task(cardId: string, state: string, extra = ""): string {
    const db = openDb(cairnPaths(root).db);
    const id = createTask(db, root, { cardId, title: `task ${state}` }, "en");
    db.prepare(`UPDATE tasks SET state = '${state}' ${extra} WHERE id = '${id}'`).run();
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

  /** 开库调一次用例, 用完关掉 */
  function withCtx<T>(use: (ctx: Ctx) => T): T {
    const db = openDb(cairnPaths(root).db);
    try {
      return use({ db, root, home: fakeProject.base });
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

  /** V1 已发布成 0.1.0, V2 没发布 */
  function versions(): void {
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "y", "首版");
    createNewVersion({ db, root, home: fakeProject.base }, "y", "二版");
    releaseVersion(db, "V1", "0.1.0");
    db.close();
  }

  /** 挡着它的, 按加入先后 */
  function blockersOf(id: string): string[] {
    return rows<{ blocker_id: string }>(
      `SELECT blocker_id FROM blocks WHERE blocked_id = '${id}' ORDER BY rowid`,
    ).map((r) => r.blocker_id);
  }

  /** show 输出里某一节 (标题行之后、以 │ 开头的行); 没有这一节是 [] */
  function section(stdout: string, title: string): string[] {
    const lines = stdout.split("\n");
    const start = lines.indexOf(title);
    if (start === -1) return [];
    const end = lines.findIndex((line, i) => i > start && !line.startsWith("│"));
    return lines.slice(start + 1, end);
  }

  const state = (id: string) =>
    query<{ state: string }>(`SELECT state FROM tasks WHERE id = '${id}'`).state;
  const run = (...args: string[]) => cairn(root, "task", ...args);

  /** Task 换状态后打的 Success 行, 不带换行 */
  const moved = (id: string, from: string, to: string) =>
    successLine(t("task.moved", { id, from, to }));

  /** Task 已结束, 只剩 material add 能用的报错 */
  const onlyMaterialAdd = (id: string, state: string) =>
    failed(
      t("common.refusal.onlyMaterialAdd", { object, id, state, command: "task material add" }),
    );

  it("add needs the card in discussing or developing, writes task.json and the handoff template, wires -b / -l", async () => {
    const c = card("discussing");
    const other = card("pool");
    const r = await run("add", c, "推送时间计算", "-d", "到期前一天 20:00");
    expect(r.status).toBe(0);
    const paths = taskPaths(root, c, "T1");
    expect(r.stdout).toBe(
      `${successLine(t("task.added", { id: "T1", card: c }))}\n  ${paths.handoff}\n`,
    );
    expect(readTask(paths.json)).toEqual({
      title: "推送时间计算",
      description: "到期前一天 20:00",
    });
    // 项目没设项目语言, 交接单按输出语言 (英文) 写
    const text = fixedT("en");
    expect(readFileSync(paths.handoff, "utf8")).toBe(
      [
        "# T1 推送时间计算",
        "",
        `## ${text("task.handoff.scope")}`,
        "",
        `## ${text("task.handoff.whatToDo")}`,
        "",
        `## ${text("task.handoff.verification")}`,
        "",
        `## ${text("task.handoff.constraints")}`,
        "",
      ].join("\n"),
    );
    // 不记 history
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);

    const wired = await run("add", c, "点开跳转", "-b", "t1", "-l", other);
    expect(wired.stdout.split("\n").slice(2)).toEqual([
      successLine(t("common.relations.blocked", { object, id: "T2", blocker: "T1" })),
      successLine(t("common.relations.linked", { object, id: "T2", target: other })),
      "",
    ]);

    // -b 指向不存在的对象: 整条拒绝, Task 不建
    const bad = await run("add", c, "x", "-b", "T99");
    expect(bad.stderr).toBe(`${errorLine(t("common.store.taskNotFound", { id: "T99" }))}\n`);
    expect(existsSync(taskPaths(root, c, "T3").dir)).toBe(false);
    expect(query<{ n: number }>("SELECT count(*) AS n FROM tasks").n).toBe(2);

    // -l 只收编号: 网址整条拒绝, Task 不建
    expect(await run("add", c, "x", "-l", other, "-l", "https://x.y/z")).toEqual(
      failed(t("common.store.notCardOrTask", { reference: "https://x.y/z" })),
    );
    expect(existsSync(taskPaths(root, c, "T3").dir)).toBe(false);
    expect(query<{ n: number }>("SELECT count(*) AS n FROM tasks").n).toBe(2);
    expect(rows("SELECT object_id, target FROM links")).toEqual([
      { object_id: "T2", target: other },
    ]);

    expect(await run("add", other, "x")).toEqual(
      failed(
        t("task.cardCannotAddTasks", {
          id: other,
          state: t("card.state.pool"),
          allowed: `${t("card.state.discussing")} | ${t("card.state.developing")}`,
        }),
      ),
    );
    const sealed = card("done", ", locked = 1");
    expect((await run("add", sealed, "x")).stderr).toBe(
      `${errorLine(t("card.locked", { id: sealed }))}\n`,
    );
  }, 40_000);

  it("start needs the card developing, todo state and no open blockers", async () => {
    const discussing = card("discussing");
    const early = task(discussing, "todo");
    expect(await run("start", early)).toEqual(
      failed(
        t("common.refusal.devCardFirstDiscussing", {
          card: discussing,
          state: "discussing",
          can: t("task.can.start"),
        }),
      ),
    );
    const c = card("developing");
    const blocker = task(c, "todo");
    const taskId = task(c, "todo");
    await run("block", taskId, "--by", blocker);
    expect(await run("start", taskId)).toEqual(
      failed(`${t("task.cannotStart", { id: taskId })}\n${t("task.blockedBy", { id: blocker })}`),
    );
    expect(state(taskId)).toBe("todo");
    await run("unblock", taskId, "--by", blocker);
    expect((await run("start", taskId)).stdout).toBe(`${moved(taskId, "todo", "doing")}\n`);
    expect(state(taskId)).toBe("doing");
    expect(await run("start", taskId)).toEqual(
      failed(t("task.cannot.start", { id: taskId, state: "doing", allowed: "todo" })),
    );
    // 挡住它的 Task 结束了就不算
    const t2 = task(c, "todo");
    await run("block", t2, "--by", blocker);
    const db = openDb(cairnPaths(root).db);
    db.prepare(`UPDATE tasks SET state = 'dropped' WHERE id = '${blocker}'`).run();
    db.close();
    expect((await run("start", t2)).status).toBe(0);
  }, 40_000);

  it("start: a dropped blocker lets go, its open upstream does not take over", async () => {
    // taskId ← 废弃的 Task ← upstream 卡片: 废弃即放行, 上游没结束也不挡 taskId
    const c = card("developing");
    const upstream = card("pool");
    const dropped = task(c, "todo");
    const taskId = task(c, "todo");
    await run("block", taskId, "--by", dropped);
    await run("block", dropped, "--by", upstream);
    const db = openDb(cairnPaths(root).db);
    db.prepare(`UPDATE tasks SET state = 'dropped' WHERE id = '${dropped}'`).run();
    db.close();
    expect((await run("start", taskId)).stdout).toBe(`${moved(taskId, "todo", "doing")}\n`);
    expect(state(taskId)).toBe("doing");
  }, 40_000);

  it("verify moves doing → verifying once and says to hand it over; the second run only shows and says how to finish", async () => {
    const c = card("developing");
    const taskId = task(c, "doing");
    const paths = taskPaths(root, c, taskId);
    writeTask(paths.json, {
      title: "x",
      verification: ["20:00 前后各推一次", { tag: "样例", text: "验收.md" }],
    });
    const items = [
      t("task.show.section.verification"),
      "│  1. 20:00 前后各推一次",
      "│  2. [样例] 验收.md",
      t("common.checkRecord", { path: nextCheckRecord(paths.checks) }),
    ];
    const handedOver = [
      moved(taskId, "doing", "verifying"),
      ...items,
      t("task.verification.handOver"),
      "",
    ].join("\n");
    expect((await run("verify", taskId)).stdout).toBe(handedOver);
    expect(state(taskId)).toBe("verifying");
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(1);
    expect((await run("verify", taskId)).stdout).toBe(
      [
        successLine(t("task.alreadyVerifying", { id: taskId })),
        ...items,
        t("task.verification.next", { id: taskId }),
        "",
      ].join("\n"),
    );
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(1);
    // 退回实现中再交, 又是第一次的样子
    expect((await run("back", taskId, "-m", "没过", "--to", "doing")).status).toBe(0);
    expect((await run("verify", taskId)).stdout).toBe(handedOver);

    const empty = task(c, "doing");
    expect((await run("verify", empty)).stdout.split("\n")[1]).toBe(t("task.verification.none"));
    const todo = task(c, "todo");
    expect(await run("verify", todo)).toEqual(
      failed(t("task.cannot.verify", { id: todo, state: "todo", allowed: "doing | verifying" })),
    );
  }, 40_000);

  // 核对记录在 checks/ 里一轮一个文件; 测试名前的编号是验收条目的节和序号
  describe("check records", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /** 在 Task 的 checks/ 里放文件, 内容随意; 返回绝对路径 */
    function put(cardId: string, id: string, ...names: string[]): string[] {
      const { checks } = taskPaths(root, cardId, id);
      mkdirSync(checks, { recursive: true });
      return names.map((name) => {
        writeFileSync(join(checks, name), "随便写的");
        return join(checks, name);
      });
    }

    it.each(["verifying", "done"])(
      "1.1 / 1.2 / 1.8: show of a %s task draws them as a section after materials; without records nothing is said",
      async (taskState) => {
        const c = card("developing");
        const taskId = task(c, taskState);
        const show = async () => (await run("show", taskId)).stdout;
        const title = t("task.show.section.checkRecords");
        const without = (await show()).split("\n");
        expect(without).not.toContain(title);
        const [second, first] = put(c, taskId, "2026-12-22-round-2.md", "2026-12-20-round-1.md");
        // materials 段是最后一段, 后面只剩空行、task.json 的路径和结尾
        expect((await show()).split("\n")).toEqual([
          ...without.slice(0, -2),
          title,
          `│  ${second}`,
          `│  ${first}`,
          "",
          ...without.slice(-2),
        ]);
        expect((await cairn(root, "lint", taskId)).status).toBe(0);
      },
    );

    it("2.1 / 2.2 / 2.5: verify prints the next round and makes no folder; same path until it is written", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 0, 30) });
      const c = card("developing");
      const taskId = task(c, "verifying");
      const { checks } = taskPaths(root, c, taskId);
      const expected = (round: number) =>
        success(
          [
            t("task.alreadyVerifying", { id: taskId }),
            t("task.verification.none"),
            t("common.checkRecord", { path: join(checks, `2026-12-24-round-${round}.md`) }),
            t("task.verification.next", { id: taskId }),
          ].join("\n"),
        );
      expect(await run("verify", taskId)).toEqual(expected(1));
      expect(await run("verify", taskId)).toEqual(expected(1));
      expect(existsSync(checks)).toBe(false);
      put(c, taskId, "2026-12-20-round-1.md", "2026-12-22-round-2.md", "随手记.md");
      expect(await run("verify", taskId)).toEqual(expected(3));
    });
  });

  it("done needs verifying state and implementation.md, writes the conclusion, reminds when the card's tasks are all finished", async () => {
    const c = card("developing");
    const taskId = task(c, "verifying");
    const other = task(c, "doing");
    const paths = taskPaths(root, c, taskId);
    expect(await run("done", taskId, "-m", "过了")).toEqual(
      failed(`${t("task.noImplementation", { id: taskId })}\n${paths.implementation}`),
    );
    writeFileSync(paths.implementation, "# done\n");
    expect((await run("done", taskId, "-m", "过了")).stdout).toBe(
      `${moved(taskId, "verifying", "done")}\n`,
    );
    expect(
      query<{ message: string }>(`SELECT message FROM history WHERE object_id = '${taskId}'`)
        .message,
    ).toBe("过了");
    expect(await run("done", taskId, "-m", "x")).toEqual(
      failed(t("task.cannot.finish", { id: taskId, state: "done", allowed: "verifying" })),
    );
    // 实现中的不能直接完成, 要先进验证中
    expect((await run("done", other, "-m", "x")).stderr).toBe(
      `${errorLine(t("common.refusal.verifyTaskFirst", { task: other }))}\n`,
    );
    // 最后一个 Task 完成时提醒 card validate
    const db = openDb(cairnPaths(root).db);
    db.prepare(`UPDATE tasks SET state = 'verifying' WHERE id = '${other}'`).run();
    db.close();
    writeFileSync(taskPaths(root, c, other).implementation, "# done\n");
    expect((await run("done", other, "-m", "也过了")).stdout).toBe(
      `${moved(other, "verifying", "done")}\n${t("task.allFinished", { card: c })}\n`,
    );
  }, 40_000);

  const historyOf = (id: string) =>
    rows(`SELECT from_state, to_state, message FROM history WHERE object_id = '${id}'`);

  describe("finishing a verifying task without implementation.md", () => {
    const finish = (id: string) =>
      withCtx((ctx) => finishTaskWithoutImplementation(ctx, id, "都对"));

    it("goes from verifying to done, while task done refuses the same task", async () => {
      const c = card("developing");
      const id = task(c, "verifying");
      expect(await run("done", id, "-m", "都对")).toEqual(
        failed(`${t("task.noImplementation", { id })}\n${taskPaths(root, c, id).implementation}`),
      );
      expect([state(id), historyOf(id)]).toEqual(["verifying", []]);
      expect(finish(id.toLowerCase())).toEqual({
        move: { id, from: "verifying", to: "done" },
        cardId: c,
        cardFinished: true,
      });
      expect([state(id), historyOf(id)]).toEqual([
        "done",
        [{ from_state: "verifying", to_state: "done", message: "都对" }],
      ]);
    });

    it.each(["ready", "discussing", "validating"])("refuses while the card is %s", (cardState) => {
      const c = card(cardState);
      const id = task(c, "verifying");
      expect(refusalOf(() => finish(id)).refusal).toEqual({
        kind: "devCardFirst",
        card: c,
        state: cardState,
        step: "finish",
      });
      expect([state(id), historyOf(id)]).toEqual(["verifying", []]);
    });

    it("refuses a doing task in the same words as task done", () => {
      const id = task(card("developing"), "doing");
      expect(refusalOf(() => finish(id)).refusal).toEqual({ kind: "verifyTaskFirst", task: id });
      expect(state(id)).toBe("doing");
    });

    it.each(["todo", "done", "dropped"])("refuses a task in %s", (from) => {
      const id = task(card("developing"), from);
      expect(() => finish(id)).toThrow(
        new Error(t("task.cannot.finish", { id, state: from, allowed: "verifying" })),
      );
      expect([state(id), historyOf(id)]).toEqual([from, []]);
    });

    it("refuses a locked task", () => {
      const id = task(card("developing"), "verifying", ", locked = 1");
      expect(() => finish(id)).toThrow(new Error(t("task.locked", { id })));
    });
  });

  describe("finishing a doing task directly", () => {
    const finish = (id: string) => withCtx((ctx) => finishTaskDirectly(ctx, id, "不用验证"));

    it("goes from doing to done with one history row and keeps the mark", () => {
      const c = card("developing");
      const id = task(c, "doing", ", assignee = 'agent'");
      task(c, "todo");
      expect(finish(id.toLowerCase())).toEqual({
        move: { id, from: "doing", to: "done" },
        cardId: c,
        cardFinished: false,
      });
      expect(query(`SELECT state, assignee FROM tasks WHERE id = '${id}'`)).toEqual({
        state: "done",
        assignee: "agent",
      });
      expect(historyOf(id)).toEqual([
        { from_state: "doing", to_state: "done", message: "不用验证" },
      ]);
    });

    it("says so when it was the last open task of the card; dropped ones do not count", () => {
      const c = card("developing");
      const id = task(c, "doing");
      task(c, "done");
      task(c, "dropped");
      expect(finish(id).cardFinished).toBe(true);
      expect(query(`SELECT state FROM cards WHERE id = '${c}'`)).toEqual({ state: "developing" });
    });

    it.each(["ready", "discussing", "validating"])("refuses while the card is %s", (cardState) => {
      const c = card(cardState);
      const id = task(c, "doing");
      expect(refusalOf(() => finish(id)).refusal).toEqual({
        kind: "devCardFirst",
        card: c,
        state: cardState,
        step: "finish",
      });
      expect(state(id)).toBe("doing");
      expect(historyOf(id)).toEqual([]);
    });

    it.each(["todo", "verifying", "done", "dropped"])("refuses a task in %s", (from) => {
      const c = card("developing");
      const id = task(c, from);
      expect(() => finish(id)).toThrow(
        new Error(t("task.cannot.finish", { id, state: from, allowed: "doing" })),
      );
      expect(state(id)).toBe(from);
      expect(historyOf(id)).toEqual([]);
    });

    it("refuses a locked task", () => {
      const id = task(card("developing"), "doing", ", locked = 1");
      expect(() => finish(id)).toThrow(new Error(t("task.locked", { id })));
    });
  });

  describe("what a task is missing", () => {
    const gaps = (id: string) => withCtx((ctx) => taskGaps(ctx, id));

    it("the card not developing, every open blocker and no implementation.md at once", () => {
      const c = card("discussing");
      const id = task(c, "todo");
      const other = card("pool");
      const blocker = task(c, "doing");
      for (const by of [other, card("done"), blocker, task(c, "dropped")]) seedBlock(id, by);
      expect(gaps(id.toLowerCase())).toEqual({
        card: { id: c, state: "discussing" },
        blockedBy: [other, blocker],
        noImplementation: true,
      });
    });

    it("nothing when the task can go on", () => {
      const c = card("developing");
      const id = task(c, "doing");
      writeFileSync(taskPaths(root, c, id).implementation, "# done\n");
      expect(gaps(id)).toEqual({
        card: { id: c, state: "developing" },
        blockedBy: [],
        noImplementation: false,
      });
    });
  });

  it("back, drop and rm follow the state table and hint the right command", async () => {
    const c = card("developing");
    const v = task(c, "verifying");
    expect((await run("back", v, "-m", "没高亮")).stdout).toBe(
      `${moved(v, "verifying", "doing")}\n`,
    );
    expect(await run("back", v, "-m", "x", "--to", "doing")).toEqual(
      failed(t("task.canOnlyGoBackTo", { id: v, state: "doing", allowed: "todo" })),
    );
    expect((await run("drop", v, "-m", "方案换了")).stdout).toBe(
      `${moved(v, "doing", "dropped")}\n${t("task.withdrawCode")}\n`,
    );
    expect((await run("drop", v, "-m", "x")).stderr).toBe(
      `${errorLine(t("task.alreadyEnded", { id: v, state: "dropped" }))}\n`,
    );

    const todo = task(c, "todo");
    expect(await run("drop", todo, "-m", "x")).toEqual(
      failed(
        t("common.refusal.useTaskRm", { task: todo, state: "todo", allowed: "doing | verifying" }),
      ),
    );
    const doing = task(c, "doing");
    expect(await run("rm", doing)).toEqual(
      failed(t("common.refusal.useTaskDrop", { task: doing, state: "doing", allowed: "todo" })),
    );
    expect((await run("rm", v)).stderr).toBe(
      `${errorLine(t("task.alreadyFinished", { id: v, state: "dropped" }))}\n`,
    );
    await run("link", todo, c);
    await run("block", todo, "--by", doing); // 它自己被挡着不妨碍删, 这条随它一起没; 挡着别人照删见 "dependencies only block starting work" 的「删除」
    expect((await run("rm", todo)).stdout).toBe(
      `${successLine(t("task.removed", { id: todo }))}\n`,
    );
    expect(existsSync(taskPaths(root, c, todo).dir)).toBe(false);
    expect(query<{ n: number }>(`SELECT count(*) AS n FROM tasks WHERE id = '${todo}'`).n).toBe(0);
    expect(
      query<{ n: number }>(`SELECT count(*) AS n FROM links WHERE object_id = '${todo}'`).n,
    ).toBe(0);
    expect(
      query<{ n: number }>(`SELECT count(*) AS n FROM blocks WHERE blocked_id = '${todo}'`).n,
    ).toBe(0);
    expect((await run("rm", todo)).stderr).toBe(
      `${errorLine(t("common.store.taskNotFound", { id: todo }))}\n`,
    );

    const sealed = task(c, "done", ", locked = 1");
    expect((await run("drop", sealed, "-m", "x")).stderr).toBe(
      `${errorLine(t("task.locked", { id: sealed }))}\n`,
    );
    // 关联不受状态限制: 封存的也能加
    expect((await run("link", sealed, c)).stdout).toBe(
      `${successLine(t("common.relations.linked", { object, id: sealed, target: c }))}\n`,
    );
  }, 40_000);

  it("drop reminds what the task no longer blocks after the withdraw hint", async () => {
    const c = card("developing");
    const taskId = task(c, "doing");
    const other = card("ready");
    const next = task(c, "todo");
    const finished = task(c, "done");
    await run("block", next, "--by", taskId);
    seedBlock(finished, taskId); // 直接摆进库里
    await cairn(root, "card", "block", other, "--by", taskId);
    expect((await run("drop", taskId, "-m", "方案换了")).stdout).toBe(
      [
        moved(taskId, "doing", "dropped"),
        t("task.withdrawCode"),
        t("common.relations.released", { count: 2, ids: `${next}, ${other}`, blocker: taskId }),
        "",
      ].join("\n"),
    );
  }, 40_000);

  it("drop clears the flag of that task only: task show has no badge and the flags table has no row for it", async () => {
    // 卡片推迟过: 它下面没废弃的 Task 都带 delayed, 直接摆进库里
    const c = card("ready");
    const taskId = task(c, "verifying");
    const other = task(c, "doing");
    const db = openDb(cairnPaths(root).db);
    addFlag(db, taskId, "delayed");
    addFlag(db, other, "delayed");
    db.close();
    expect((await run("drop", taskId, "-m", "不要了")).stdout).toBe(
      `${moved(taskId, "verifying", "dropped")}\n${t("task.withdrawCode")}\n`,
    );
    expect((await run("show", taskId)).stdout.split("\n")[0]).toBe(
      `${taskId} task verifying  ${t("task.state.dropped")}`,
    );
    expect(rows("SELECT object_id, flag FROM flags ORDER BY rowid")).toEqual([
      { object_id: other, flag: "delayed" },
    ]);
  }, 30_000);

  it("back to todo works from doing, verifying and done, but not after the card finished or while it validates; started work it blocks is listed after", async () => {
    const c = card("developing");
    const doing = task(c, "doing");
    expect((await run("back", doing, "-m", "撤掉")).stdout).toBe(
      `${moved(doing, "doing", "todo")}\n`,
    );
    const verifying = task(c, "verifying");
    expect((await run("back", verifying, "-m", "撤掉", "--to", "todo")).stdout).toBe(
      `${moved(verifying, "verifying", "todo")}\n`,
    );
    const done = task(c, "done");
    // 挡着的工作已经开工: 照退, 后面列出来
    const other = card("developing");
    const dependent = task(other, "doing");
    await run("block", dependent, "--by", done);
    expect((await run("back", done, "-m", "撤掉")).stdout).toBe(
      [
        moved(done, "done", "todo"),
        t("common.relations.started", { blocker: done }),
        `${dependent} (doing)`,
        "",
      ].join("\n"),
    );
    const todo = task(c, "todo");
    expect((await run("back", todo, "-m", "x")).stderr).toBe(
      `${errorLine(t("task.cannotGoBack", { id: todo, state: "todo" }))}\n`,
    );
    // 卡片在确认中: 先退卡片; 卡片结束了: 不能退
    const validating = card("validating");
    expect((await run("back", task(validating, "done"), "-m", "x")).stderr).toBe(
      `${errorLine(t("common.refusal.backCardFirst", { card: validating }))}\n`,
    );
    const ended = card("done");
    expect((await run("back", task(ended, "done"), "-m", "x")).stderr).toBe(
      `${errorLine(t("task.cardEnded", { id: ended, state: "done" }))}\n`,
    );
  }, 30_000);

  it("back without a terminal needs -m, checked before anything else; --to still defaults to doing", async () => {
    const c = card("developing");
    const v = task(c, "verifying");
    const needs = failed(t("task.backNeedsReason"));
    expect(await run("back", v)).toEqual(needs);
    expect(await run("back", v, "--to", "todo")).toEqual(needs);
    expect(state(v)).toBe("verifying");
    expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);
    // 参数先于状态: 待开始的也报缺 -m; 先于找项目: 不在项目里也一样
    expect(await run("back", task(c, "todo"))).toEqual(needs);
    expect(await cairn(fakeProject.base, "task", "back", "T1")).toEqual(needs);
    // agent 验证没过: 不给 --to 退回实现中
    expect(await run("back", v, "-m", "没过")).toEqual(ok(`${moved(v, "verifying", "doing")}\n`));
  }, 30_000);

  it("prepareBackTask checks before asking; commitBackTask keeps the card checks and returns the started work it blocks", async () => {
    const ctx = { db: openDb(cairnPaths(root).db), root, home: fakeProject.base };
    try {
      const c = card("developing");
      const v = task(c, "verifying");
      const prep = prepareBackTask(ctx, v);
      expect(prep.row.id).toBe(v);
      expect(prep.options).toEqual([
        { state: "doing", allowed: true },
        { state: "todo", allowed: true },
      ]);
      const doing = task(c, "doing");
      expect(prepareBackTask(ctx, doing).options).toEqual([{ state: "todo", allowed: true }]);
      expect(() => prepareBackTask(ctx, doing, "doing")).toThrow(
        t("task.canOnlyGoBackTo", { id: doing, state: "doing", allowed: "todo" }),
      );
      const todo = task(c, "todo");
      expect(() => prepareBackTask(ctx, todo)).toThrow(
        t("task.cannotGoBack", { id: todo, state: "todo" }),
      );
      const sealed = task(c, "done", ", locked = 1");
      expect(() => prepareBackTask(ctx, sealed)).toThrow(t("task.locked", { id: sealed }));
      expect(query<{ n: number }>("SELECT count(*) AS n FROM history").n).toBe(0);

      expect(commitBackTask(ctx, prep.row, "doing", "跳转后没高亮")).toEqual({
        move: { id: v, from: "verifying", to: "doing" },
        started: [],
      });
      expect(state(v)).toBe("doing");
      expect(
        query<{ from_state: string; to_state: string; message: string }>(
          `SELECT from_state, to_state, message FROM history WHERE object_id = '${v}'`,
        ),
      ).toEqual({ from_state: "verifying", to_state: "doing", message: "跳转后没高亮" });

      // 挡着的已开工: 照退, 返回它们; 提交时的检查照旧: 卡片在确认中、卡片已结束
      const done = task(c, "done");
      const dependent = task(card("developing"), "doing");
      await run("block", dependent, "--by", done);
      const donePrep = prepareBackTask(ctx, done);
      expect(commitBackTask(ctx, donePrep.row, "todo", "撤掉")).toEqual({
        move: { id: done, from: "done", to: "todo" },
        started: [{ id: dependent, state: "doing" }],
      });
      expect(state(done)).toBe("todo");
      expect(blockersOf(dependent)).toEqual([done]);
      const validating = card("validating");
      const underValidation = prepareBackTask(ctx, task(validating, "done"));
      expect(
        refusalOf(() => commitBackTask(ctx, underValidation.row, "todo", "x")).refusal,
      ).toEqual({ kind: "backCardFirst", card: validating });
      const finished = card("done");
      const underDone = prepareBackTask(ctx, task(finished, "done"));
      expect(() => commitBackTask(ctx, underDone.row, "todo", "x")).toThrow(
        t("task.cardEnded", { id: finished, state: "done" }),
      );
    } finally {
      ctx.db.close();
    }
  }, 30_000);

  it("block / unblock / link / unlink: cards or tasks as targets, duplicates, cycles, self", async () => {
    const c = card("developing");
    const blocker = card("pool");
    const a = task(c, "todo");
    const b = task(c, "todo");
    expect((await run("block", a, "--by", blocker)).stdout).toBe(
      `${successLine(t("common.relations.blocked", { object, id: a, blocker }))}\n`,
    );
    expect((await run("block", a, "--by", blocker)).stderr).toBe(
      `${errorLine(t("common.store.alreadyBlocked", { blocked: a, blocker }))}\n`,
    );
    expect((await run("block", a, "--by", a)).stderr).toBe(
      `${errorLine(t("common.relations.blockSelf", { object, id: a }))}\n`,
    );
    await run("block", b, "--by", a);
    expect(await run("block", a, "--by", b)).toEqual(
      failed(t("common.store.blockCycle", { blocked: a, blocker: b, chain: `${b} ← ${a} ← ${b}` })),
    );
    expect((await run("block", a, "--by", "nope")).stderr).toBe(
      `${errorLine(t("common.store.notCardOrTask", { reference: "nope" }))}\n`,
    );
    expect((await run("unblock", a, "--by", blocker)).stdout).toBe(
      `${successLine(t("common.relations.unblocked", { object, id: a, blocker }))}\n`,
    );
    expect((await run("unblock", a, "--by", blocker)).stderr).toBe(
      `${errorLine(t("common.store.notBlocked", { blocked: a, blocker }))}\n`,
    );

    expect((await run("link", a, c)).stdout).toBe(
      `${successLine(t("common.relations.linked", { object, id: a, target: c }))}\n`,
    );
    expect((await run("link", a, "T99")).stderr).toBe(
      `${errorLine(t("common.store.taskNotFound", { id: "T99" }))}\n`,
    );
    expect((await run("link", a, c)).stderr).toBe(
      `${errorLine(t("common.store.alreadyLinked", { id: a, target: c }))}\n`,
    );
    // 关联只收编号: 网址报不是编号, 关联不变
    expect(await run("link", a, "https://x.y/z")).toEqual(
      failed(t("common.store.notCardOrTask", { reference: "https://x.y/z" })),
    );
    expect(rows(`SELECT target FROM links WHERE object_id = '${a}'`)).toEqual([{ target: c }]);
    expect((await run("unlink", a, c.toLowerCase())).stdout).toBe(
      `${successLine(t("common.relations.unlinked", { object, id: a, target: c }))}\n`,
    );
    expect((await run("unlink", a, c)).stderr).toBe(
      `${errorLine(t("common.store.notLinked", { id: a, target: c }))}\n`,
    );
  }, 40_000);

  // 缺参数时的提问
  describe("back in a real terminal", () => {
    let term: PtyTerminal;

    beforeEach(() => {
      term = openPty(100, 24);
    });

    afterEach(() => {
      term.dispose();
    });

    it("asks where to and why for a verifying task", async () => {
      const id = task(card("developing"), "verifying");
      term.run(root, "task", "back", id);
      await term.waitFor(t("common.back.question", { id }));
      await term.press("\x1b[B"); // doing → todo
      await term.press("\r");
      await term.waitFor(t("common.back.reason"));
      await term.press("撤掉了");
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("common.back.question", { id })}`,
        "│  todo",
        "│",
        `◇  ${t("common.back.reason")}`,
        "│  撤掉了",
        moved(id, "verifying", "todo"),
      ]);
      expect(state(id)).toBe("todo");
      expect(rows("SELECT object_id, from_state, to_state, message FROM history")).toEqual([
        { object_id: id, from_state: "verifying", to_state: "todo", message: "撤掉了" },
      ]);
    });

    it("asks only why for a doing task; Ctrl-C while typing leaves quietly and the task stays", async () => {
      const id = task(card("developing"), "doing");
      term.run(root, "task", "back", id);
      await term.waitFor(t("common.back.reason"));
      await term.press("撤掉");
      await term.press("\x03");
      expect(await term.exited()).toBe(0);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `■  ${t("common.back.reason")}`,
        "│  撤掉",
        "│",
      ]);
      expect(state(id)).toBe("doing");
      expect(rows("SELECT * FROM history")).toEqual([]);
    });
  });

  // 编号形状的输入大小写都认, 存储、成功提示、报错一律大写; 不是编号形状的原样显示
  describe("lowercase ids", () => {
    const low = (id: string) => id.toLowerCase();

    it("walks a task through its states with lowercase ids and prints uppercase ones", async () => {
      const c = card("developing");
      const taskId = task(c, "todo");
      expect(await run("show", low(taskId))).toEqual(await run("show", taskId));
      expect((await run("show", low(taskId))).status).toBe(0);
      expect((await run("start", low(taskId))).stdout).toBe(`${moved(taskId, "todo", "doing")}\n`);
      expect((await run("verify", low(taskId))).stdout.split("\n")[0]).toBe(
        moved(taskId, "doing", "verifying"),
      );
      expect((await run("back", low(taskId), "-m", "没过")).stdout).toBe(
        `${moved(taskId, "verifying", "doing")}\n`,
      );
      await run("verify", taskId);
      writeFileSync(taskPaths(root, c, taskId).implementation, "# 实施\n");
      expect((await run("done", low(taskId), "-m", "过了")).stdout.split("\n")[0]).toBe(
        moved(taskId, "verifying", "done"),
      );
      expect(state(taskId)).toBe("done");

      const doing = task(c, "doing");
      expect((await run("drop", low(doing), "-m", "方案换了")).stdout).toBe(
        `${moved(doing, "doing", "dropped")}\n${t("task.withdrawCode")}\n`,
      );
      const todo = task(c, "todo");
      expect((await run("rm", low(todo))).stdout).toBe(
        `${successLine(t("task.removed", { id: todo }))}\n`,
      );
      expect(existsSync(taskPaths(root, c, todo).dir)).toBe(false);
    }, 60_000);

    it("add takes a lowercase card id; -b and -l store and print uppercase ids", async () => {
      const c = card("discussing");
      const other = card("pool");
      const r = await run("add", low(c), "第一个");
      expect(r.stdout).toBe(
        `${successLine(t("task.added", { id: "T1", card: c }))}\n  ${taskPaths(root, c, "T1").handoff}\n`,
      );
      expect(query<{ card_id: string }>("SELECT card_id FROM tasks WHERE id = 'T1'").card_id).toBe(
        c,
      );
      const wired = await run("add", low(c), "第二个", "-b", "t1", "-l", low(other));
      expect(wired.stdout.split("\n").slice(2)).toEqual([
        successLine(t("common.relations.blocked", { object, id: "T2", blocker: "T1" })),
        successLine(t("common.relations.linked", { object, id: "T2", target: other })),
        "",
      ]);
      expect(query("SELECT blocked_id, blocker_id FROM blocks")).toEqual({
        blocked_id: "T2",
        blocker_id: "T1",
      });
      expect(query("SELECT object_id, target FROM links")).toEqual({
        object_id: "T2",
        target: other,
      });
    }, 30_000);

    it("block, unblock, link and unlink take lowercase ids on both sides", async () => {
      const c = card("developing");
      const a = task(c, "todo");
      const b = task(c, "todo");
      expect((await run("block", low(a), "--by", low(b))).stdout).toBe(
        `${successLine(t("common.relations.blocked", { object, id: a, blocker: b }))}\n`,
      );
      expect((await run("show", low(a))).stdout).toContain(b);
      expect((await run("unblock", low(a), "--by", low(b))).stdout).toBe(
        `${successLine(t("common.relations.unblocked", { object, id: a, blocker: b }))}\n`,
      );
      expect((await run("link", low(a), low(c))).stdout).toBe(
        `${successLine(t("common.relations.linked", { object, id: a, target: c }))}\n`,
      );
      expect((await run("unlink", low(a), low(c))).stdout).toBe(
        `${successLine(t("common.relations.unlinked", { object, id: a, target: c }))}\n`,
      );
    }, 30_000);

    it("not found shows the id in uppercase; anything else as typed", async () => {
      for (const command of ["show", "start"]) {
        expect(await run(command, "t999")).toEqual(
          failed(t("common.store.taskNotFound", { id: "T999" })),
        );
        expect(await run(command, "foo")).toEqual(
          failed(t("common.store.taskNotFound", { id: "foo" })),
        );
      }
      expect((await run("add", "c999", "x")).stderr).toBe(
        `${errorLine(t("common.store.cardNotFound", { id: "C999" }))}\n`,
      );
    }, 30_000);
  });

  // 看 Task 自己, 已结束 (完成或废弃) 的只能补资料 (task material add)、改关联; 封存的连资料也不能补, 关联照旧
  // 测试名前的编号是验收条目的序号; task edit (第 1 条后半) 要真终端, 在 edit-commands.test.ts
  describe("after the task has finished", () => {
    const seeded = { materials: [{ source: "m1" }, { source: "m2" }], verification: ["v1", "v2"] };

    /** 第 1 条那些命令: 都按 refused 拒绝; block / unblock 不再拒绝, 见 "dependencies only block starting work" */
    async function expectContentRefused(id: string, refused: object) {
      expect(await run("set", id, "-n", "新标题")).toEqual(refused);
      expect(await run("set", id, "-d", "新描述")).toEqual(refused);
      expect(await run("verification", "add", id, "v3")).toEqual(refused);
      expect(await run("verification", "modify", id, "1", "改")).toEqual(refused);
      expect(await run("verification", "rm", id, "1")).toEqual(refused);
    }

    describe.each(["done", "dropped"])("a %s task under a developing card (T1)", (s) => {
      let c: string;
      let taskId: string;
      let json: string;
      let before: string;

      beforeEach(() => {
        c = card("developing");
        taskId = task(c, s);
        json = taskPaths(root, c, taskId).json;
        writeTask(json, { title: `task ${s}`, ...seeded });
        before = readFileSync(json, "utf8");
      });

      it("1: set -n, set -d, verification add / modify / rm are refused; task.json stays", async () => {
        await expectContentRefused(taskId, onlyMaterialAdd(taskId, s));
        expect(readFileSync(json, "utf8")).toBe(before);
      }, 40_000);

      it("2: material add, link and unlink work; material modify / rm / mv are refused", async () => {
        expect(await run("material", "add", taskId, "笔记.md")).toEqual(
          ok("1  m1\n2  m2\n3  笔记.md\n"),
        );
        const refused = onlyMaterialAdd(taskId, s);
        expect(await run("material", "modify", taskId, "1", "改")).toEqual(refused);
        expect(await run("material", "rm", taskId, "1")).toEqual(refused);
        expect(await run("material", "mv", taskId, "3", "--to", "1")).toEqual(refused);
        expect(await run("link", taskId, c)).toEqual(
          success(t("common.relations.linked", { object, id: taskId, target: c })),
        );
        expect(await run("unlink", taskId, c)).toEqual(
          success(t("common.relations.unlinked", { object, id: taskId, target: c })),
        );
        expect(readTask(json)).toEqual({
          title: `task ${s}`,
          materials: [{ source: "m1" }, { source: "m2" }, { source: "笔记.md" }],
          verification: ["v1", "v2"],
        });
      }, 30_000);
    });

    it("3: a doing task (T2) still takes set -d and verification add", async () => {
      const c = card("developing");
      const taskId = task(c, "doing");
      expect(await run("set", taskId, "-d", "新描述")).toEqual(
        success(
          t("common.updated", {
            subject: t("task.subject", { id: taskId }),
            changes: "description → 新描述",
          }),
        ),
      );
      expect(await run("verification", "add", taskId, "v1")).toEqual(ok("1  v1\n"));
      expect(readTask(taskPaths(root, c, taskId).json)).toEqual({
        title: "task doing",
        description: "新描述",
        verification: ["v1"],
      });
    }, 30_000);

    it("4: a done task (T1) goes back to todo, never to doing", async () => {
      const c = card("developing");
      const taskId = task(c, "done");
      expect(await run("back", taskId, "-m", "x", "--to", "doing")).toEqual(
        failed(t("task.canOnlyGoBackTo", { id: taskId, state: "done", allowed: "todo" })),
      );
      expect(await run("back", taskId, "-m", "撤掉了 abc123", "--to", "todo")).toEqual(
        ok(`${moved(taskId, "done", "todo")}\n`),
      );
      expect(state(taskId)).toBe("todo");
    }, 30_000);

    it("5: a done task under a done card (T3) cannot go back, takes material add, refuses the commands in 1", async () => {
      versions();
      const a = card("done", ", version = 'V2'");
      const taskId = task(a, "done");
      const json = taskPaths(root, a, taskId).json;
      writeTask(json, { title: "task done", ...seeded });
      expect(await run("back", taskId, "-m", "x", "--to", "todo")).toEqual(
        failed(t("task.cardEnded", { id: a, state: "done" })),
      );
      expect(state(taskId)).toBe("done");
      expect(await run("material", "add", taskId, "笔记.md")).toEqual(
        ok("1  m1\n2  m2\n3  笔记.md\n"),
      );
      const after = readFileSync(json, "utf8");
      await expectContentRefused(taskId, onlyMaterialAdd(taskId, "done"));
      expect(readFileSync(json, "utf8")).toBe(after);
    }, 40_000);

    it("6: a sealed task (T4) refuses material add and the commands in 1 as locked; link and unlink work", async () => {
      versions();
      const sealedCard = card("done", ", version = 'V1', locked = 1");
      const taskId = task(sealedCard, "done", ", locked = 1");
      const json = taskPaths(root, sealedCard, taskId).json;
      writeTask(json, { title: "task done", ...seeded });
      const before = readFileSync(json, "utf8");
      const locked = failed(t("task.locked", { id: taskId }));
      expect(await run("material", "add", taskId, "笔记.md")).toEqual(locked);
      await expectContentRefused(taskId, locked);
      expect(await run("link", taskId, sealedCard)).toEqual(
        success(t("common.relations.linked", { object, id: taskId, target: sealedCard })),
      );
      expect(await run("unlink", taskId, sealedCard)).toEqual(
        success(t("common.relations.unlinked", { object, id: taskId, target: sealedCard })),
      );
      expect(readFileSync(json, "utf8")).toBe(before);
    }, 40_000);

    it("7: task rm of a todo task delayed with its card (T5) removes its flag too", async () => {
      versions();
      const f = card("developing", ", version = 'V2'");
      const taskId = task(f, "todo");
      expect((await cairn(root, "card", "delay", f, "-m", "下版再做")).status).toBe(0);
      const flags = () => rows(`SELECT object_id, flag FROM flags WHERE object_id = '${taskId}'`);
      expect(flags()).toEqual([{ object_id: taskId, flag: "delayed" }]);
      expect(await run("rm", taskId)).toEqual(success(t("task.removed", { id: taskId })));
      expect(flags()).toEqual([]);
    }, 30_000);

    // 挡着没结束的也照删, 见 "dependencies only block starting work" 的「删除」
    it("8: task rm of a todo task (T6) blocking a dropped T7 removes it, taking T7's dependency with it", async () => {
      const e = card("developing");
      const t6 = task(e, "todo");
      const t7 = task(e, "doing");
      expect((await run("block", t7, "--by", t6)).status).toBe(0); // T7 废弃前加的依赖
      expect((await run("drop", t7, "-m", "方案换了")).status).toBe(0);
      expect(await run("rm", t6)).toEqual(success(t("task.removed", { id: t6 })));
      expect(existsSync(taskPaths(root, e, t6).dir)).toBe(false);
      expect(blockersOf(t7)).toEqual([]);
      expect(rows(`SELECT blocked_id FROM blocks WHERE blocker_id = '${t6}'`)).toEqual([]);
    }, 40_000);
  });

  // 依赖只挡开工 (card dev、task start); Task 的依赖增删只查存在, task rm 照删并提醒不再被它挡的, task back --to todo 照退并列出已经开工的
  // 测试名前是验收条目的节 (「依赖增删」「删除」「退回待开始」) 和序号, 主语是 Task 的在这里; 卡片那一半在 card.test.ts
  describe("dependencies only block starting work", () => {
    /** task show 依赖段里每行的编号, 从上往下 */
    const treeIds = async (id: string) =>
      section((await run("show", id)).stdout, t("task.show.section.dependencies")).map(
        (line) => /[CT]\d+/.exec(line)?.[0],
      );

    it("依赖增删 2: block and unblock work on a done (T1), a dropped (T2) and a sealed task (T4); task show follows", async () => {
      versions();
      const e = card("developing");
      const t1 = task(e, "done");
      const t2 = task(e, "dropped");
      const sealed = card("done", ", version = 'V1', locked = 1");
      const t4 = task(sealed, "done", ", locked = 1");
      const t5 = task(e, "todo");
      for (const x of [t1, t2, t4]) {
        expect(await run("block", x, "--by", t5)).toEqual(
          success(t("common.relations.blocked", { object, id: x, blocker: t5 })),
        );
        expect(blockersOf(x)).toEqual([t5]);
        expect(await treeIds(x)).toEqual([t5, x]);
        expect(await run("unblock", x, "--by", t5)).toEqual(
          success(t("common.relations.unblocked", { object, id: x, blocker: t5 })),
        );
        expect(blockersOf(x)).toEqual([]);
        expect(await treeIds(x)).toEqual([]);
      }
    }, 40_000);

    it("依赖增删 3: self, cycle, duplicate, a missing dependency and a missing --by refuse a done task (T1) exactly as an open one", async () => {
      const e = card("developing");
      for (const x of [task(e, "todo"), task(e, "done")]) {
        const f = task(e, "todo");
        const g = task(e, "todo");
        expect((await run("block", x, "--by", f)).status).toBe(0);
        expect((await run("block", g, "--by", x)).status).toBe(0);
        expect([
          (await run("block", x, "--by", x)).stderr,
          (await run("block", x, "--by", g)).stderr,
          (await run("block", x, "--by", f)).stderr,
          (await run("unblock", x, "--by", g)).stderr,
          (await run("block", x, "--by", "T999")).stderr,
        ]).toEqual(
          [
            t("common.relations.blockSelf", { object, id: x }),
            t("common.store.blockCycle", {
              blocked: x,
              blocker: g,
              chain: `${g} ← ${x} ← ${g}`,
            }),
            t("common.store.alreadyBlocked", { blocked: x, blocker: f }),
            t("common.store.notBlocked", { blocked: x, blocker: g }),
            t("common.store.taskNotFound", { id: "T999" }),
          ].map((text) => `${errorLine(text)}\n`),
        );
      }
    }, 40_000);

    it("依赖增删 4: set -d still refuses a done task (T1) with the same words", async () => {
      const t1 = task(card("developing"), "done");
      expect(await run("set", t1, "-d", "新描述")).toEqual(onlyMaterialAdd(t1, "done"));
    }, 30_000);

    it("删除 2 / 4: task rm of a todo task (T7) goes ahead and names the doing T8 it no longer blocks, not the dropped T9", async () => {
      const e = card("developing");
      const t7 = task(e, "todo");
      const t8 = task(e, "doing");
      const t9 = task(e, "dropped");
      seedBlock(t8, t7);
      seedBlock(t9, t7);
      expect(await run("rm", t7)).toEqual(
        success(
          [
            t("task.removed", { id: t7 }),
            t("common.relations.released", { count: 1, ids: t8, blocker: t7 }),
          ].join("\n"),
        ),
      );
      expect(existsSync(taskPaths(root, e, t7).dir)).toBe(false);
      expect(blockersOf(t8)).toEqual([]);
      expect(blockersOf(t9)).toEqual([]);
    }, 30_000);

    it("删除 3 / 4: task rm prints no reminder when the task blocks only finished work", async () => {
      const e = card("developing");
      const taskId = task(e, "todo");
      const done = task(e, "done");
      const dropped = card("dropped");
      seedBlock(done, taskId);
      seedBlock(dropped, taskId);
      expect(await run("rm", taskId)).toEqual(success(t("task.removed", { id: taskId })));
      expect(blockersOf(done)).toEqual([]);
      expect(blockersOf(dropped)).toEqual([]);
    }, 30_000);

    /** 「退回待开始」的准备: 开发中的 E 下完成的 T1, 按先后挡着完成的 T2、实现中的 T3、待开始的 T5、开发中的 K、技术讨论中的 M (有一个带交接单的 Task) */
    function startedSetup() {
      const e = card("developing");
      const t1 = task(e, "done");
      const t2 = task(e, "done");
      const t3 = task(e, "doing");
      const t5 = task(e, "todo");
      const k = card("developing");
      const m = card("discussing");
      task(m, "todo");
      for (const x of [t2, t3, t5, k, m]) seedBlock(x, t1);
      return { e, t1, t2, t3, t5, k, m };
    }

    it("退回待开始 1 / 4: task back T1 --to todo goes ahead and lists, in order, the started T2, T3 and K, not T5 or M; the dependencies stay", async () => {
      const { t1, t2, t3, t5, k, m } = startedSetup();
      expect(await run("back", t1, "-m", "撤掉了 abc123", "--to", "todo")).toEqual(
        ok(
          [
            moved(t1, "done", "todo"),
            t("common.relations.started", { blocker: t1 }),
            `${t2} (done)`,
            `${t3} (doing)`,
            `${k} (developing)`,
            "",
          ].join("\n"),
        ),
      );
      expect(state(t1)).toBe("todo");
      expect(
        rows<{ blocked_id: string }>(
          `SELECT blocked_id FROM blocks WHERE blocker_id = '${t1}' ORDER BY rowid`,
        ).map((r) => r.blocked_id),
      ).toEqual([t2, t3, t5, k, m]);
      expect(await treeIds(t1)).toEqual([t1, t2, t3, t5, k, m]);
    }, 30_000);

    it("退回待开始 2: afterwards T5 cannot start and M cannot go to developing, both blocked by T1; T3 still verifies and finishes, K still validates and finishes", async () => {
      const { e, t1, t3, t5, k, m } = startedSetup();
      expect((await run("back", t1, "-m", "撤掉了 abc123", "--to", "todo")).status).toBe(0);
      expect(await run("start", t5)).toEqual(
        failed(`${t("task.cannotStart", { id: t5 })}\n${t("task.blockedBy", { id: t1 })}`),
      );
      expect(await cairn(root, "card", "dev", m)).toEqual(
        failed(
          `${t("card.cannotStartDevelopment", { id: m })}\n${t("card.blockedBy", { id: t1 })}`,
        ),
      );
      expect((await run("verify", t3)).status).toBe(0);
      writeFileSync(taskPaths(root, e, t3).implementation, "# 实施\n");
      expect(await run("done", t3, "-m", "过了")).toEqual(
        ok(`${moved(t3, "verifying", "done")}\n`),
      );
      expect((await cairn(root, "card", "validate", k)).status).toBe(0);
      expect((await cairn(root, "card", "done", k, "-m", "确认过了")).status).toBe(0);
      expect(state(t3)).toBe("done");
      expect(query<{ state: string }>(`SELECT state FROM cards WHERE id = '${k}'`).state).toBe(
        "done",
      );
    }, 40_000);

    it("退回待开始 3 / 4: task back T10 --to todo prints no reminder when nothing it blocks has started", async () => {
      const e = card("developing");
      const t10 = task(e, "done");
      seedBlock(task(e, "todo"), t10);
      seedBlock(card("discussing"), t10);
      expect(await run("back", t10, "-m", "撤掉了 abc123", "--to", "todo")).toEqual(
        ok(`${moved(t10, "done", "todo")}\n`),
      );
    }, 30_000);
  });

  // 卡片不在开发中时 task start / verify / done 都拒绝, 先查 Task 自己的状态再查卡片; task back / drop / rm 照常, 见上面和 card.test.ts
  // 测试名前的编号是验收条目的序号
  describe("start, verify and done need the card developing", () => {
    const skipVerify = (id: string) => failed(t("common.refusal.verifyTaskFirst", { task: id }));
    /** Task 的状态记录条数 */
    const taskHistory = () =>
      query<{ n: number }>("SELECT count(*) AS n FROM history WHERE kind = 'task'").n;

    /** V2 里开发中的卡, 下面待开始、实现中、验证中 (没有实施文档) 的 Task 各一个 */
    function developing() {
      versions();
      const c = card("developing", ", version = 'V2'");
      return { c, todo: task(c, "todo"), doing: task(c, "doing"), verifying: task(c, "verifying") };
    }

    it("4: after card delay, start, verify (doing and verifying) and done refuse without (run card dev); the tasks stay", async () => {
      const { c, todo, doing, verifying } = developing();
      expect((await cairn(root, "card", "delay", c, "-m", "下版再做")).status).toBe(0);
      const refused = (can: string) =>
        failed(t("common.refusal.devCardFirst", { card: c, state: "ready", can }));
      expect(await run("start", todo)).toEqual(refused(t("task.can.start")));
      expect(await run("verify", doing)).toEqual(refused(t("task.can.verify")));
      // 已在验证中、平时只显示验证方式的那次也拒绝, 报错和实现中的一样
      expect(await run("verify", verifying)).toEqual(refused(t("task.can.verify")));
      // 卡片先于实施文档查: 没有 implementation.md 也报卡片
      expect(await run("done", verifying, "-m", "x")).toEqual(refused(t("task.can.finish")));
      // Task 自己的状态先查: 实现中的照旧先拒绝跳过验证
      expect(await run("done", doing, "-m", "x")).toEqual(skipVerify(doing));
      expect([todo, doing, verifying].map(state)).toEqual(["todo", "doing", "verifying"]);
      expect(taskHistory()).toBe(0);
    }, 40_000);

    it("10 / 12: picked back into the version, all three refuse with (run card dev); after card dev they go through", async () => {
      const { c, todo, doing, verifying } = developing();
      expect((await cairn(root, "card", "delay", c, "-m", "下版再做")).status).toBe(0);
      expect((await cairn(root, "card", "pick", c, "-i", "V2")).status).toBe(0);
      const refused = (can: string) =>
        failed(t("common.refusal.devCardFirstDiscussing", { card: c, state: "discussing", can }));
      expect(await run("start", todo)).toEqual(refused(t("task.can.start")));
      expect(await run("verify", doing)).toEqual(refused(t("task.can.verify")));
      expect(await run("verify", verifying)).toEqual(refused(t("task.can.verify")));
      expect(await run("done", verifying, "-m", "x")).toEqual(refused(t("task.can.finish")));
      expect(await run("done", doing, "-m", "x")).toEqual(skipVerify(doing));
      expect([todo, doing, verifying].map(state)).toEqual(["todo", "doing", "verifying"]);
      expect(taskHistory()).toBe(0);

      expect((await cairn(root, "card", "dev", c)).status).toBe(0);
      expect(await run("start", todo)).toEqual(ok(`${moved(todo, "todo", "doing")}\n`));
      expect((await run("verify", doing)).stdout.split("\n")[0]).toBe(
        moved(doing, "doing", "verifying"),
      );
      // 卡片查过了才查实施文档
      const { implementation } = taskPaths(root, c, verifying);
      expect(await run("done", verifying, "-m", "过了")).toEqual(
        failed(`${t("task.noImplementation", { id: verifying })}\n${implementation}`),
      );
      writeFileSync(implementation, "# 实施\n");
      expect(await run("done", verifying, "-m", "过了")).toEqual(
        ok(`${moved(verifying, "verifying", "done")}\n`),
      );
      expect([todo, doing, verifying].map(state)).toEqual(["doing", "verifying", "done"]);
    }, 60_000);
  });

  // 标记 Task 是谁在做, 只记录和显示; 测试名前的编号是验收条目第 1 节的序号, 4.x 是第 4 节的
  // 两种语言的提示文字在 task-text.test.ts, 看板的排版在 task-board.test.ts
  describe("assign marks who is working on a task", () => {
    const agentLabel = t("common.assignee.agent");
    const subagentLabel = t("common.assignee.subagent");
    const userLabel = t("common.assignee.user");
    const worktreeLabel = t("task.board.worktree");

    /** 库里记的实施方 */
    const stored = (id: string) =>
      query<{ assignee: string | null; worktree: string | null }>(
        `SELECT assignee, worktree FROM tasks WHERE id = '${id}'`,
      );
    /** task ls -a 里这个 Task 的那一行 */
    const boardLine = async (id: string) =>
      (await run("ls", "-a")).stdout.split("\n").find((line) => line.startsWith(`│  ${id} `));
    /** task show 的标题行和事实行 */
    const head = async (id: string) => (await run("show", id)).stdout.split("\n").slice(0, 2);
    const assigned = (key: "agent" | "subagent" | "user", id: string) =>
      t(`task.assigned.${key}`, { id });
    const cannotAssign = (id: string, state: string) =>
      failed(t("task.cannot.assign", { id, state, allowed: "doing | verifying" }));

    it("1–4: agent, subagent with a worktree, agent again and user each replace the whole mark in task ls and task show", async () => {
      const c = card("developing");
      const id = task(c, "doing");
      const line = `│  ${id} task doing`;
      const title = `${id} task doing  ${t("task.state.doing")}`;
      const facts = `${t("task.show.fact.card")}: ${c} story developing`;
      const unmarked = { board: await boardLine(id), show: await run("show", id) };
      expect(unmarked.board).toBe(line);

      expect(await run("assign", id, "agent")).toEqual(success(assigned("agent", id)));
      expect(await boardLine(id)).toBe(`${line}  ${agentLabel}`);
      expect(await head(id)).toEqual([`${title}   ${agentLabel}`, facts]);

      // 路径不存在, 也不是绝对路径: 原样存、原样显示; 编号小写也认
      const path = "../wt/没有的 文件夹/";
      expect(await run("assign", id.toLowerCase(), "subagent", "--worktree", path)).toEqual(
        success(t("task.assigned.withWorktree", { assigned: assigned("subagent", id), path })),
      );
      expect(stored(id)).toEqual({ assignee: "subagent", worktree: path });
      expect(await boardLine(id)).toBe(`${line}  ${subagentLabel}   ${worktreeLabel}`);
      expect(await head(id)).toEqual([
        `${title}   ${subagentLabel}`,
        `${facts} · ${t("task.show.fact.worktree")}: ${path}`,
      ]);

      expect(await run("assign", id, "agent")).toEqual(success(assigned("agent", id)));
      expect(stored(id)).toEqual({ assignee: "agent", worktree: null });
      expect(await boardLine(id)).toBe(`${line}  ${agentLabel}`);
      expect(await head(id)).toEqual([`${title}   ${agentLabel}`, facts]);

      expect((await run("assign", id, "subagent", "--worktree", path)).status).toBe(0);
      // 人在做的也存, 实现中不显示, 和没标过的一样
      expect(await run("assign", id, "user")).toEqual(success(assigned("user", id)));
      expect(stored(id)).toEqual({ assignee: "user", worktree: null });
      expect({ board: await boardLine(id), show: await run("show", id) }).toEqual(unmarked);
    });

    it("5: user with --worktree is refused before looking for a project, any other <who> by commander; the mark stays", async () => {
      const id = task(card("developing"), "doing");
      expect((await run("assign", id, "subagent", "--worktree", "/wt/a")).status).toBe(0);
      const refused = failed(t("task.worktreeNeedsAgent"));
      expect(await run("assign", id, "user", "--worktree", "/wt/b")).toEqual(refused);
      expect(
        await cairn(fakeProject.base, "task", "assign", id, "user", "--worktree", "/wt/b"),
      ).toEqual(refused);
      expect(await run("assign", id, "bot")).toEqual({
        stdout: "",
        stderr:
          "error: command-argument value 'bot' is invalid for argument 'who'. Allowed choices are agent, subagent, user.\n",
        status: 1,
      });
      expect(stored(id)).toEqual({ assignee: "subagent", worktree: "/wt/a" });
    });

    it("6: a todo, done or dropped task is refused with its state, a sealed one as locked, a missing one as not found", async () => {
      const c = card("developing");
      for (const s of ["todo", "done", "dropped"]) {
        const id = task(c, s);
        expect(await run("assign", id, "agent")).toEqual(cannotAssign(id, s));
        expect(await run("assign", id, "user")).toEqual(cannotAssign(id, s));
        expect(stored(id)).toEqual({ assignee: null, worktree: null });
      }
      const sealed = task(card("done"), "done", ", locked = 1");
      expect(await run("assign", sealed, "agent")).toEqual(
        failed(t("task.locked", { id: sealed })),
      );
      expect(await run("assign", "T99", "agent")).toEqual(
        failed(t("common.store.taskNotFound", { id: "T99" })),
      );
    });

    it("7: takes a verifying task; delaying the card clears the mark, and refuses a new one until the card is developing again", async () => {
      versions();
      const c = card("developing", ", version = 'V2'");
      const verifying = task(c, "verifying");
      const doing = task(c, "doing");
      expect(await run("assign", verifying, "agent")).toEqual(
        success(t("task.assigned.verifyingAgent", { id: verifying })),
      );
      const path = "/wt/a";
      expect((await run("assign", doing, "subagent", "--worktree", path)).status).toBe(0);
      expect((await cairn(root, "card", "delay", c, "-m", "下版再做")).status).toBe(0);
      expect((await head(verifying))[0]).toBe(
        `${verifying} task verifying  ${t("task.state.verifying")}   ${t("task.flag.delayed")}`,
      );
      // 标记没了, 路径还看得到, 看板上不显示
      const facts = (version: string[]) =>
        [`${t("task.show.fact.card")}: ${c} story developing`, ...version].join(" · ");
      const worktree = `${t("task.show.fact.worktree")}: ${path}`;
      expect(await head(doing)).toEqual([
        `${doing} task doing  ${t("task.state.doing")}   ${t("task.flag.delayed")}`,
        facts([worktree]),
      ]);
      expect((await run("ls", "-s", "doing")).stdout.split("\n").slice(2)).toEqual([
        `${c} story developing  ${t("card.type.story")}   ${t("task.board.delayed")}`,
        `│  ${doing} task doing`,
        "",
      ]);

      const can = t("task.can.assign");
      for (const who of ["agent", "subagent", "user"]) {
        expect(await run("assign", doing, who)).toEqual(
          failed(t("common.refusal.devCardFirst", { card: c, state: "ready", can })),
        );
      }
      expect((await cairn(root, "card", "pick", c, "-i", "V2")).status).toBe(0);
      expect(await run("assign", doing, "agent")).toEqual(
        failed(t("common.refusal.devCardFirstDiscussing", { card: c, state: "discussing", can })),
      );
      expect(stored(doing)).toEqual({ assignee: null, worktree: path });
      expect((await cairn(root, "card", "dev", c)).status).toBe(0);
      expect((await head(doing))[1]).toBe(facts([`${t("task.show.fact.version")}: V2`, worktree]));
      expect(await run("assign", doing, "agent")).toEqual(success(assigned("agent", doing)));
    });

    it("leaving development clears what agents and subagents are on, in the same step as the state; marks of the user and worktrees stay", async () => {
      versions();
      type Leave = [from: string, leave: (ctx: Ctx, id: string) => unknown];
      const toDiscussing = (ctx: Ctx, id: string) =>
        commitBackCard(ctx, getRowById(ctx.db, id), "discussing", "做法要换");
      const cases: Leave[] = [
        ["developing", (ctx, id) => delayCard(ctx, id, "下版再做")],
        ["developing", toDiscussing],
        ["validating", toDiscussing],
      ];
      for (const [from, leave] of cases) {
        const c = card(from, ", version = 'V2'");
        const other = task(card("developing"), "doing", ", assignee = 'agent'");
        const marks = [
          ["doing", "'agent', worktree = '/wt/a'"],
          ["verifying", "'subagent', worktree = '/wt/b'"],
          ["verifying", "'user', worktree = '/wt/c'"],
          ["verifying", "'user', check_result = 'passed', worktree = '/wt/d'"],
          ["verifying", "'user', check_result = 'failed', worktree = NULL"],
        ] as const;
        const ids = marks.map(([state, mark]) => task(c, state, `, assignee = ${mark}`));
        const all = () =>
          ids.map((id) =>
            query(`SELECT assignee, check_result, worktree FROM tasks WHERE id = '${id}'`),
          );
        const before = all();
        const db = openDb(cairnPaths(root).db);
        const ctx = { db, root } as Ctx;
        // 清标记那一步失败时, 状态也不变
        db.exec(
          "CREATE TRIGGER broken BEFORE UPDATE OF assignee ON tasks BEGIN SELECT RAISE(ABORT, 'broken'); END",
        );
        expect(() => leave(ctx, c)).toThrow("broken");
        expect([getRowById(db, c).state, all()]).toEqual([from, before]);
        db.exec("DROP TRIGGER broken");

        leave(ctx, c);
        db.close();
        expect(all()).toEqual([
          { assignee: null, check_result: null, worktree: "/wt/a" },
          { assignee: null, check_result: null, worktree: "/wt/b" },
          ...before.slice(2),
        ]);
        expect(stored(other).assignee).toBe("agent");
      }
    });

    it("going back to developing keeps every mark", async () => {
      const c = card("validating");
      const mark = "assignee = 'subagent', worktree = '/wt/a'";
      const id = task(c, "verifying", `, ${mark}`);
      expect(
        (await cairn(root, "card", "back", c, "-m", "漏了一处", "--to", "developing")).status,
      ).toBe(0);
      expect(stored(id)).toEqual({ assignee: "subagent", worktree: "/wt/a" });
    });

    it("refuses a task whose card is being validated", async () => {
      const c = card("validating");
      const id = task(c, "verifying");
      expect(await run("assign", id, "user", "--passed")).toEqual(
        failed(
          t("common.refusal.devCardFirst", {
            card: c,
            state: "validating",
            can: t("task.can.assign"),
          }),
        ),
      );
    });

    it("8: entering verifying, going back to doing and back to todo each clear the mark and the worktree; done and dropped keep them and show neither", async () => {
      const c = card("developing");
      const id = task(c, "doing");
      const mark = { assignee: "subagent", worktree: "/wt/a" };
      const none = { assignee: null, worktree: null };
      const bare = `│  ${id} task doing`;
      const facts = `${t("task.show.fact.card")}: ${c} story developing`;
      const assignSubagent = async (who: string) =>
        expect((await run("assign", who, "subagent", "--worktree", "/wt/a")).status).toBe(0);

      // 进验证中: 标记和路径都没了, 由接手的重新标; 已经在验证中再跑一次 verify 不动标记
      await assignSubagent(id);
      expect((await run("verify", id)).status).toBe(0);
      expect(stored(id)).toEqual(none);
      expect(await boardLine(id)).toBe(bare);
      expect(await head(id)).toEqual([`${id} task doing  ${t("task.state.verifying")}`, facts]);
      await assignSubagent(id);
      expect((await run("verify", id)).status).toBe(0);
      expect(stored(id)).toEqual(mark);
      expect(await boardLine(id)).toBe(`${bare}  ${subagentLabel}   ${worktreeLabel}`);

      // 退回实现中
      expect((await run("back", id, "-m", "没过", "--to", "doing")).status).toBe(0);
      expect(stored(id)).toEqual(none);
      expect(await boardLine(id)).toBe(bare);
      expect(await head(id)).toEqual([`${id} task doing  ${t("task.state.doing")}`, facts]);

      // 退回待开始, 重新开工后没有标记
      await assignSubagent(id);
      expect((await run("back", id, "-m", "撤掉", "--to", "todo")).status).toBe(0);
      expect(stored(id)).toEqual(none);
      expect((await run("start", id)).status).toBe(0);
      expect(await boardLine(id)).toBe(bare);

      // 完成、废弃之后数据留着, 标记和路径都不显示; 完成的退回待开始时清掉
      expect((await run("verify", id)).status).toBe(0);
      await assignSubagent(id);
      writeFileSync(taskPaths(root, c, id).implementation, "# 实施\n");
      expect((await run("done", id, "-m", "过了")).status).toBe(0);
      expect(stored(id)).toEqual(mark);
      expect(await boardLine(id)).toBe(bare);
      expect(await head(id)).toEqual([`${id} task doing  ${t("task.state.done")}`, facts]);
      expect((await run("back", id, "-m", "撤掉", "--to", "todo")).status).toBe(0);
      expect(stored(id)).toEqual(none);

      const dropped = task(c, "doing");
      await assignSubagent(dropped);
      expect((await run("drop", dropped, "-m", "不要了")).status).toBe(0);
      expect(stored(dropped)).toEqual(mark);
      expect(await boardLine(dropped)).toBe(`│  ${dropped} task doing`);
      expect(await head(dropped)).toEqual([
        `${dropped} task doing  ${t("task.state.dropped")}`,
        facts,
      ]);
    });

    it("user shows Needs Manual Action only while verifying; it is cleared like the others and unshown once done", async () => {
      const c = card("developing");
      const id = task(c, "doing");
      const bare = `│  ${id} task doing`;
      const facts = `${t("task.show.fact.card")}: ${c} story developing`;
      expect(await run("assign", id, "user")).toEqual(success(assigned("user", id)));
      expect(await boardLine(id)).toBe(bare);
      expect(await head(id)).toEqual([`${id} task doing  ${t("task.state.doing")}`, facts]);

      expect((await run("verify", id)).status).toBe(0);
      expect(stored(id)).toEqual({ assignee: null, worktree: null });
      expect(await boardLine(id)).toBe(bare);
      // 换掉带路径的标记: 路径也没了
      expect((await run("assign", id, "subagent", "--worktree", "/wt/a")).status).toBe(0);
      expect(await run("assign", id, "user")).toEqual(
        success(t("task.assigned.verifyingUser", { id })),
      );
      expect(stored(id)).toEqual({ assignee: "user", worktree: null });
      expect(await boardLine(id)).toBe(`${bare}  ${userLabel}`);
      expect(await head(id)).toEqual([
        `${id} task doing  ${t("task.state.verifying")}   ${userLabel}`,
        facts,
      ]);

      expect((await run("back", id, "-m", "没过")).status).toBe(0);
      expect(stored(id)).toEqual({ assignee: null, worktree: null });
      expect(await boardLine(id)).toBe(bare);

      expect((await run("verify", id)).status).toBe(0);
      expect((await run("assign", id, "user")).status).toBe(0);
      writeFileSync(taskPaths(root, c, id).implementation, "# 实施\n");
      expect((await run("done", id, "-m", "过了")).status).toBe(0);
      expect(await boardLine(id)).toBe(bare);
      expect((await head(id))[0]).toBe(`${id} task doing  ${t("task.state.done")}`);
    });

    it("9: a task never marked goes through start, verify and done; marking writes no history but updates updated_at", async () => {
      const c = card("developing");
      const id = task(c, "todo");
      writeFileSync(taskPaths(root, c, id).implementation, "# 实施\n");
      expect((await run("start", id)).status).toBe(0);
      expect((await run("verify", id)).status).toBe(0);
      expect((await run("done", id, "-m", "过了")).status).toBe(0);
      expect(stored(id)).toEqual({ assignee: null, worktree: null });

      const marked = task(c, "doing", ", updated_at = '2000-01-01'");
      for (const who of ["agent", "subagent", "user"]) {
        expect((await run("assign", marked, who)).status).toBe(0);
      }
      expect(rows(`SELECT * FROM history WHERE object_id = '${marked}'`)).toEqual([]);
      const { updated_at } = query<{ updated_at: string }>(
        `SELECT updated_at FROM tasks WHERE id = '${marked}'`,
      );
      expect(updated_at > "2000-01-01").toBe(true);
    });

    it("4.1 / 4.2: agents may run it by default; set to deny it refuses agents and still runs for the user", async () => {
      const id = task(card("developing"), "doing");
      const home = join(fakeProject.base, "home");
      const agent = { AI_AGENT: "test-agent" };
      mkdirSync(home);
      expect(await cairnInHome(home, agent, root, "task", "assign", id, "agent")).toEqual(
        success(assigned("agent", id)),
      );
      writeFileSync(
        cairnDataPaths(home, FAKE_ID).configure,
        JSON.stringify({ commands: { "task assign": "deny" } }),
      );
      expect(await cairnInHome(home, agent, root, "task", "assign", id, "subagent")).toEqual(
        failed(t("common.permission.denied", { command: "task assign" })),
      );
      expect(stored(id)).toEqual({ assignee: "agent", worktree: null });
      expect(await cairnInHome(home, {}, root, "task", "assign", id, "user")).toEqual(
        success(assigned("user", id)),
      );
    });
  });

  // 验证中标成 user 时说明核成什么样; 测试名前的编号是验收条目的序号
  describe("assign user takes the check result", () => {
    const stored = (id: string) =>
      query<{ assignee: string | null; check_result: string | null; worktree: string | null }>(
        `SELECT assignee, check_result, worktree FROM tasks WHERE id = '${id}'`,
      );
    const none = { assignee: null, check_result: null, worktree: null };
    /** task ls -a 里这个 Task 的那一行 */
    const boardLine = async (id: string) =>
      (await run("ls", "-a")).stdout.split("\n").find((line) => line.startsWith(`│  ${id} `));
    /** task show 的标题行 */
    const title = async (id: string) => (await run("show", id)).stdout.split("\n")[0];

    it("2: --passed, --failed and neither each replace the label in task ls and task show; the result does not outlive the mark", async () => {
      const id = task(card("developing"), "verifying");
      const steps = [
        [["user", "--passed"], "passed", "passed", t("common.assignee.passed")],
        [["user", "--failed"], "failed", "failed", t("common.assignee.failed")],
        [["user"], "verifyingUser", null, t("common.assignee.user")],
        [["user", "--passed"], "passed", "passed", t("common.assignee.passed")],
        [["agent"], "verifyingAgent", null, t("common.assignee.agent")],
        [["subagent"], "verifyingSubagent", null, t("common.assignee.subagent")],
        [["user"], "verifyingUser", null, t("common.assignee.user")],
      ] as const;
      for (const [args, key, result, label] of steps) {
        expect(await run("assign", id, ...args)).toEqual(
          success(t(`task.assigned.${key}`, { id })),
        );
        expect(stored(id)).toEqual({ assignee: args[0], check_result: result, worktree: null });
        expect([await boardLine(id), await title(id)]).toEqual([
          `│  ${id} task verifying  ${label}`,
          `${id} task verifying  ${t("task.state.verifying")}   ${label}`,
        ]);
      }
      expect(rows(`SELECT * FROM history WHERE object_id = '${id}'`)).toEqual([]);
    });

    it("4: a result needs user and a verifying task, the two exclude each other; the mark stays", async () => {
      const c = card("developing");
      const verifying = task(c, "verifying");
      expect((await run("assign", verifying, "user", "--failed")).status).toBe(0);
      const refused = failed(t("common.checkResult.needsUser"));
      expect(await run("assign", verifying, "agent", "--passed")).toEqual(refused);
      expect(await run("assign", verifying, "subagent", "--failed")).toEqual(refused);
      expect(await run("assign", verifying, "user", "--passed", "--failed")).toEqual({
        stdout: "",
        stderr: "error: option '--passed' cannot be used with option '--failed'\n",
        status: 1,
      });
      expect(stored(verifying)).toEqual({
        assignee: "user",
        check_result: "failed",
        worktree: null,
      });

      const doing = task(c, "doing");
      expect((await run("assign", doing, "subagent", "--worktree", "/wt/a")).status).toBe(0);
      for (const result of ["--passed", "--failed"]) {
        expect(await run("assign", doing, "user", result)).toEqual(
          failed(t("task.resultNeedsVerifying")),
        );
      }
      expect(stored(doing)).toEqual({
        assignee: "subagent",
        check_result: null,
        worktree: "/wt/a",
      });
      // 状态本来就不能标的, 先报状态
      const todo = task(c, "todo");
      expect(await run("assign", todo, "user", "--passed")).toEqual(
        failed(t("task.cannot.assign", { id: todo, state: "todo", allowed: "doing | verifying" })),
      );
    });

    it("5 / 6: back and verify again leaves no label; done takes either result and shows none", async () => {
      const c = card("developing");
      const id = task(c, "verifying");
      expect((await run("assign", id, "user", "--failed")).status).toBe(0);
      expect((await run("back", id, "-m", "x", "--to", "doing")).status).toBe(0);
      expect(stored(id)).toEqual(none);
      expect((await run("verify", id)).status).toBe(0);
      expect(stored(id)).toEqual(none);
      expect(await boardLine(id)).toBe(`│  ${id} task verifying`);

      for (const result of ["passed", "failed"]) {
        const own = task(c, "verifying");
        writeFileSync(taskPaths(root, c, own).implementation, "# 实施\n");
        expect((await run("assign", own, "user", `--${result}`)).status).toBe(0);
        expect((await run("done", own, "-m", "x")).status).toBe(0);
        // 完成之后数据留着、不显示
        expect(stored(own)).toEqual({ assignee: "user", check_result: result, worktree: null });
        expect([await boardLine(own), await title(own)]).toEqual([
          `│  ${own} task verifying`,
          `${own} task verifying  ${t("task.state.done")}`,
        ]);
      }
    });
  });
});
