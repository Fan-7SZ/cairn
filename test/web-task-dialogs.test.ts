import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  ShouldRevalidateFunctionArgs,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CardState } from "../src/domain/card.ts";
import { TASK_STATES, type TaskAssignment, type TaskState } from "../src/domain/task.ts";
import type { Ctx } from "../src/services/context.ts";
import { taskGaps, verifyTask } from "../src/services/tasks.ts";
import { type Seen, seenOf } from "../src/services/unchanged.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { listHistory } from "../src/store/db/history.ts";
import { cairnPaths, globalDataPaths, taskPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { workStepOf } from "../src/web/app/components/saved-task-dialogs.tsx";
import { skippedCheck } from "../src/web/app/components/state-dialogs.tsx";
import { type TaskStep, taskNotAllowed } from "../src/web/app/components/task-actions.tsx";
import { action, loader, shouldRevalidate } from "../src/web/app/routes/task.tsx";
import type { TaskRequest } from "../src/web/app/task-request.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// Task 页要弹框的几步: 提交后写进库的结果, 页面旧了不执行, 弹框里提醒什么、列出什么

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
  db.close();
  fake.cleanup();
});

const setCard = (id: string, state: CardState) =>
  db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, id);
const setTask = (id: string, state: TaskState) =>
  db.prepare("UPDATE tasks SET state = ? WHERE id = ?").run(state, id);

function cardIn(state: CardState, title = "登录页改版"): string {
  const id = createCard(db, fake.root, { type: "story", title });
  setCard(id, state);
  return id;
}

/** 造一个停在这个状态、有实施文档的 Task */
function taskIn(state: TaskState, card = cardIn("developing"), title = "搭页面"): string {
  const id = createTask(db, fake.root, { cardId: card, title }, "en");
  setTask(id, state);
  writeFileSync(taskPaths(fake.root, card, id).implementation, "# 实施记录\n");
  return id;
}

const params = (id: string) => ({ project: FAKE_ID, task: id });

const pageOf = async (id: string) =>
  loader({ params: params(id) } as unknown as LoaderFunctionArgs);

