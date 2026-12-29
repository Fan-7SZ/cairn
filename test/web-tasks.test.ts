import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type LoaderFunctionArgs, MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assigneeName } from "../src/domain/assignee.ts";
import type { CardState } from "../src/domain/card.ts";
import type { TaskState } from "../src/domain/task.ts";
import { changeFocus } from "../src/services/focus.ts";
import { rememberProject } from "../src/services/web.ts";
import type { RowVersion, TaskListRow } from "../src/services/web-lists.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { ListPage } from "../src/web/app/components/list-page.tsx";
import type { PreviewedTask } from "../src/web/app/components/task-preview.tsx";
import { TaskTable } from "../src/web/app/components/task-table.tsx";
import {
  filterRows,
  groupRows,
  optionsOf,
  readView,
  viewParams,
  withEnded,
} from "../src/web/app/list-view.ts";
import { loader } from "../src/web/app/routes/tasks.tsx";
import { taskShape } from "../src/web/app/task-list.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { columnSpans, hideSteps } from "./utils/table.ts";

// Task 页: 两种排法、待办和已阻塞、固定的状态选项, 和表格里写的

const card = (id: string, state: CardState, version: RowVersion): TaskListRow["card"] => ({
  id,
  title: `卡片 ${id}`,
  state,
  version,
});
const c2 = card("C2", "developing", { kind: "unreleased", id: "V2", type: "y" });
const c10 = card("C10", "discussing", { kind: "unreleased", id: "V3", type: "y" });
const c9 = card("C9", "ready", null);
const c1 = card("C1", "done", { kind: "released", id: "V1", number: "0.1.0" });

const task = (
  id: string,
  state: TaskState,
  owner: TaskListRow["card"],
  more: Partial<TaskListRow> = {},
): TaskListRow => ({
  id,
  title: `事情 ${id}`,
  state,
  flag: undefined,
  assignment: undefined,
  card: owner,
  ...more,
});
const todo = (id: string, owner: TaskListRow["card"], blockedBy: string[]) =>
  task(id, "todo", owner, {
    startGaps: { blockedBy, cardNotDeveloping: owner.state !== "developing" },
  });

// 顺序打乱, 看得出是谁排的
const rows: TaskListRow[] = [
  task("T12", "dropped", c1),
  todo("T11", c2, []),
  todo("T3", c10, ["T5"]),
  todo("T4", c2, ["T5", "C10", "T9"]),
  todo("T5", c2, []),
  todo("T6", c9, []),
  task("T7", "doing", c2),
  task("T10", "verifying", c2),
  task("T8", "verifying", c10),
  task("T1", "done", c1),
];
const open = rows.filter(({ state }) => state !== "done" && state !== "dropped");

const shapeOf = (listed: TaskListRow[], focused = ["V3", "V2"]) =>
  taskShape({ rows: listed, focused });
const read = (query: string, listed = rows) =>
  readView(new URLSearchParams(query), shapeOf(listed));

/** 列出每组的名称和编号 */
const groups = (query: string, listed = rows) => {
  const shape = shapeOf(listed);
  const now = read(query, listed);
  return groupRows(filterRows(listed, shape, now), shape, now).map((group) => [
    group.label,
    group.rows.map(({ id }) => id).join(" "),
  ]);
};

describe("the two arrangements of tasks", () => {
  it("groups by state, and tells those that can start from the blocked ones", () => {
    expect(groups("")).toEqual([
      [t("task.state.verifying"), "T8 T10"],
      [t("task.state.doing"), "T7"],
      [t("web.lists.todo"), "T5 T11"],
      [t("web.lists.blocked"), "T3 T4 T6"],
      [t("task.state.done"), "T1"],
      [t("task.state.dropped"), "T12"],
    ]);
  });

  it("puts a todo task in Blocked for either reason, and for both", () => {
    const only = (row: TaskListRow) => groups("", [row]);
    const blocked = t("web.lists.blocked");
    expect(only(todo("T1", c2, []))).toEqual([[t("web.lists.todo"), "T1"]]);
    expect(only(todo("T1", c2, ["T2"]))).toEqual([[blocked, "T1"]]);
    expect(only(todo("T1", c10, []))).toEqual([[blocked, "T1"]]);
    expect(only(todo("T1", c10, ["T2"]))).toEqual([[blocked, "T1"]]);
  });

  it("groups by card, those in an unreleased version first, then in the order of IDs, by state inside", () => {
    expect(groups("by=card")).toEqual([
      ["C2 卡片 C2", "T10 T7 T5 T11 T4"],
      ["C10 卡片 C10", "T8 T3"],
      ["C1 卡片 C1", "T1 T12"],
      ["C9 卡片 C9", "T6"],
    ]);
  });
});

