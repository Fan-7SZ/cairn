import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { type LoaderFunctionArgs, MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type Assignment, assigneeName } from "../src/domain/assignee.ts";
import type { CardState } from "../src/domain/card.ts";
import { changeFocus } from "../src/services/focus.ts";
import { rememberProject } from "../src/services/web.ts";
import type { PoolListRow, RowVersion } from "../src/services/web-lists.ts";
import { createCard, createEpic, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { AppSidebar } from "../src/web/app/components/app-sidebar.tsx";
import type { PreviewedCard } from "../src/web/app/components/card-preview.tsx";
import { ListPage } from "../src/web/app/components/list-page.tsx";
import { PoolTable } from "../src/web/app/components/pool-table.tsx";
import {
  filterRows,
  groupRows,
  hasEnded,
  isFiltered,
  optionsOf,
  readView,
  toggled,
  viewParams,
  withEnded,
  withoutFilters,
} from "../src/web/app/list-view.ts";
import { poolShape } from "../src/web/app/pool-list.ts";
import { loader } from "../src/web/app/routes/pool.tsx";
import { SidebarProvider } from "../src/web/app/ui/sidebar.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { columnSpans, hideSteps } from "./utils/table.ts";

// 卡片列表页: 两种排法、筛选、选项, 和它们在网址里的写法

const core = { id: "E1", name: "核心" };
const empty = { id: "E2", name: "没有卡片的" };
const view = { id: "E3", name: "视图" };
const v2: RowVersion = { kind: "unreleased", id: "V2", type: "y" };
const v3: RowVersion = { kind: "unreleased", id: "V3", type: "y" };
const v1: RowVersion = { kind: "released", id: "V1", number: "0.2.0" };
const v4: RowVersion = { kind: "released", id: "V4", number: "0.10.0" };

const card = (id: string, state: CardState, more: Partial<PoolListRow> = {}): PoolListRow => ({
  id,
  title: `卡片 ${id}`,
  type: "story",
  state,
  delayed: false,
  assignment: null,
  epic: null,
  version: null,
  blockers: [],
  links: [],
  ...more,
});

// 顺序打乱, 看得出是谁排的
const rows: PoolListRow[] = [
  card("C1", "pool", { epic: view }),
  card("C12", "validating", { epic: view, version: v2 }),
  card("C3", "validating", { epic: view, version: v3 }),
  card("C4", "developing", { epic: core, version: v2, type: "bug" }),
  card("C5", "exploring", { epic: core, version: { kind: "product" }, type: "spike" }),
  card("C6", "ready"),
  card("C7", "refining"),
  card("C8", "discussing", { version: v3, type: "debt" }),
  card("C9", "done", { epic: core, version: v1 }),
  card("C10", "done", { version: v4 }),
  card("C11", "dropped"),
];
const open = rows.filter(({ state }) => state !== "done" && state !== "dropped");

const shapeOf = (listed: PoolListRow[], focused = ["V3", "V2"]) =>
  poolShape({ rows: listed, epics: [core, empty, view], focused });
const read = (query: string, shape = shapeOf(rows)) => readView(new URLSearchParams(query), shape);

/** 列出每组的名称和编号 */
const groups = (query: string, listed = rows) => {
  const shape = shapeOf(listed);
  const now = read(query, shape);
  return groupRows(filterRows(listed, shape, now), shape, now).map((group) => [
    group.label,
    group.rows.map(({ id }) => id).join(" "),
  ]);
};
const ids = (query: string) => {
  const shape = shapeOf(rows);
  return filterRows(rows, shape, read(query, shape)).map(({ id }) => id);
};

describe("the two arrangements of the pool", () => {
  it("groups by epic, those nearly finished first, then by ID, without empty groups", () => {
    expect(groups("")).toEqual([
      ["E1 核心", "C4 C5 C9"],
      ["E3 视图", "C3 C12 C1"],
      [t("web.dialog.epic.none"), "C8 C6 C7 C10 C11"],
    ]);
  });

  it("groups by state in the same order, then by ID", () => {
    expect(groups("by=state")).toEqual([
      [t("card.state.validating"), "C3 C12"],
      [t("card.state.developing"), "C4"],
      [t("card.state.discussing"), "C8"],
      [t("card.state.exploring"), "C5"],
      [t("card.state.ready"), "C6"],
      [t("card.state.refining"), "C7"],
      [t("card.state.pool"), "C1"],
      [t("card.state.done"), "C9 C10"],
      [t("card.state.dropped"), "C11"],
    ]);
  });

  it("leaves out the groups that the filters empty", () => {
    expect(groups("state=validating")).toEqual([["E3 视图", "C3 C12"]]);
  });
});

describe("the filters of the pool", () => {
  it("keeps the rows that match any value of one filter", () => {
    expect(ids("state=ready&state=refining")).toEqual(["C6", "C7"]);
    expect(ids("epic=E1&epic=none&type=story")).toEqual(["C6", "C7", "C9", "C10", "C11"]);
    expect(ids("version=product&version=V2")).toEqual(["C12", "C4", "C5"]);
    expect(ids("version=none")).toEqual(["C1", "C6", "C7", "C11"]);
  });

  it("keeps the rows that match every filter", () => {
    expect(ids("state=validating&version=V2")).toEqual(["C12"]);
    expect(ids("state=validating&type=bug")).toEqual([]);
  });

  const options = (key: string, listed: PoolListRow[], picked: string[] = []) => {
    const field = shapeOf(listed).filters.find((each) => each.key === key);
    if (field === undefined) throw new Error(key);
    return optionsOf(field, listed, { ...read(""), picked: { [key]: picked } }).map(
      ({ label }) => label,
    );
  };

  it("offers only what the rows have", () => {
    const product = t("web.property.productLayer");
    const none = t("web.lists.noVersion");
    expect(options("epic", open)).toEqual(["E1 核心", "E3 视图", t("web.dialog.epic.none")]);
    expect(options("type", open)).toEqual(
      (["story", "bug", "debt", "spike"] as const).map((type) => t(`card.type.${type}`)),
    );
    expect(options("version", open)).toEqual(["V3", "V2", product, none]);
    expect(options("version", rows)).toEqual(["V3", "V2", product, none, "0.10.0", "0.2.0"]);
    expect(options("state", [card("C1", "pool"), card("C2", "ready")])).toEqual([
      t("card.state.ready"),
      t("card.state.pool"),
    ]);
  });

  it("still offers a picked value that no row has any more", () => {
    const listed = [card("C1", "pool")];
    expect(options("state", listed, ["validating"])).toEqual([
      t("card.state.validating"),
      t("card.state.pool"),
    ]);
    expect(options("epic", listed, ["E2"])[0]).toBe("E2 没有卡片的");
    expect(options("version", listed, ["V3"])).toEqual(["V3", t("web.lists.noVersion")]);
  });

  it("drops the ended values when ended cards are hidden again", () => {
    const query = "state=ready&state=done&state=dropped&type=bug&version=V2&version=V1&ended=1";
    const now = withEnded(read(query), shapeOf(rows), false);
    expect(now).toMatchObject({
      ended: false,
      picked: { epic: [], state: ["ready"], type: ["bug"], version: ["V2"] },
    });
  });

  it("ignores an unreleased version that is not focused", () => {
    const now = read("version=V3&version=V2", shapeOf(open, ["V2"]));
    expect(now.picked.version).toEqual(["V2"]);
    expect(isFiltered(read("version=V3", shapeOf(open, ["V2"])))).toBe(false);
  });

  it("clears every filter and keeps the rest", () => {
    const now = withoutFilters(
      read("by=state&state=ready&type=bug&ended=1&closed=pool&preview=C3"),
    );
    expect(isFiltered(now)).toBe(false);
    expect(viewParams(now, shapeOf(rows)).toString()).toBe(
      "by=state&ended=1&closed=pool&preview=C3",
    );
  });

  it("adds and removes one value", () => {
    expect(toggled(["a"], "b", true)).toEqual(["a", "b"]);
    expect(toggled(["a", "b"], "a", false)).toEqual(["b"]);
  });
});

describe("the address of the pool", () => {
  it("has no parameters by default", () => {
    const now = read("");
    expect(now).toEqual({
      by: "epic",
      picked: { epic: [], state: [], type: [], version: [] },
      ended: false,
      closed: [],
    });
    expect(viewParams(now, shapeOf(rows)).toString()).toBe("");
  });

  it("goes both ways", () => {
    const query =
      "by=state&epic=E1&epic=none&state=validating&state=done&type=bug&version=V2&version=V1&ended=1&closed=validating&closed=E1&preview=C3";
    expect(read(query)).toEqual({
      by: "state",
      picked: {
        epic: ["E1", "none"],
        state: ["validating", "done"],
        type: ["bug"],
        version: ["V2", "V1"],
      },
      ended: true,
      closed: ["validating", "E1"],
      preview: "C3",
    });
    expect(viewParams(read(query), shapeOf(rows)).toString()).toBe(query);
  });

  it("tells whether ended cards are shown", () => {
    expect(hasEnded(new URLSearchParams("ended=1"))).toBe(true);
    expect(hasEnded(new URLSearchParams("state=done"))).toBe(false);
  });
});

describe("the pool page", () => {
  const draw = (query: string, listed: PoolListRow[]) =>
    renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: [`/p1/pool?${query}`] },
        createElement(ListPage<PoolListRow, PreviewedCard>, {
          title: t("web.page.pool"),
          shape: shapeOf(listed),
          rows: listed,
          empty: t("web.project.noCards"),
          noMatch: t("web.lists.noMatchedCards"),
          preview: undefined,
          previewWidth: 50,
          renderPreview: () => null,
          // biome-ignore lint/correctness/noChildrenProp: 它是函数, 类型要求写在属性里
          children: (grouped) => createElement(PoolTable, grouped),
        }),
      ),
    );
  const textOf = (markup: string) =>
    markup
      .replace(/<svg.*?<\/svg>/gs, "")
      .replace(/<[^>]+>/g, "|")
      .replace(/\|+/g, "|");
  const state = t("card.state.validating");
  const passed: Assignment = { assignee: "user", result: "passed" };
  const byAgent: Assignment = { assignee: "agent", result: null };

  it("shows how a card being validated was checked, after the state or the title", () => {
    const listed = [
      card("C1", "validating"),
      card("C2", "validating", { assignment: passed }),
      card("C3", "developing", { assignment: byAgent }),
    ];
    const byEpic = textOf(draw("", listed));
    expect(byEpic).toContain(`|C1|卡片 C1|Story|${state}|${t("web.badge.unchecked")}|`);
    expect(byEpic).toContain(`|C2|卡片 C2|Story|${state}|${assigneeName(passed)}|`);
    expect(byEpic).not.toContain(assigneeName(byAgent));
    const byState = textOf(draw("by=state", listed));
    const none = t("web.dialog.epic.none");
    expect(byState).toContain(`|C1|卡片 C1|${t("web.badge.unchecked")}|Story|${none}|`);
  });

  it("says a card was delayed, after the state or the title", () => {
    const listed = [card("C1", "ready", { delayed: true }), card("C2", "ready")];
    const ready = t("card.state.ready");
    const delayed = t("web.badge.delayed");
    const byEpic = textOf(draw("", listed));
    expect(byEpic).toContain(`|C1|卡片 C1|Story|${ready}|${delayed}|`);
    expect(byEpic.split(`|${delayed}|`)).toHaveLength(2);
    expect(textOf(draw("by=state", listed))).toContain(`|C1|卡片 C1|${delayed}|Story|`);
  });

  it("shows two blockers and links at most, and counts the rest", () => {
    const ids = ["C1", "T2", "C3", "C4"];
    const listed = [card("C9", "pool", { blockers: ids.slice(0, 3), links: ids })];
    expect(textOf(draw("", listed))).toContain("|C1 T2 +1|C1 T2 +2|");
    const two = [card("C9", "pool", { blockers: ids.slice(0, 2), links: ids.slice(0, 1) })];
    expect(textOf(draw("", two))).toContain("|C1 T2|C1|");
  });

  it("writes the type after an open version, not after a released one", () => {
    const text = textOf(
      draw("", [
        card("C1", "developing", { version: { kind: "unreleased", id: "V3", type: "z" } }),
        card("C2", "done", { version: v1 }),
        card("C3", "exploring", { version: { kind: "product" } }),
      ]),
    );
    expect(text).toContain(`|${t("card.state.developing")}|V3 Z|`);
    expect(text).toContain(`|${t("card.state.done")}|0.2.0|`);
    expect(text).toContain(`|${t("card.state.exploring")}|${t("web.property.productLayer")}|`);
  });

  it("hides the blockers and links first, then the type, then the version", () => {
    for (const query of ["", "by=state"]) {
      const markup = draw(query, [card("C1", "pool")]);
      const columns = ["-", "-", "2", "-", "3", "1", "1"];
      expect(hideSteps(markup)).toEqual([columns, ["-", "1", "2", "3"], columns]);
      // 分组那一行: 一直在的列, 和每一档收起的列各占一格
      expect(columnSpans(markup)).toEqual(["3", "2", "1", "1"]);
    }
  });

  it("hides the cards of a closed group, and still counts them", () => {
    const text = textOf(draw("closed=E1", open));
    expect(text).toContain("|E1 核心|2|E3 视图|3|");
    expect(text).not.toContain("|C4|");
  });

  it("says there are no cards, or none that match", () => {
    const none = t("web.project.noCards");
    const noMatch = t("web.lists.noMatchedCards");
    const clear = t("web.lists.clearFilters");
    expect(textOf(draw("", []))).toMatch(new RegExp(`\\|${none}\\|$`));
    expect(textOf(draw("state=validating&type=bug", open))).toMatch(
      new RegExp(`\\|${clear}\\|${noMatch}\\|${clear}\\|$`),
    );
  });
});