const submit = (id: string, body: TaskRequest) => {
  const request = new Request(`http://127.0.0.1/${FAKE_ID}/tasks/${id}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return action({ request, params: params(id) } as unknown as ActionFunctionArgs);
};

/** 描述库里记下的一个 Task: 状态, 和每次状态变化连同写的话 */
const saved = (id: string) => ({
  state: db.prepare("SELECT state FROM tasks WHERE id = ?").pluck().get(id),
  history: listHistory(db, "task", id).map(
    ({ from_state, to_state, message }) => `${from_state} → ${to_state}: ${message}`,
  ),
});

const cardOf = (id: string) => taskGaps(ctx, id).card.id;

/** 六种操作和各自从哪个状态开始 */
const STEPS: { step: TaskStep; from: TaskState; request: (seen: Seen) => TaskRequest }[] = [
  {
    step: "finish",
    from: "verifying",
    request: (seen) => ({ what: "finish", seen, conclusion: "  都对\n" }),
  },
  {
    step: "finishDirectly",
    from: "doing",
    request: (seen) => ({ what: "finishDirectly", seen, conclusion: "  都对\n" }),
  },
  {
    step: "back",
    from: "verifying",
    request: (seen) => ({ what: "back", seen, reason: "  还差一处\n" }),
  },
  { step: "revert", from: "done", request: (seen) => ({ what: "revert", seen, reason: " 重做 " }) },
  { step: "drop", from: "doing", request: (seen) => ({ what: "drop", seen, reason: " 不做了 " }) },
  { step: "remove", from: "todo", request: (seen) => ({ what: "remove", seen }) },
];

describe("what the dialogs save", () => {
  it.each([
    ["finish", "verifying"],
    ["finishDirectly", "doing"],
  ] as const)("%s ends a task from %s with the conclusion", async (what, from) => {
    const id = taskIn(from);
    const card = cardOf(id);
    taskIn("todo", card);
    const { seen } = await pageOf(id);
    expect(await submit(id, { what, seen, conclusion: "  都对\n" })).toEqual({
      kind: "done",
      value: { move: { id, from, to: "done" }, cardId: card, cardFinished: false },
    });
    expect(saved(id)).toEqual({ state: "done", history: [`${from} → done: 都对`] });
  });

  it.each([
    ["finish", "verifying"],
    ["finishDirectly", "doing"],
  ] as const)("%s tells when it was the last open task of the card", async (what, from) => {
    const id = taskIn(from);
    const card = cardOf(id);
    taskIn("done", card);
    taskIn("dropped", card);
    const { seen } = await pageOf(id);
    expect(await submit(id, { what, seen, conclusion: "都对" })).toEqual({
      kind: "done",
      value: { move: { id, from, to: "done" }, cardId: card, cardFinished: true },
    });
    // 卡片不跟着推进
    expect(taskGaps(ctx, id).card.state).toBe("developing");
  });

  it("back moves a verifying task to doing with the reason", async () => {
    const id = taskIn("verifying");
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "back", seen, reason: "  还差一处\n" })).toEqual({
      kind: "done",
      value: { id, from: "verifying", to: "doing" },
    });
    expect(saved(id)).toEqual({ state: "doing", history: ["verifying → doing: 还差一处"] });
  });

  it.each(["doing", "verifying", "done"] as const)(
    "revert moves a task from %s to todo, and keeps the implementation notes",
    async (from) => {
      const id = taskIn(from);
      const { seen } = await pageOf(id);
      expect(await submit(id, { what: "revert", seen, reason: " 重做 " })).toEqual({
        kind: "done",
        value: { id, from, to: "todo" },
      });
      expect(saved(id)).toEqual({ state: "todo", history: [`${from} → todo: 重做`] });
      expect(existsSync(taskPaths(fake.root, cardOf(id), id).implementation)).toBe(true);
    },
  );

  it.each(["doing", "verifying"] as const)(
    "drop ends a task from %s with the reason",
    async (from) => {
      const id = taskIn(from);
      const { seen } = await pageOf(id);
      expect(await submit(id, { what: "drop", seen, reason: " 不做了 " })).toEqual({
        kind: "done",
        value: { id, from, to: "dropped" },
      });
      expect(saved(id)).toEqual({ state: "dropped", history: [`${from} → dropped: 不做了`] });
    },
  );

  it("remove deletes the task and its whole directory", async () => {
    const id = taskIn("todo");
    const { dir } = taskPaths(fake.root, cardOf(id), id);
    expect(existsSync(dir)).toBe(true);
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "remove", seen })).toEqual({
      kind: "done",
      value: { id, released: [] },
    });
    expect([saved(id).state, existsSync(dir)]).toEqual([undefined, false]);
  });
});

describe("a page that is out of date", () => {
  /** 页面照现在的样子怎么说做不了, 还能做时是 undefined */
  const saysNow = (id: string, step: TaskStep) =>
    taskNotAllowed({ id, gaps: taskGaps(ctx, id) }, step, seenOf(ctx, "task", id));

  it.each(STEPS)("$step does nothing when only the card has changed", async (each) => {
    const id = taskIn(each.from);
    const { seen } = await pageOf(id);
    const before = saved(id);
    setCard(cardOf(id), "ready");
    expect(await submit(id, each.request(seen))).toEqual({
      kind: "changed",
      now: { ...seen, cardState: "ready" },
    });
    expect(saved(id)).toEqual(before);
    // 完成要卡片在开发中, 关掉弹框写原因; 其他的留着再确认
    expect(saysNow(id, each.step)).toBe(
      each.step === "finish" || each.step === "finishDirectly"
        ? t("web.gap.cardNotDeveloping", { id: cardOf(id) })
        : undefined,
    );
  });

  it.each(STEPS)("$step does nothing when only a dependent has started", async (each) => {
    const id = taskIn(each.from);
    const dependent = taskIn("todo");
    addBlock(db, dependent, id);
    const { seen } = await pageOf(id);
    const before = saved(id);
    setTask(dependent, "doing");
    expect(await submit(id, each.request(seen))).toEqual({
      kind: "changed",
      now: { ...seen, startedDependents: [dependent] },
    });
    expect(saved(id)).toEqual(before);
    expect(saysNow(id, each.step)).toBeUndefined();
    // 重读以后再点一次就执行
    const { seen: latest } = await pageOf(id);
    expect((await submit(id, each.request(latest))).kind).toBe("done");
  });

  it.each(["drop", "remove"] as const)(
    "%s goes on when a dependent that has not started was added",
    async (step) => {
      const each = STEPS.find((one) => one.step === step) as (typeof STEPS)[number];
      const id = taskIn(each.from);
      const { seen } = await pageOf(id);
      addBlock(db, taskIn("todo"), id);
      expect((await submit(id, each.request(seen))).kind).toBe("done");
    },
  );

  it("asks again when the task went back and was verified again", async () => {
    const id = taskIn("doing");
    verifyTask(ctx, id);
    const { seen } = await pageOf(id);
    const back = await submit(id, { what: "back", seen, reason: "还差一处" });
    expect(back.kind).toBe("done");
    verifyTask(ctx, id);
    const result = await submit(id, { what: "finish", seen, conclusion: "都对" });
    expect(result).toEqual({ kind: "changed", now: seenOf(ctx, "task", id) });
    expect(saved(id).state).toBe("verifying");
    expect(saysNow(id, "finish")).toBeUndefined();
  });
});

describe("what the dialogs show", () => {
  it("reminds of a missing or failed check only", () => {
    const by = (
      assignee: TaskAssignment["assignee"],
      result: TaskAssignment["result"],
    ): TaskAssignment => ({ assignee, result, worktree: null });
    expect([
      skippedCheck(null),
      skippedCheck(by("user", "failed")),
      skippedCheck(by("user", "passed")),
      skippedCheck(by("user", null)),
    ]).toEqual(["check", "failedCheck", undefined, undefined]);
  });

  it("says verifying only while verifying", () => {
    expect(TASK_STATES.map((state) => `${state}: ${workStepOf(state)}`)).toEqual([
      "todo: implement",
      "doing: implement",
      "verifying: verify",
      "done: implement",
      "dropped: implement",
    ]);
  });

  it("lists the open dependents and the started ones apart", async () => {
    const id = taskIn("doing");
    const task = (state: TaskState) => {
      const dependent = taskIn(state, undefined, `在${state}`);
      addBlock(db, dependent, id);
      return { kind: "task", id: dependent, title: `在${state}`, state };
    };
    const card = (state: CardState) => {
      const dependent = cardIn(state, `在${state}`);
      addBlock(db, dependent, id);
      return { kind: "card", id: dependent, title: `在${state}`, state };
    };
    const [todo, verifying, done] = [task("todo"), task("verifying"), task("done")];
    task("dropped");
    const [ready, developing] = [card("ready"), card("developing")];
    const { openDependents, startedDependents } = await pageOf(id);
    const byId = (list: { id: string }[]) => list.toSorted((a, b) => a.id.localeCompare(b.id));
    expect(byId(openDependents)).toEqual(byId([todo, verifying, ready, developing]));
    expect(byId(startedDependents)).toEqual(byId([verifying, done, developing]));
  });
});

describe("reading the page again after a submit", () => {
  const reads = (json: unknown, actionResult?: unknown) =>
    shouldRevalidate({
      json,
      actionResult,
      defaultShouldRevalidate: true,
    } as ShouldRevalidateFunctionArgs);

  it("is skipped only once the task has been removed", async () => {
    const id = taskIn("todo");
    const { seen } = await pageOf(id);
    const request: TaskRequest = { what: "remove", seen };
    expect(reads(request, await submit(id, request))).toBe(false);
    expect(reads(request, await submit(id, request))).toBe(true);
    const other = taskIn("todo");
    const start: TaskRequest = { what: "start", seen: (await pageOf(other)).seen };
    expect(reads(start, await submit(other, start))).toBe(true);
    // 自动更新没有提交的内容
    expect(reads(undefined)).toBe(true);
  });
});
