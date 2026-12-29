import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type CardState, cardStateName } from "../src/domain/card.ts";
import { TASK_STATES, type TaskState, taskStateName } from "../src/domain/task.ts";
import { delayCard } from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import {
  assignTask,
  commitBackTask,
  dropTask,
  finishTaskDirectly,
  finishTaskWithoutImplementation,
  prepareBackTask,
  removeTask,
  startTask,
  type TaskGaps,
  taskGaps,
  verifyTask,
} from "../src/services/tasks.ts";
import { seenOf } from "../src/services/unchanged.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { listHistory } from "../src/store/db/history.ts";
import { cairnPaths, globalDataPaths, taskPaths } from "../src/store/paths.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import {
  canDoTaskStep,
  TaskActions,
  type TaskStep,
  taskNotAllowed,
  taskSteps,
} from "../src/web/app/components/task-actions.tsx";
import { action, loader } from "../src/web/app/routes/task.tsx";
import type { TaskRequest } from "../src/web/app/task-request.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// Task 页推进状态: 每个状态的按钮和用例层对得上, 点不了的原因, 点了就执行的几步写了什么

let fake: FakeProject;
let db: Db;
let ctx: Ctx;
const realHome = process.env.HOME;

beforeEach(() => {
  fake = fakeInit();
  const home = join(fake.base, "home");
  process.env.HOME = home;
  mkdirSync(globalDataPaths(home).dir, { recursive: true });
  rememberProject(home, fake.root);
  db = openDb(cairnPaths(fake.root).db);
  ctx = { db, root: fake.root, home };
});

afterEach(() => {
  process.env.HOME = realHome;
  initI18n("en");
  db.close();
  fake.cleanup();
});

function cardIn(state: CardState): string {
  const id = createCard(db, fake.root, { type: "story", title: "登录页改版" });
  setCard(id, state);
  return id;
}

const setCard = (id: string, state: CardState) =>
  db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, id);

/** 造一个停在这个状态、有实施文档的 Task */
function taskIn(state: TaskState, card = cardIn("developing")): string {
  const id = createTask(db, fake.root, { cardId: card, title: "搭页面" }, "en");
  db.prepare("UPDATE tasks SET state = ? WHERE id = ?").run(state, id);
  writeFileSync(taskPaths(fake.root, card, id).implementation, "# 实施记录\n");
  return id;
}

const stateOf = (id: string) =>
  db.prepare("SELECT state FROM tasks WHERE id = ?").pluck().get(id) as TaskState | undefined;
const moves = (id: string) =>
  listHistory(db, "task", id).map(({ from_state, to_state }) => `${from_state} → ${to_state}`);

describe("the steps of every state", () => {
  /** 列出一个状态的按钮和菜单 */
  const steps = (state: TaskState, card: CardState = "developing") => {
    const { buttons, menu } = taskSteps(state, card);
    return `${buttons.join(" ")} | ${menu.join(" ")}`;
  };

  it("are the buttons from left to right, then the menu", () => {
    expect(Object.fromEntries(TASK_STATES.map((state) => [state, steps(state)]))).toEqual({
      todo: "remove start | ",
      doing: "verify | finishDirectly revert drop",
      verifying: "back check finish | revert drop",
      done: "revert | ",
      dropped: " | ",
    });
    expect([steps("done", "validating"), steps("done", "done"), steps("done", "dropped")]).toEqual([
      "revert | ",
      " | ",
      " | ",
    ]);
  });

  /** 执行每一步对应的用例 */
  function run(step: TaskStep, id: string): unknown {
    switch (step) {
      case "start":
        return startTask(ctx, id);
      case "verify":
        return verifyTask(ctx, id);
      case "finish":
        return finishTaskWithoutImplementation(ctx, id, "都对");
      case "finishDirectly":
        return finishTaskDirectly(ctx, id, "都对");
      case "back":
        return commitBackTask(ctx, prepareBackTask(ctx, id, "doing").row, "doing", "还差一处");
      case "revert":
        return commitBackTask(ctx, prepareBackTask(ctx, id, "todo").row, "todo", "重做");
      case "drop":
        return dropTask(ctx, id, "不做了");
      case "remove":
        return removeTask(ctx, id);
    }
  }

  const STEPS: TaskStep[] = [
    "start",
    "verify",
    "finish",
    "finishDirectly",
    "back",
    "revert",
    "drop",
    "remove",
  ];

  it.each([
    ...TASK_STATES.map((state): [TaskState, CardState] => [state, "developing"]),
    ["done", "done"] as [TaskState, CardState],
  ])("in %s, with the card in %s: exactly these really work", (state, cardState) => {
    const works = STEPS.filter((step) => {
      const card = cardIn(cardState);
      const id = taskIn(state, card);
      try {
        run(step, id);
      } catch {
        return false;
      }
      // 已经在验证中时再提交验证, 不报错也什么都不做
      return stateOf(id) !== state;
    });
    expect(works).toEqual(STEPS.filter((step) => canDoTaskStep(step, state, cardState)));
  });

  it("lets a check result be set only while verifying", () => {
    const allowed = TASK_STATES.filter((state) => {
      try {
        assignTask(ctx, taskIn(state), { assignee: "user", result: "passed", worktree: null });
        return true;
      } catch {
        return false;
      }
    });
    expect(allowed).toEqual(["verifying"]);
    expect(TASK_STATES.filter((state) => canDoTaskStep("check", state, "developing"))).toEqual(
      allowed,
    );
  });
});

