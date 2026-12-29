import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MemoryRouter } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import type { Assignment } from "../src/domain/assignee.ts";
import { initI18n } from "../src/utils/i18n.ts";
import { CardActions } from "../src/web/app/components/card-actions.tsx";
import { CheckProperty } from "../src/web/app/components/state-properties.tsx";
import { TaskActions } from "../src/web/app/components/task-actions.tsx";
import { VersionActions, type VersionView } from "../src/web/app/components/version-actions.tsx";

// 核对的按钮照现在的标记写什么、哪个是主按钮, 卡片、Task、版本三处一样

const agent: Assignment = { assignee: "agent", result: null };
const subagent: Assignment = { assignee: "subagent", result: null };
const user = (result: Assignment["result"]): Assignment => ({ assignee: "user", result });

afterEach(() => initI18n("en"));

/** 画出页头上的按钮, 从左到右, 主按钮前面加 * */
function buttons(element: Parameters<typeof renderToStaticMarkup>[0]): string[] {
  const html = renderToStaticMarkup(createElement(MemoryRouter, null, element));
  return [...html.matchAll(/<button([^>]*)>([^<]+)<\/button>/g)].map(
    ([, attributes, name]) => `${/ bg-primary /.test(attributes ?? "") ? "*" : ""}${name}`,
  );
}

const nothingToDo = { onStep: () => {}, onCheck: () => {} };

const PAGES = {
  card: (assignment: Assignment | null) =>
    createElement(CardActions, {
      state: "validating",
      type: "story",
      gaps: {
        dev: { noTasks: false, noHandoff: [], blockedBy: [] },
        validate: [],
        drop: [],
      },
      assignment,
      ...nothingToDo,
    }),
  task: (assignment: Assignment | null) =>
    createElement(TaskActions, {
      state: "verifying",
      gaps: { card: { id: "C1", state: "developing" }, blockedBy: [], noImplementation: false },
      assignment,
      ...nothingToDo,
    }),
  version: (assignment: Assignment | null) =>
    createElement(VersionActions, {
      view: { state: "open", assignment, cards: [{ state: "done" }] },
      hasOthers: true,
      ...nothingToDo,
    }),
};

const MARKS: { mark: string; assignment: Assignment | null; zh: string; finishFirst?: true }[] = [
  { mark: "no mark", assignment: null, zh: "开始核对" },
  { mark: "failed", assignment: user("failed"), zh: "开始核对" },
  { mark: "agent", assignment: agent, zh: "提交核对结果" },
  { mark: "subagent", assignment: subagent, zh: "提交核对结果" },
  { mark: "needs manual action", assignment: user(null), zh: "提交核对结果" },
  { mark: "passed", assignment: user("passed"), zh: "开始核对", finishFirst: true },
];

describe("the check button", () => {
  it.each(MARKS)("$mark: writes $zh, with exactly one primary button", (each) => {
    initI18n("zh-CN");
    const [check, finish] = each.finishFirst ? ["", "*"] : ["*", ""];
    const { assignment, zh } = each;
    expect(buttons(PAGES.card(assignment))).toEqual(["退回", `${check}${zh}`, `${finish}完成`]);
    expect(buttons(PAGES.task(assignment))).toEqual(["退回", `${check}${zh}`, `${finish}完成`]);
    expect(buttons(PAGES.version(assignment))).toEqual([`${check}${zh}`, `${finish}确认达成`]);
  });

  it("is written in English too", () => {
    expect(buttons(PAGES.card(null))).toEqual(["Move back", "*Start checking", "Finish"]);
    expect(buttons(PAGES.card(agent))).toEqual(["Move back", "*Submit check result", "Finish"]);
  });

  it("leaves the primary button of the other states as it was", () => {
    initI18n("zh-CN");
    const card = (state: "developing" | "refining") =>
      buttons(
        createElement(CardActions, {
          ...PAGES.card(null).props,
          state,
        }),
      );
    expect(card("developing")).toEqual(["退回", "*进入确认"]);
    expect(card("refining")).toEqual(["*标为可以开工"]);
    expect(
      buttons(createElement(TaskActions, { ...PAGES.task(null).props, state: "doing" })),
    ).toEqual(["*提交验证"]);
    const verified: VersionView = { state: "verified", assignment: agent, cards: [] };
    expect(
      buttons(createElement(VersionActions, { ...PAGES.version(null).props, view: verified })),
    ).toEqual(["撤掉确认", "*发布"]);
  });
});

it("only writes the mark on the right side, with a hint on what is left to do by hand", () => {
  initI18n("zh-CN");
  const html = (assignment: Assignment | null) =>
    renderToStaticMarkup(createElement(CheckProperty, { assignment }));
  const marks = [null, agent, subagent, user(null), user("passed"), user("failed")];
  expect(marks.map((mark) => html(mark).replace(/<[^>]+>/g, ""))).toEqual([
    "核对未核对",
    "核对agent",
    "核对子 agent",
    "核对需要人工操作",
    "核对核对通过",
    "核对核对没通过",
  ]);
  expect(marks.filter((mark) => html(mark).includes("<button"))).toEqual([user(null)]);
});
