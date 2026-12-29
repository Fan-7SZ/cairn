import { mkdirSync } from "node:fs";
import { join } from "node:path";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Assignment } from "../src/domain/assignee.ts";
import type { CardState, CardType } from "../src/domain/card.ts";
import type { TaskState } from "../src/domain/task.ts";
import {
  assignCard,
  blockCard,
  commitBackCard,
  finishCard,
  prepareBackCard,
  validateCard,
} from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { assignTask, startTask } from "../src/services/tasks.ts";
import { seenOf } from "../src/services/unchanged.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { getRowById, updateCardAssignment } from "../src/store/db/cards.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { flagsOf } from "../src/store/db/flags.ts";
import { listHistory } from "../src/store/db/history.ts";
import { getTaskById, updateTaskAssignment } from "../src/store/db/tasks.ts";
import { cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { CardRequest } from "../src/web/app/card-request.ts";
import {
  type DialogCard,
  skippedOf,
  workingTasksOf,
} from "../src/web/app/components/saved-card-dialogs.tsx";
import { action, loader } from "../src/web/app/routes/card.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 卡片页要写结论和原因的几步: 提交后写进库的结果, 页面旧了不执行, 弹框里提醒什么、列出什么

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
  createVersion(db, fake.root, { type: "y", gates: [] });
});

afterEach(() => {
  process.env.HOME = realHome;
  db.close();
  fake.cleanup();
});

/** 造一张停在这个状态的卡片, 走到版本里的状态时挂在 V1 上 */
function cardIn(state: CardState, type: CardType = "story"): string {
  const id = createCard(db, fake.root, { type, title: "登录页改版" });
  const inVersion = ["exploring", "discussing", "developing", "validating"].includes(state);
  db.prepare("UPDATE cards SET state = ?, version = ? WHERE id = ?").run(
    state,
    inVersion ? "V1" : null,
    id,
  );
  return id;
}

function taskIn(card: string, state: TaskState, assignee?: Assignment["assignee"]): string {
  const id = createTask(db, fake.root, { cardId: card, title: "搭页面" }, "en");
  db.prepare("UPDATE tasks SET state = ? WHERE id = ?").run(state, id);
  if (assignee) updateTaskAssignment(db, id, { assignee, result: null, worktree: null });
  return id;
}

const params = (id: string) => ({ project: FAKE_ID, card: id });

const pageOf = async (id: string) =>
  loader({ params: params(id) } as unknown as LoaderFunctionArgs);

