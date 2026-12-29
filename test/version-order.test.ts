import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Ctx } from "../src/services/context.ts";
import { poolGroups } from "../src/services/pool.ts";
import { taskBoard } from "../src/services/tasks.ts";
import { listPoolRows, listTaskRows } from "../src/services/web-lists.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { releaseVersion } from "../src/store/db/versions.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { filterRows, groupRows, type ListShape, readView } from "../src/web/app/list-view.ts";
import { poolShape } from "../src/web/app/pool-list.ts";
import { taskShape } from "../src/web/app/task-list.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 列表的先后: 同一种状态里按版本类型 Z、Y、X, 没进版本、已发布、绑定产品层的排在一起, 再按编号

describe("the order by the type of the version", () => {
  let fake: FakeProject;
  let db: Db;
  let ctx: Ctx;

  const setState = (table: "cards" | "tasks", id: string, state: string) =>
    db.prepare(`UPDATE ${table} SET state = ? WHERE id = ?`).run(state, id);

  // V1 是 X, V2 和 V4 是 Y, V3 是 Z, V5 是已发布的 Z; 卡片和 Task 都是废弃的
  // Task 反着建: T1 在 C11, T11 在 C1
  beforeEach(() => {
    fake = fakeInit();
    db = openDb(cairnPaths(fake.root).db);
    ctx = { db, root: fake.root, home: fake.base };
    for (const type of ["x", "y", "z", "y", "z"] as const) {
      createVersion(db, fake.root, { type, goal: type, gates: [] });
    }
    releaseVersion(db, "V5", "0.0.1");
    const places = [null, "V4", "V1", "product", "V5", "V1", null, "V5", "V3", "V2", "V3"];
    const cards = places.map((place) => {
      const id = createCard(db, fake.root, { title: `${place}`, type: "spike" });
      setState("cards", id, "dropped");
      db.prepare("UPDATE cards SET version = ?, product_bound = ? WHERE id = ?").run(
        place === "product" ? null : place,
        place === "product" ? 1 : 0,
        id,
      );
      return id;
    });
    for (const cardId of cards.toReversed()) {
      const id = createTask(db, fake.root, { cardId, title: cardId }, "en");
      setState("tasks", id, "dropped");
    }
  });

  afterEach(() => {
    db.close();
    fake.cleanup();
  });

  // Z: C9 C11; Y: C2 (V4) C10 (V2); X: C3 C6; 其余: C1 C7 没进版本, C4 产品层, C5 C8 已发布
  const CARDS = ["C9", "C11", "C2", "C10", "C3", "C6", "C1", "C4", "C5", "C7", "C8"];
  const TASKS = ["T1", "T3", "T2", "T10", "T6", "T9", "T4", "T5", "T7", "T8", "T11"];

  /** 照网址里的排法分组, 列出每组的 key 和编号; 行倒着给, 看得出是网页自己排的 */
  const grouped = <Row extends { id: string }>(
    rows: Row[],
    shapeOf: (rows: Row[]) => ListShape<Row>,
    query: string,
  ) => {
    const reversed = rows.toReversed();
    const shape = shapeOf(reversed);
    const view = readView(new URLSearchParams(`ended=1&${query}`), shape);
    return groupRows(filterRows(reversed, shape, view), shape, view).map((group) => [
      group.value,
      group.rows.map(({ id }) => id),
    ]);
  };
  const poolPage = (query: string) =>
    grouped(
      listPoolRows(ctx, true),
      (rows) => poolShape({ rows, epics: [], focused: ["V1", "V2", "V3", "V4"] }),
      query,
    );
  const taskPage = (query: string) =>
    grouped(
      listTaskRows(ctx, true),
      (rows) => taskShape({ rows, focused: ["V1", "V2", "V3", "V4"] }),
      query,
    );
  const poolLs = () => poolGroups(ctx, { all: true }).flatMap(({ rows }) => rows.map((r) => r.id));

  it("holds in the groups of pool ls, after the state", () => {
    expect(poolLs()).toEqual(CARDS);
    setState("cards", "C7", "pool");
    setState("cards", "C6", "done");
    expect(poolLs()).toEqual(["C7", "C6", ...CARDS.filter((id) => id !== "C7" && id !== "C6")]);
  });

  it("holds in the rows sent to the pool page", () => {
    expect(listPoolRows(ctx, true).map(({ id }) => id)).toEqual(CARDS);
  });

  it("holds on the pool page by epic, after the state", () => {
    expect(poolPage("")).toEqual([["none", CARDS]]);
    setState("cards", "C6", "done");
    expect(poolPage("")).toEqual([["none", ["C6", ...CARDS.filter((id) => id !== "C6")]]]);
  });

  it("holds on the pool page by state", () => {
    expect(poolPage("by=state")).toEqual([["dropped", CARDS]]);
  });

  it("holds on the task page by state, by the version of the card", () => {
    expect(taskPage("")).toEqual([["dropped", TASKS]]);
  });

  it("holds between the cards of the task page by card", () => {
    expect(taskPage("by=card").map(([card]) => card)).toEqual(CARDS);
  });

  it("leaves the tasks of one card in the order of the state, then the number", () => {
    for (const state of ["dropped", "done"]) {
      const id = createTask(db, fake.root, { cardId: "C11", title: state }, "en");
      setState("tasks", id, state);
    }
    const [, tasks] = taskPage("by=card").find(([card]) => card === "C11") ?? [];
    expect(tasks).toEqual(["T13", "T1", "T12"]);
  });

  it("holds between the cards in a column of task ls, which keeps the tasks of a card together", () => {
    const id = createTask(db, fake.root, { cardId: "C11", title: "再一个" }, "en");
    setState("tasks", id, "dropped");
    const [column] = taskBoard(ctx, ["dropped"]);
    expect(column.groups.map(({ card }) => card.id)).toEqual(CARDS);
    expect(column.groups[1].tasks.map((task) => task.id)).toEqual(["T1", "T12"]);
  });
});