describe("what the pool page reads", () => {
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
    createEpic(db, "核心");
    for (const state of ["pool", "done"]) {
      const id = createCard(db, fake.root, { title: state, type: "story" });
      db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, id);
    }
    changeFocus({ db, root: fake.root, home }, "V1", false);
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const load = (query: string) => {
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/pool?${query}`);
    return loader({ request, params: { project: FAKE_ID } } as unknown as LoaderFunctionArgs);
  };

  it("has every epic and the focused versions only", async () => {
    expect(await load("")).toMatchObject({ epics: [{ id: "E1", name: "核心" }], focused: ["V2"] });
  });

  it("has the ended cards only when they are shown", async () => {
    const idsOf = async (query: string) => (await load(query)).rows.map(({ id }) => id);
    expect(await idsOf("state=done")).toEqual(["C1"]);
    expect(await idsOf("ended=1")).toEqual(["C1", "C2"]);
  });
});

describe("the entries of the pool and tasks in the sidebar", () => {
  const hrefs = (path: string) => {
    const sidebar = createElement(AppSidebar, {
      project: { id: "p1", title: "test" },
      data: undefined,
      tree: undefined,
      onNewCard: () => {},
      onNewVersion: () => {},
      switcher: {
        projects: [],
        choosing: false,
        onOpen: () => {},
        onChooseFolder: () => {},
        onNewProject: () => {},
      },
    });
    const markup = renderToStaticMarkup(
      createElement(
        MemoryRouter,
        { initialEntries: [path] },
        createElement(SidebarProvider, null, sidebar),
      ),
    );
    return [...markup.matchAll(/href="(\/p1\/(?:pool|tasks)[^"]*)"/g)].map((match) => match[1]);
  };

  it("keeps the address of the page that is open", () => {
    expect(hrefs("/p1/pool?by=state")).toEqual(["/p1/pool?by=state", "/p1/tasks"]);
    expect(hrefs("/p1/tasks?by=card")).toEqual(["/p1/pool", "/p1/tasks?by=card"]);
  });

  it("starts from the default on the server, elsewhere", () => {
    expect(hrefs("/p1/cards/C1?by=state")).toEqual(["/p1/pool", "/p1/tasks"]);
  });
});