describe("the filters of tasks", () => {
  const options = (key: string, listed: TaskListRow[], query = "") => {
    const field = shapeOf(listed).filters.find((each) => each.key === key);
    if (field === undefined) throw new Error(key);
    return optionsOf(field, listed, read(query, listed)).map(({ label }) => label);
  };
  const openStates = [
    t("task.state.verifying"),
    t("task.state.doing"),
    t("web.lists.todo"),
    t("web.lists.blocked"),
  ];

  it("has the state and the version only", () => {
    expect(shapeOf(rows).filters.map(({ key }) => key)).toEqual(["state", "version"]);
  });

  it("always offers the four states, and the ended ones when they are shown", () => {
    const all = [...openStates, t("task.state.done"), t("task.state.dropped")];
    expect(options("state", [])).toEqual(openStates);
    expect(options("state", open)).toEqual(openStates);
    expect(options("state", [], "ended=1")).toEqual(all);
    expect(options("state", rows, "ended=1&by=card")).toEqual(all);
  });

  it("offers the versions that the rows have", () => {
    const none = t("web.lists.noVersion");
    expect(options("version", open)).toEqual(["V3", "V2", none]);
    expect(options("version", rows, "ended=1")).toEqual(["V3", "V2", none, "0.1.0"]);
  });

  it("leaves only those that can start when Ready to start is picked, by card too", () => {
    expect(groups("by=card&state=todo")).toEqual([["C2 卡片 C2", "T5 T11"]]);
    expect(groups("state=blocked")).toEqual([[t("web.lists.blocked"), "T3 T4 T6"]]);
    expect(groups("state=blocked&state=doing&version=V2")).toEqual([
      [t("task.state.doing"), "T7"],
      [t("web.lists.blocked"), "T4"],
    ]);
  });

  it("drops Done and Dropped when ended tasks are hidden again", () => {
    const query = "state=todo&state=done&state=dropped&version=V1&ended=1";
    const now = withEnded(read(query), shapeOf(rows), false);
    expect(viewParams(now, shapeOf(rows)).toString()).toBe("state=todo");
  });

  it("has no parameters by default, and writes the arrangement by card", () => {
    expect(viewParams(read(""), shapeOf(rows)).toString()).toBe("");
    expect(viewParams(read("by=state"), shapeOf(rows)).toString()).toBe("");
    expect(viewParams(read("by=card&closed=C2"), shapeOf(rows)).toString()).toBe(
      "by=card&closed=C2",
    );
  });
});