describe("why a button cannot be used", () => {
  const nothing: TaskGaps = {
    card: { id: "C1", state: "developing" },
    blockedBy: [],
    noImplementation: false,
  };
  const inState = (state: CardState) => ({ card: { id: "C1", state } });

  /** 画出页头右边的几样: 原因, 每个按钮和能不能点 */
  const drawn = (state: TaskState, gaps: Partial<TaskGaps> = {}) => {
    const html = renderToStaticMarkup(
      createElement(TaskActions, {
        state,
        gaps: { ...nothing, ...gaps },
        assignment: null,
        onStep: () => {},
        onCheck: () => {},
      }),
    );
    return {
      reason: html.match(/<p[^>]*>(.*?)<\/p>/)?.[1],
      buttons: [...html.matchAll(/<button([^>]*)>([^<]+)<\/button>/g)].map(
        ([, attributes, name]) => `${name}${/ disabled=""/.test(attributes ?? "") ? " (off)" : ""}`,
      ),
    };
  };

  it.each(["en", "zh-CN"] as const)("is written next to the button, in %s", (language) => {
    initI18n(language);
    const [remove, start] = [t("web.step.remove"), t("web.step.start")];
    const [verify, back, finish] = [t("web.step.verify"), t("web.step.back"), t("web.step.finish")];
    const [revert, check] = [t("web.step.revert"), t("web.step.startCheck")];
    const notDeveloping = t("web.gap.cardNotDeveloping", { id: "C1" });
    expect(drawn("todo")).toEqual({ reason: undefined, buttons: [remove, start] });
    expect(drawn("todo", { blockedBy: ["T2"] })).toEqual({
      reason: t("web.gap.blockedBy", { ids: "T2" }),
      buttons: [remove, `${start} (off)`],
    });
    expect(drawn("todo", inState("discussing"))).toEqual({
      reason: notDeveloping,
      buttons: [remove, `${start} (off)`],
    });
    // 没有实施文档照样能提交验证
    expect(drawn("doing", { noImplementation: true })).toEqual({
      reason: undefined,
      buttons: [verify],
    });
    expect(drawn("doing", inState("ready"))).toEqual({
      reason: notDeveloping,
      buttons: [`${verify} (off)`],
    });
    // 没有实施文档照样能完成
    expect(drawn("verifying", { noImplementation: true })).toEqual({
      reason: undefined,
      buttons: [back, check, finish],
    });
    expect(drawn("verifying", inState("ready"))).toEqual({
      reason: notDeveloping,
      buttons: [back, `${check} (off)`, `${finish} (off)`],
    });
    // 卡片推迟了照样能撤销实现, 确认中的不行
    expect(drawn("done", inState("ready"))).toEqual({ reason: undefined, buttons: [revert] });
    expect(drawn("done", inState("validating"))).toEqual({
      reason: t("web.gap.cardValidating", { id: "C1" }),
      buttons: [`${revert} (off)`],
    });
  });

  it("lists every blocker, and joins several kinds", () => {
    initI18n("zh-CN");
    expect(drawn("todo", { blockedBy: ["T2", "C3"], ...inState("discussing") }).reason).toBe(
      "被 T2、C3 挡住，C1 不在开发中",
    );
    expect(drawn("verifying", { noImplementation: true, ...inState("ready") }).reason).toBe(
      "C1 不在开发中",
    );
  });

  it("comes with the page", async () => {
    const card = cardIn("discussing");
    const id = createTask(db, fake.root, { cardId: card, title: "搭页面" }, "en");
    const blocker = cardIn("pool");
    addBlock(db, id, blocker);
    const params = { project: FAKE_ID, task: id };
    expect((await loader({ params } as unknown as LoaderFunctionArgs)).gaps).toEqual({
      card: { id: card, state: "discussing" },
      blockedBy: [blocker],
      noImplementation: true,
    });
  });
});