const submit = (id: string, body: CardRequest) => {
  const request = new Request(`http://127.0.0.1/${FAKE_ID}/cards/${id}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return action({ request, params: params(id) } as unknown as ActionFunctionArgs);
};

/** 描述库里记下的一张卡片: 状态, 和每次状态变化连同写的话 */
const saved = (id: string) => ({
  state: getRowById(db, id).state,
  history: listHistory(db, "card", id).map(
    ({ from_state, to_state, message }) => `${from_state} → ${to_state}: ${message}`,
  ),
});

const moved = (id: string, from: CardState, to: CardState) => ({
  kind: "done",
  value: { id, from, to },
});

describe("what the dialogs save", () => {
  it("finish ends a validating card with the conclusion", async () => {
    const id = cardIn("validating");
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "finish", seen, conclusion: "  都对\n" })).toEqual(
      moved(id, "validating", "done"),
    );
    expect(saved(id)).toEqual({ state: "done", history: ["validating → done: 都对"] });
    expect(getRowById(db, id).locked).toBe(0);
  });

  it("finish ends an exploring spike, and locks it when it belongs to the product layer", async () => {
    const id = cardIn("exploring", "spike");
    db.prepare("UPDATE cards SET version = NULL, product_bound = 1 WHERE id = ?").run(id);
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "finish", seen, conclusion: "用 SQLite" })).toEqual(
      moved(id, "exploring", "done"),
    );
    expect(saved(id)).toEqual({ state: "done", history: ["exploring → done: 用 SQLite"] });
    expect(getRowById(db, id).locked).toBe(1);
  });

  it("finishDirectly ends a developing card in one step, which the command still refuses", async () => {
    const id = cardIn("developing");
    taskIn(id, "done");
    expect(() => finishCard(ctx, id, { message: "x" })).toThrow();
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "finishDirectly", seen, conclusion: "手上看过" })).toEqual(
      moved(id, "developing", "done"),
    );
    expect(saved(id)).toEqual({ state: "done", history: ["developing → done: 手上看过"] });
  });

  it("finishDirectly is refused while a task is open", async () => {
    const id = cardIn("developing");
    const task = taskIn(id, "doing");
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "finishDirectly", seen, conclusion: "手上看过" })).toEqual({
      kind: "refused",
      reason: [t("card.openTasks", { id }), `${task} (doing)`].join("\n"),
    });
    expect(saved(id)).toEqual({ state: "developing", history: [] });
  });

  it.each([
    ["refining", "pool"],
    ["ready", "refining"],
    ["ready", "pool"],
    ["developing", "discussing"],
    ["validating", "developing"],
    ["validating", "discussing"],
  ] as const)("back moves a card from %s to the chosen %s with the reason", async (from, to) => {
    const id = cardIn(from);
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "back", seen, to, reason: " 再想想 " })).toEqual(
      moved(id, from, to),
    );
    expect(saved(id)).toEqual({ state: to, history: [`${from} → ${to}: 再想想`] });
  });

  it("delay takes the card out of the version and keeps its tasks where they are", async () => {
    const id = cardIn("developing");
    const tasks = [
      taskIn(id, "doing", "subagent"),
      taskIn(id, "doing", "subagent"),
      taskIn(id, "doing"),
    ];
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "delay", seen, reason: "先做别的" })).toEqual(
      moved(id, "developing", "ready"),
    );
    expect(saved(id)).toEqual({ state: "ready", history: ["developing → ready: 先做别的"] });
    expect(getRowById(db, id).version).toBeNull();
    expect(tasks.map((task) => [getTaskById(db, task).state, flagsOf(db, task)])).toEqual(
      tasks.map(() => ["doing", ["delayed"]]),
    );
  });

  it("drop ends the card and its tasks with the reason", async () => {
    const id = cardIn("discussing");
    const tasks = [taskIn(id, "todo"), taskIn(id, "todo")];
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "drop", seen, drop: { reason: "不做了 " } })).toEqual(
      moved(id, "discussing", "dropped"),
    );
    expect(saved(id)).toEqual({ state: "dropped", history: ["discussing → dropped: 不做了"] });
    expect(tasks.map((task) => getTaskById(db, task).state)).toEqual(["dropped", "dropped"]);
  });

  it("drop as a duplicate records the other card as the reason", async () => {
    const [id, other] = [cardIn("pool"), cardIn("done")];
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "drop", seen, drop: { duplicateOf: other } })).toEqual(
      moved(id, "pool", "dropped"),
    );
    expect(saved(id)).toEqual({
      state: "dropped",
      history: [`pool → dropped: duplicate of ${other}`],
    });
    expect(getRowById(db, id).dup_of).toBe(other);
  });

  it("drop keeps the dialog when the other card is not there any more", async () => {
    const id = cardIn("pool");
    const { seen } = await pageOf(id);
    expect(await submit(id, { what: "drop", seen, drop: { duplicateOf: "C99" } })).toEqual({
      kind: "refused",
      reason: t("common.store.cardNotFound", { id: "C99" }),
    });
    expect(saved(id)).toEqual({ state: "pool", history: [] });
  });
});

describe("a page that is out of date", () => {
  /** 每种操作提交一次, 都从 developing 出发 */
  const STEPS: [CardRequest["what"], (seen: DialogCard["seen"]) => CardRequest][] = [
    ["finishDirectly", (seen) => ({ what: "finishDirectly", seen, conclusion: "都对" })],
    ["back", (seen) => ({ what: "back", seen, to: "discussing", reason: "再想想" })],
    ["delay", (seen) => ({ what: "delay", seen, reason: "先放着" })],
    ["drop", (seen) => ({ what: "drop", seen, drop: { reason: "不做了" } })],
  ];

  it.each(STEPS)("%s does nothing when only a task below has changed", async (_, request) => {
    const id = cardIn("developing");
    const task = taskIn(id, "todo");
    const { seen } = await pageOf(id);
    startTask(ctx, task);
    assignTask(ctx, task, { assignee: "subagent", result: null, worktree: null });
    const now = seenOf(ctx, "card", id);
    expect(await submit(id, request(seen))).toEqual({ kind: "changed", now });
    expect(saved(id)).toEqual({ state: "developing", history: [] });
  });

  it("finish does nothing after the card went back and came here again, until asked again", async () => {
    const id = cardIn("validating");
    const { seen } = await pageOf(id);
    commitBackCard(ctx, prepareBackCard(ctx, id).row, "developing", "再改改");
    validateCard(ctx, id);
    const now = seenOf(ctx, "card", id);
    const finish = (page: typeof seen) =>
      submit(id, { what: "finish", seen: page, conclusion: "都对" });
    expect(await finish(seen)).toEqual({ kind: "changed", now });
    expect(saved(id).state).toBe("validating");
    expect(await finish((await pageOf(id)).seen)).toEqual(moved(id, "validating", "done"));
  });

  it("finish does nothing when only who is checking has changed", async () => {
    const id = cardIn("validating");
    const { seen } = await pageOf(id);
    assignCard(ctx, id, { assignee: "agent", result: null });
    const now = seenOf(ctx, "card", id);
    expect(await submit(id, { what: "finish", seen, conclusion: "都对" })).toEqual({
      kind: "changed",
      now,
    });
    expect(saved(id)).toEqual({ state: "validating", history: [] });
  });
});

describe("what the dialogs say", () => {
  it.each([
    ["validating", null, "check"],
    ["validating", { assignee: "user", result: "failed" }, "failedCheck"],
    ["validating", { assignee: "user", result: "passed" }, undefined],
    ["validating", { assignee: "user", result: null }, undefined],
    ["validating", { assignee: "agent", result: null }, undefined],
    ["exploring", null, undefined],
  ] as const)("finishing from %s marked %o skips %s", async (state, assignment, skipped) => {
    const id = cardIn(state, state === "exploring" ? "spike" : "story");
    updateCardAssignment(db, id, assignment);
    expect(skippedOf(await pageOf(id))).toBe(skipped);
  });

  it("lists the tasks an agent may still be working on, only while developing", async () => {
    const id = cardIn("developing");
    const doing = taskIn(id, "doing", "subagent");
    const verifying = taskIn(id, "verifying", "agent");
    taskIn(id, "doing");
    taskIn(id, "verifying", "user");
    taskIn(id, "todo");
    const task = { kind: "task", title: "搭页面" };
    expect(workingTasksOf(await pageOf(id))).toEqual([
      {
        ...task,
        id: doing,
        state: "doing",
        assignment: { assignee: "subagent", result: null, worktree: null },
      },
      {
        ...task,
        id: verifying,
        state: "verifying",
        assignment: { assignee: "agent", result: null, worktree: null },
      },
    ]);
    db.prepare("UPDATE cards SET state = 'discussing' WHERE id = ?").run(id);
    expect(workingTasksOf(await pageOf(id))).toEqual([]);
  });

  it("lists what a drop takes along: tasks to do, and open cards that depend on it", async () => {
    const id = cardIn("discussing");
    const todo = taskIn(id, "todo");
    taskIn(id, "dropped");
    const [open, ended] = [cardIn("refining"), cardIn("done")];
    blockCard(ctx, open, id);
    blockCard(ctx, ended, id);
    expect((await pageOf(id)).impact).toEqual({
      tasks: [{ kind: "task", id: todo, title: "搭页面", state: "todo" }],
      dependents: [{ kind: "card", id: open, title: "登录页改版", state: "refining" }],
    });
  });
});
