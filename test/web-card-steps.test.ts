import { mkdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CARD_STATES, type CardState, type CardType, cardStateName } from "../src/domain/card.ts";
import type { TaskState } from "../src/domain/task.ts";
import {
  assignCard,
  type CardGaps,
  commitBackCard,
  commitPick,
  delayCard,
  devCard,
  dropCard,
  finishCard,
  finishCardDirectly,
  prepareBackCard,
  preparePick,
  readyCard,
  refineCard,
  validateCard,
} from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { seenOf } from "../src/services/unchanged.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { listHistory } from "../src/store/db/history.ts";
import { cairnPaths, globalDataPaths, taskPaths } from "../src/store/paths.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import type { CardRequest } from "../src/web/app/card-request.ts";
import {
  CardActions,
  type CardStep,
  canDoCardStep,
  cardNotAllowed,
  cardSteps,
} from "../src/web/app/components/card-actions.tsx";

import { blockedReason, joinReasons } from "../src/web/app/components/step-reasons.ts";
import { action, loader } from "../src/web/app/routes/card.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 卡片页推进状态: 每个状态的按钮和用例层对得上, 点不了的原因, 点了就执行的几步写了什么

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
  initI18n("en");
  db.close();
  fake.cleanup();
});

/** 造一张停在这个状态的卡片 */
function cardIn(state: CardState, type: CardType = "story"): string {
  const id = createCard(db, fake.root, { type, title: "登录页改版" });
  db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, id);
  return id;
}

function taskIn(card: string, state: TaskState = "todo"): string {
  const id = createTask(db, fake.root, { cardId: card, title: "搭页面" }, "en");
  db.prepare("UPDATE tasks SET state = ? WHERE id = ?").run(state, id);
  return id;
}

const stateOf = (id: string) =>
  db.prepare("SELECT state FROM cards WHERE id = ?").pluck().get(id) as CardState;

describe("the steps of every state", () => {
  /** 列出一个状态的按钮和菜单 */
  const steps = (state: CardState, type: CardType) => {
    const { buttons, menu } = cardSteps(state, type);
    return `${buttons.join(" ")} | ${menu.join(" ")}`;
  };

  it("are the buttons from left to right, then the menu", () => {
    expect(Object.fromEntries(CARD_STATES.map((state) => [state, steps(state, "story")]))).toEqual({
      inbox: " | ",
      pool: "drop refine | ",
      refining: "ready | back drop",
      ready: "pick | back drop",
      exploring: "finish | delay drop",
      discussing: "dev | delay drop",
      developing: "back validate | finishDirectly delay drop",
      validating: "back check finish | delay drop",
      done: " | ",
      dropped: " | ",
    });
    expect(steps("pool", "spike")).toBe("drop pick | ");
  });

  /** 每一步对应的用例 */
  function run(step: CardStep, id: string): unknown {
    switch (step) {
      case "refine":
        return refineCard(ctx, id);
      case "ready":
        return readyCard(ctx, id);
      case "pick":
        return commitPick(ctx, preparePick(ctx, id, { in: "V1" }).row, {
          kind: "existing",
          id: "V1",
        });
      case "dev":
        return devCard(ctx, id);
      case "validate":
        return validateCard(ctx, id);
      case "finish":
        return finishCard(ctx, id, { message: "都对" });
      case "finishDirectly":
        return finishCardDirectly(ctx, id, "都对");
      case "back": {
        const { row, options } = prepareBackCard(ctx, id);
        return commitBackCard(ctx, row, options[0]?.state as CardState, "再想想");
      }
      case "delay":
        return delayCard(ctx, id, "先放着");
      case "drop":
        return dropCard(ctx, id, { message: "不做了" });
    }
  }

  const STEPS: CardStep[] = [
    "refine",
    "ready",
    "pick",
    "dev",
    "validate",
    "finish",
    "finishDirectly",
    "back",
    "delay",
    "drop",
  ];

  // 每种卡片走得到的状态; 收件箱里的不在这一页
  const REACHED: [CardType, CardState][] = [
    ...(
      [
        "pool",
        "refining",
        "ready",
        "discussing",
        "developing",
        "validating",
        "done",
        "dropped",
      ] as const
    ).map((state): [CardType, CardState] => ["story", state]),
    ...(["pool", "exploring", "done", "dropped"] as const).map((state): [CardType, CardState] => [
      "spike",
      state,
    ]),
  ];

  it.each(REACHED)("a %s in %s: exactly these really work", (type, state) => {
    const works = STEPS.filter((step) => {
      const id = cardIn(state, type);
      // 有一个待开始的 Task 才能进入开发、废弃; 要 Task 都结束的几步给完成的
      if (type !== "spike") {
        taskIn(id, step === "validate" || step === "finishDirectly" ? "done" : "todo");
      }
      try {
        run(step, id);
      } catch {
        return false;
      }
      // 已经在确认中时再进入确认, 不报错也什么都不做
      return stateOf(id) !== state;
    });
    expect(works).toEqual(STEPS.filter((step) => canDoCardStep(step, state, type)));
  });

  it("lets a check result be set only while validating", () => {
    const allowed = CARD_STATES.filter((state) => {
      try {
        assignCard(ctx, cardIn(state), { assignee: "user", result: "passed" });
        return true;
      } catch {
        return false;
      }
    });
    expect(allowed).toEqual(["validating"]);
    expect(CARD_STATES.filter((state) => canDoCardStep("check", state, "story"))).toEqual(allowed);
  });
});