describe("the task page", () => {
  const draw = (query: string, listed: TaskListRow[]) => {
    const page = createElement(ListPage<TaskListRow, PreviewedTask>, {
      title: t("web.page.tasks"),
      shape: shapeOf(listed),
      rows: listed,
      empty: t("web.lists.noTasks"),
      noMatch: t("web.lists.noMatchedTasks"),
      preview: undefined,
      previewWidth: 50,
      renderPreview: () => null,
      // biome-ignore lint/correctness/noChildrenProp: 它是函数, 类型要求写在属性里
      children: (grouped) => createElement(TaskTable, grouped),
    });
    return renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: [`/p1/tasks?${query}`] },
        createElement(
          Routes,
          null,
          createElement(Route, { path: "/:project/tasks", element: page }),
        ),
      ),
    );
  };
  const textOf = (markup: string) =>
    markup
      .replace(/<svg.*?<\/svg>/gs, "")
      .replace(/<[^>]+>/g, "|")
      .replace(/\|+/g, "|");
  const notDeveloping = (id: string) => t("web.gap.cardNotDeveloping", { id });

  it("says why a task cannot start, each reason in a line of its own", () => {
    const text = textOf(draw("", [todo("T3", c10, ["T5"]), todo("T6", c9, [])]));
    expect(text).toContain(`|T3|事情 T3|C10 卡片 C10|T5|${notDeveloping("C10")}|`);
    expect(text).toContain(`|T6|事情 T6|C9 卡片 C9|${notDeveloping("C9")}|`);
    const many = textOf(draw("", [todo("T4", c2, ["T5", "C10", "T9"]), todo("T5", c2, [])]));
    expect(many).toContain("|T4|事情 T4|C2 卡片 C2|T5 C10 +1|");
    expect(many).toContain("|T5|事情 T5|C2 卡片 C2|");
    expect(many).not.toContain(notDeveloping("C2"));
  });

  it("shows the flag after the title, and who is on it", () => {
    const subagent = { assignee: "subagent", result: null, worktree: null } as const;
    const failed = { assignee: "user", result: "failed", worktree: null } as const;
    const unchecked = t("web.badge.unchecked");
    const text = textOf(
      draw("", [
        task("T1", "verifying", c2),
        task("T2", "verifying", c2, { assignment: failed }),
        task("T3", "doing", c2, { assignment: subagent }),
        task("T4", "doing", c2, { flag: "delayed" }),
        task("T5", "doing", c2, { flag: "review" }),
      ]),
    );
    expect(text).toContain(`|T1|事情 T1|C2 卡片 C2|${unchecked}|`);
    expect(text).toContain(`|T2|事情 T2|C2 卡片 C2|${assigneeName(failed)}|`);
    expect(text).toContain(`|T3|事情 T3|C2 卡片 C2|${assigneeName(subagent)}|`);
    expect(text).toContain(`|T4|事情 T4|${t("task.flag.delayed")}|C2 卡片 C2|T5|`);
    expect(text).toContain(`|T5|事情 T5|${t("task.flag.review")}|C2 卡片 C2|`);
  });

  it("links the row to the task and the card column to the card", () => {
    const markup = draw("", [task("T7", "doing", c2)]);
    expect(markup).toMatch(/href="\/p1\/tasks\/T7"[^>]*>事情 T7</);
    expect(markup).toMatch(/href="\/p1\/cards\/C2"[^>]*>C2 卡片 C2</);
  });

  it("shows the card in the group by card, with the real state of each task", () => {
    const markup = draw("by=card", rows);
    const text = textOf(markup);
    const state = t("card.state.developing");
    const real = t("task.state.todo");
    expect(text).toContain(`|C2 卡片 C2|${state}|V2 Y|T10|`);
    expect(text).toContain(`|C1 卡片 C1|${t("card.state.done")}|0.1.0|T1|`);
    expect(text).toContain(`|C9 卡片 C9|${t("card.state.ready")}|T6|`);
    expect(text).toContain(`|T5|事情 T5|${real}|`);
    expect(text).toContain(`|T4|事情 T4|${real}|T5 C10 +1|`);
    expect(markup).toMatch(/href="\/p1\/cards\/C2"/);
    expect(markup).toMatch(/href="\/p1\/versions\/V2"/);
  });

  it("hides the blockers first, then the card, and keeps the state in the list by card", () => {
    const byState = draw("", [task("T7", "doing", c2)]);
    const columns = ["-", "-", "2", "1", "-"];
    expect(hideSteps(byState)).toEqual([columns, ["-", "1", "2"], columns]);
    // 分组那一行: 一直在的列, 和每一档收起的列各占一格
    expect(columnSpans(byState)).toEqual(["3", "1", "1"]);

    const byCard = draw("by=card", [task("T7", "doing", c2)]);
    const stateColumns = ["-", "-", "-", "1", "-"];
    expect(hideSteps(byCard)).toEqual([stateColumns, ["-", "1"], stateColumns]);
    expect(columnSpans(byCard)).toEqual(["4", "1"]);
  });

  it("closes a group by card and keeps its title", () => {
    const markup = draw("by=card&closed=C2", [task("T7", "doing", c2), task("T8", "doing", c10)]);
    const text = textOf(markup);
    expect(text).toContain("|C2 卡片 C2|");
    expect(text).not.toContain("|T7|");
    expect(text).toContain("|T8|");
    expect(markup.match(/aria-expanded="(true|false)" aria-label="[^"]*"/g)).toEqual([
      `aria-expanded="false" aria-label="${t("web.list.expand")}"`,
      `aria-expanded="true" aria-label="${t("web.list.collapse")}"`,
    ]);
  });

  it("says there are no tasks, or none that match", () => {
    const clear = t("web.lists.clearFilters");
    expect(textOf(draw("", []))).toMatch(new RegExp(`\\|${t("web.lists.noTasks")}\\|$`));
    expect(textOf(draw("state=doing&version=none", open))).toMatch(
      new RegExp(`\\|${clear}\\|${t("web.lists.noMatchedTasks")}\\|${clear}\\|$`),
    );
  });
});

describe("what the task page reads", () => {
  let fake: FakeProject;
  let db: Db;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    const home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    db = openDb(cairnPaths(fake.root).db);
    for (const goal of ["一", "二"]) createVersion(db, fake.root, { type: "y", goal, gates: [] });
    const id = createCard(db, fake.root, { title: "卡片", type: "story" });
    db.prepare("UPDATE cards SET state = 'developing', version = 'V2' WHERE id = ?").run(id);
    for (const state of ["todo", "done"]) {
      const taskId = createTask(db, fake.root, { cardId: id, title: state }, "en");
      db.prepare("UPDATE tasks SET state = ? WHERE id = ?").run(state, taskId);
    }
    changeFocus({ db, root: fake.root, home }, "V1", false);
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const load = (query: string) => {
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/tasks?${query}`);
    return loader({ request, params: { project: FAKE_ID } } as unknown as LoaderFunctionArgs);
  };

  it("has the ended tasks only when they are shown, and the focused versions", async () => {
    const idsOf = async (query: string) => (await load(query)).rows.map(({ id }) => id);
    expect(await idsOf("state=done")).toEqual(["T1"]);
    expect(await idsOf("ended=1")).toEqual(["T1", "T2"]);
    expect((await load("")).focused).toEqual(["V2"]);
  });
});