describe("the steps without a dialog", () => {
  const submit = (id: string, body: TaskRequest) => {
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/tasks/${id}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return action({
      request,
      params: { project: FAKE_ID, task: id },
    } as unknown as ActionFunctionArgs);
  };
  /** 页面打开时带着的样子 */
  const seenOnPage = async (id: string) =>
    (await loader({ params: { project: FAKE_ID, task: id } } as unknown as LoaderFunctionArgs))
      .seen;
  /** 页面照现在的样子怎么说做不了, gaps 是页面上的, 可以是旧的 */
  const saysNow = (id: string, step: TaskStep | "check", gaps = taskGaps(ctx, id)) =>
    taskNotAllowed({ id, gaps }, step, seenOf(ctx, "task", id));

  it.each([
    ["start", "todo", "doing"],
    ["verify", "doing", "verifying"],
  ] as const)("%s moves the task and records it once", async (what, from, to) => {
    const id = taskIn(from);
    expect(await submit(id, { what, seen: await seenOnPage(id) })).toEqual({
      kind: "done",
      value: { id, from, to },
    });
    expect([stateOf(id), moves(id)]).toEqual([to, [`${from} → ${to}`]]);
    expect(seenOf(ctx, "task", id).assignment).toBeNull();
  });

  it.each(["passed", "failed", null] as const)(
    "check marks the task as %s by the user, and keeps the worktree",
    async (result) => {
      const id = taskIn("verifying");
      assignTask(ctx, id, { assignee: "subagent", result: null, worktree: "/tmp/wt/t1" });
      expect(await submit(id, { what: "check", seen: await seenOnPage(id), result })).toEqual({
        kind: "done",
        value: { id, state: "verifying" },
      });
      expect(seenOf(ctx, "task", id).assignment).toEqual({
        assignee: "user",
        result,
        worktree: "/tmp/wt/t1",
      });
      expect([stateOf(id), moves(id)]).toEqual(["verifying", []]);
    },
  );

  it("check keeps the worktree when the mark was cleared by a delay", async () => {
    const card = cardIn("developing");
    const id = taskIn("verifying", card);
    assignTask(ctx, id, { assignee: "subagent", result: null, worktree: "/tmp/wt/t1" });
    delayCard(ctx, card, "下版再做");
    expect(seenOf(ctx, "task", id).assignment).toBeNull();
    setCard(card, "developing");
    await submit(id, { what: "check", seen: await seenOnPage(id), result: "failed" });
    expect(seenOf(ctx, "task", id).assignment).toEqual({
      assignee: "user",
      result: "failed",
      worktree: "/tmp/wt/t1",
    });
  });

  it("check is refused when the card is not developing, and says why", async () => {
    const card = cardIn("developing");
    const id = taskIn("verifying", card);
    setCard(card, "ready");
    const seen = await seenOnPage(id);
    expect(await submit(id, { what: "check", seen, result: "passed" })).toEqual({
      kind: "refused",
      reason: t("common.refusalFact.devCardFirst", {
        card,
        state: "ready",
        can: t("task.can.assign"),
      }),
    });
    expect(seenOf(ctx, "task", id).assignment).toBeNull();
  });

  it("check leaves the worktree empty when there was no mark", async () => {
    const id = taskIn("verifying");
    await submit(id, { what: "check", seen: await seenOnPage(id), result: "passed" });
    expect(seenOf(ctx, "task", id).assignment).toEqual({
      assignee: "user",
      result: "passed",
      worktree: null,
    });
  });

  it("does not start once something blocks it, and says what", async () => {
    const id = taskIn("todo");
    const seen = await seenOnPage(id);
    const gaps = taskGaps(ctx, id);
    const blocker = taskIn("todo");
    addBlock(db, id, blocker);
    const now = seenOf(ctx, "task", id);
    expect(await submit(id, { what: "start", seen })).toEqual({ kind: "changed", now });
    expect([stateOf(id), moves(id)]).toEqual(["todo", []]);
    expect(saysNow(id, "start", gaps)).toBe(t("web.gap.blockedBy", { ids: blocker }));
  });

  it("does not submit twice, and says where the task is now", async () => {
    const id = taskIn("doing");
    const seen = await seenOnPage(id);
    verifyTask(ctx, id);
    const now = seenOf(ctx, "task", id);
    expect(await submit(id, { what: "verify", seen })).toEqual({ kind: "changed", now });
    expect([stateOf(id), moves(id)]).toEqual(["verifying", ["doing → verifying"]]);
    expect(saysNow(id, "verify")).toBe(
      t("web.toast.now", { id, state: taskStateName("verifying") }),
    );
  });

  it("does not set a check result over one the page has not seen, until asked again", async () => {
    const id = taskIn("verifying");
    const old = await seenOnPage(id);
    assignTask(ctx, id, { assignee: "user", result: "failed", worktree: null });
    const pass = (seen: typeof old) => submit(id, { what: "check", seen, result: "passed" });
    const now = seenOf(ctx, "task", id);
    expect(await pass(old)).toEqual({ kind: "changed", now });
    expect(seenOf(ctx, "task", id)).toEqual(now);
    // 还在验证中, 没有别的原因, 页面说状态已更新
    expect(saysNow(id, "check")).toBeUndefined();
    expect(await pass(await seenOnPage(id))).toEqual({
      kind: "done",
      value: { id, state: "verifying" },
    });
    expect(seenOf(ctx, "task", id).assignment?.result).toBe("passed");
  });

  it("says what the page now shows: the task, the card, or why it cannot be done", () => {
    const card = cardIn("developing");
    const [verifying, done] = [taskIn("verifying", card), taskIn("done", card)];
    expect(saysNow(verifying, "finish")).toBeUndefined();
    expect(saysNow(done, "revert")).toBeUndefined();
    rmSync(taskPaths(fake.root, card, verifying).implementation);
    expect(saysNow(verifying, "finish")).toBeUndefined();
    const gaps = taskGaps(ctx, verifying);
    setCard(card, "ready");
    expect(saysNow(verifying, "finish", gaps)).toBe(t("web.gap.cardNotDeveloping", { id: card }));
    expect(saysNow(verifying, "check", gaps)).toBe(t("web.gap.cardNotDeveloping", { id: card }));
    expect(saysNow(verifying, "back")).toBeUndefined();
    setCard(card, "validating");
    expect(saysNow(done, "revert")).toBe(t("web.gap.cardValidating", { id: card }));
    setCard(card, "done");
    expect(saysNow(done, "revert")).toBe(
      t("web.toast.now", { id: card, state: cardStateName("done") }),
    );
    // 不是因为卡片结束了才没有的, 写 Task 的
    expect(saysNow(done, "finish")).toBe(
      t("web.toast.now", { id: done, state: taskStateName("done") }),
    );
  });

  it("carries the reason when the rules do not allow it", async () => {
    const id = taskIn("todo", cardIn("discussing"));
    const result = await submit(id, { what: "start", seen: await seenOnPage(id) });
    let reason: string | undefined;
    try {
      startTask(ctx, id);
    } catch (error) {
      reason = (error as Error).message;
    }
    expect(result).toEqual({ kind: "refused", reason });
    expect([stateOf(id), moves(id)]).toEqual(["todo", []]);
  });

  it("says so when the task is gone", async () => {
    const id = taskIn("todo");
    const seen = await seenOnPage(id);
    removeTask(ctx, id);
    expect(await submit(id, { what: "start", seen })).toEqual({ kind: "gone", id });
  });
});