describe("why a button cannot be used", () => {
  const nothing: CardGaps = {
    dev: { noTasks: false, noHandoff: [], blockedBy: [] },
    validate: [],
    drop: [],
  };

  /** 画出页头右边的几样: 原因, 每个按钮和能不能点 */
  const drawn = (state: CardState, gaps: Partial<CardGaps>) => {
    const html = renderToStaticMarkup(
      createElement(CardActions, {
        state,
        type: "story",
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
  const dev = (gaps: Partial<CardGaps["dev"]>) =>
    drawn("discussing", { dev: { ...nothing.dev, ...gaps } });

  it.each(["en", "zh-CN"] as const)("names one, counts several, in %s", (language) => {
    initI18n(language);
    const off = [`${t("web.step.dev")} (off)`];
    expect(dev({})).toEqual({ reason: undefined, buttons: [t("web.step.dev")] });
    expect(dev({ noTasks: true })).toEqual({ reason: t("web.gap.noTasks"), buttons: off });
    expect(dev({ noHandoff: ["T2"] })).toEqual({
      reason: t("web.gap.noHandoff", { id: "T2" }),
      buttons: off,
    });
    expect(dev({ noHandoff: ["T1", "T2", "T3"] })).toEqual({
      reason: t("web.gap.noHandoffMany", { count: 3 }),
      buttons: off,
    });
    expect(dev({ blockedBy: ["C12"] })).toEqual({
      reason: t("web.gap.blockedBy", { ids: "C12" }),
      buttons: off,
    });
    const [move, validate] = [t("web.step.back"), `${t("web.step.validate")} (off)`];
    expect(drawn("developing", { validate: [{ id: "T2", state: "doing" }] })).toEqual({
      reason: t("web.gap.open", { id: "T2" }),
      buttons: [move, validate],
    });
    const two = [
      { id: "T2", state: "doing" },
      { id: "T3", state: "todo" },
    ] as const;
    expect(drawn("developing", { validate: [...two] })).toEqual({
      reason: t("web.gap.openMany", { count: 2 }),
      buttons: [move, validate],
    });
    // 待办池里的废弃是按钮, 原因也写在旁边
    const [drop, refine] = [`${t("web.step.drop")} (off)`, t("web.step.refine")];
    expect(drawn("pool", { drop: [{ id: "T2", state: "done" }] })).toEqual({
      reason: t("web.gap.notTodo", { id: "T2" }),
      buttons: [drop, refine],
    });
    expect(drawn("pool", { drop: [...two] })).toEqual({
      reason: t("web.gap.notTodoMany", { count: 2 }),
      buttons: [drop, refine],
    });
  });

  it("does not say in the header why something in the menu is off", () => {
    expect(drawn("discussing", { drop: [{ id: "T2", state: "doing" }] })).toEqual({
      reason: undefined,
      buttons: [t("web.step.dev")],
    });
  });

  it("joins several kinds, and lists every blocker", () => {
    initI18n("zh-CN");
    expect(dev({ noHandoff: ["T1", "T2", "T3"], blockedBy: ["C12", "T5"] }).reason).toBe(
      "3 个 Task 缺少交接单，被 C12、T5 挡住",
    );
    expect(blockedReason([])).toBeUndefined();
    expect(joinReasons([undefined, undefined])).toBeUndefined();
  });

  it("comes with the page, read from the tasks, the handoffs and the blockers", async () => {
    const id = cardIn("discussing");
    const [first, second] = [taskIn(id), taskIn(id, "doing")];
    const blocker = cardIn("pool");
    addBlock(db, id, blocker);
    rmSync(taskPaths(fake.root, id, first).handoff);
    const params = { project: FAKE_ID, card: id };
    expect((await loader({ params } as unknown as LoaderFunctionArgs)).gaps).toEqual({
      dev: { noTasks: false, noHandoff: [first], blockedBy: [blocker] },
      validate: [
        { id: first, state: "todo" },
        { id: second, state: "doing" },
      ],
      drop: [{ id: second, state: "doing" }],
    });
  });
});

describe("the steps without a dialog", () => {
  const submit = (id: string, body: CardRequest) => {
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/cards/${id}`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return action({
      request,
      params: { project: FAKE_ID, card: id },
    } as unknown as ActionFunctionArgs);
  };
  /** 页面打开时带着的样子 */
  const seenOnPage = async (id: string) =>
    (await loader({ params: { project: FAKE_ID, card: id } } as unknown as LoaderFunctionArgs))
      .seen;
  const moves = (id: string) =>
    listHistory(db, "card", id).map(({ from_state, to_state }) => `${from_state} → ${to_state}`);

  it.each([
    ["refine", "pool", "refining", undefined],
    ["ready", "refining", "ready", undefined],
    ["dev", "discussing", "developing", "todo"],
    ["validate", "developing", "validating", "done"],
  ] as const)("%s moves the card and records it once", async (what, from, to, task) => {
    const id = cardIn(from);
    if (task) taskIn(id, task);
    expect(await submit(id, { what, seen: await seenOnPage(id) })).toEqual({
      kind: "done",
      value: { id, from, to },
    });
    expect([stateOf(id), moves(id)]).toEqual([to, [`${from} → ${to}`]]);
  });

  it.each(["passed", "failed", null] as const)(
    "check marks the card as %s by the user",
    async (result) => {
      const id = cardIn("validating");
      assignCard(ctx, id, { assignee: "agent", result: null });
      expect(await submit(id, { what: "check", seen: await seenOnPage(id), result })).toEqual({
        kind: "done",
        value: { id },
      });
      expect(seenOf(ctx, "card", id).assignment).toEqual({
        assignee: "user",
        result,
        worktree: null,
      });
      expect([stateOf(id), moves(id)]).toEqual(["validating", []]);
    },
  );

  it("does nothing when the page is out of date, and says where the card is now", async () => {
    const id = cardIn("developing");
    taskIn(id, "done");
    const seen = await seenOnPage(id);
    commitBackCard(ctx, prepareBackCard(ctx, id).row, "discussing", "再想想");
    const now = seenOf(ctx, "card", id);
    expect(await submit(id, { what: "validate", seen })).toEqual({ kind: "changed", now });
    expect([stateOf(id), moves(id)]).toEqual(["discussing", ["developing → discussing"]]);
    const card = { id, type: "story" } as const;
    expect(cardNotAllowed(card, "validate", now)).toBe(
      t("web.toast.now", { id, state: cardStateName("discussing") }),
    );
    expect(cardNotAllowed(card, "dev", now)).toBeUndefined();
    expect(cardNotAllowed(card, "drop", now)).toBeUndefined();
  });

  it("does not set a check result over one the page has not seen, until asked again", async () => {
    const id = cardIn("validating");
    const old = await seenOnPage(id);
    assignCard(ctx, id, { assignee: "user", result: "failed" });
    const pass = (seen: typeof old) => submit(id, { what: "check", seen, result: "passed" });
    const now = seenOf(ctx, "card", id);
    expect(await pass(old)).toEqual({ kind: "changed", now });
    expect(seenOf(ctx, "card", id)).toEqual(now);
    // 还在确认中, 能再标一次
    expect(cardNotAllowed({ id, type: "story" }, "check", now)).toBeUndefined();
    expect(await pass(await seenOnPage(id))).toEqual({ kind: "done", value: { id } });
    expect(seenOf(ctx, "card", id).assignment?.result).toBe("passed");
  });

  it("carries the reason when the rules do not allow it", async () => {
    const id = cardIn("discussing");
    expect(await submit(id, { what: "dev", seen: await seenOnPage(id) })).toEqual({
      kind: "refused",
      reason: [t("card.cannotStartDevelopment", { id }), t("card.noTasks")].join("\n"),
    });
    expect([stateOf(id), moves(id)]).toEqual(["discussing", []]);
  });
});
