import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Assignment } from "../src/domain/assignee.ts";
import type { CardState, CardType } from "../src/domain/card.ts";
import { commitBackCard, prepareBackCard, readyCard } from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { seenOf } from "../src/services/unchanged.ts";
import { assignVersion, verifyVersion } from "../src/services/versions.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { getRowById } from "../src/store/db/cards.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { flagsOf } from "../src/store/db/flags.ts";
import { listHistory } from "../src/store/db/history.ts";
import { updateTaskAssignment } from "../src/store/db/tasks.ts";
import { findVersion } from "../src/store/db/versions.ts";
import { cairnPaths, globalDataPaths, versionPaths } from "../src/store/paths.ts";
import { readVersion } from "../src/store/schemas/version.ts";
import { t } from "../src/utils/i18n.ts";
import type { CardRequest } from "../src/web/app/card-request.ts";
import { acceptedVersion } from "../src/web/app/components/version-picker.tsx";
import { action, loader } from "../src/web/app/routes/card.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 卡片页挑进版本、产品层、当场新建的版本: 列出哪些, 提交后写进库的结果, 页面旧了、放不进时不执行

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
  createVersion(db, fake.root, { type: "y", goal: "导出", gates: [] });
});

afterEach(() => {
  process.env.HOME = realHome;
  db.close();
  fake.cleanup();
});

function cardIn(state: CardState, type: CardType = "story"): string {
  const id = createCard(db, fake.root, { type, title: "登录页改版" });
  db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, id);
  return id;
}

/** 标上谁在核 V1; 版本里要有卡片、都已结束才能标 */
function checkV1(assignment: Assignment) {
  const ended = cardIn("done");
  db.prepare("UPDATE cards SET version = 'V1' WHERE id = ?").run(ended);
  assignVersion(ctx, "V1", assignment);
}

const params = (id: string) => ({ project: FAKE_ID, card: id });

const pageOf = async (id: string) =>
  loader({ params: params(id) } as unknown as LoaderFunctionArgs);

type Target = Extract<CardRequest, { what: "pick" }>["target"];

/** 挑一张卡, 不给 seen 就按页面现在看到的 */
async function pick(id: string, target: Target, seen?: Awaited<ReturnType<typeof pageOf>>["seen"]) {
  const body: CardRequest = { what: "pick", seen: seen ?? (await pageOf(id)).seen, target };
  const request = new Request(`http://127.0.0.1/${FAKE_ID}/cards/${id}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return action({ request, params: params(id) } as unknown as ActionFunctionArgs);
}

/** 描述库里记下的一张卡片: 状态, 归在哪, 状态历史 */
function saved(id: string) {
  const { state, version, product_bound } = getRowById(db, id);
  return {
    state,
    version,
    product: product_bound === 1,
    history: listHistory(db, "card", id).map((row) => `${row.from_state} → ${row.to_state}`),
  };
}

const untouched = (state: CardState) => ({ state, version: null, product: false, history: [] });

/** 列出有哪些版本, 库里的和目录里的 */
const versions = () => ({
  rows: db.prepare("SELECT id FROM versions ORDER BY id").pluck().all(),
  dirs: readdirSync(join(versionPaths(fake.root, "V1").dir, "..")).sort(),
});

const onlyV1 = { rows: ["V1"], dirs: ["V1"] };

describe("where a card can go", () => {
  it("lists open versions from new to old, with why one takes no story", async () => {
    createVersion(db, fake.root, { type: "z", gates: [] });
    const V1 = {
      id: "V1",
      type: "y",
      goal: "导出",
      verified: false,
      checking: false,
      checked: false,
    };
    const V2 = { id: "V2", type: "z", verified: false, checking: false, checked: false };
    expect((await pageOf(cardIn("ready"))).pickOptions).toEqual([
      {
        choice: { kind: "existing", id: "V2" },
        version: V2,
        allowed: false,
        reason: "storyNotInPatch",
      },
      { choice: { kind: "existing", id: "V1" }, version: V1, allowed: true },
      { choice: { kind: "new" }, allowed: true },
    ]);
  });

  it("offers the product layer to a spike in the pool", async () => {
    const { pickOptions } = await pageOf(cardIn("pool", "spike"));
    expect(pickOptions?.map(({ choice }) => choice.kind)).toEqual(["existing", "new", "product"]);
  });

  it.each([
    ["pool", "story"],
    ["refining", "bug"],
    ["discussing", "story"],
    ["exploring", "spike"],
    ["done", "story"],
  ] as const)("lists nothing on the page of a card in %s (%s)", async (state, type) => {
    expect((await pageOf(cardIn(state, type))).pickOptions).toBeNull();
  });

  it("no longer accepts a picked version that was verified, removed or never picked", () => {
    const version = {
      id: "V1",
      type: "y" as const,
      verified: false,
      checking: false,
      checked: false,
    };
    const open = [{ version, allowed: true as const }];
    const verified = [
      {
        version: { ...version, verified: true },
        allowed: false as const,
        reason: "verified" as const,
      },
    ];
    expect(acceptedVersion(open, "V1")).toEqual(version);
    expect(acceptedVersion(verified, "V1")).toBeUndefined();
    expect(acceptedVersion(open, "V2")).toBeUndefined();
    expect(acceptedVersion(open, null)).toBeUndefined();
  });
});

describe("what a pick saves", () => {
  it("puts a card into a version, clears who was checking it, and marks old tasks for review", async () => {
    const id = cardIn("ready");
    const task = createTask(db, fake.root, { cardId: id, title: "搭页面" }, "en");
    checkV1({ assignee: "user", result: "failed" });
    expect(await pick(id, { kind: "existing", id: "V1" })).toEqual({
      kind: "done",
      value: { id, from: "ready", to: "discussing" },
    });
    expect(saved(id)).toEqual({
      state: "discussing",
      version: "V1",
      product: false,
      history: ["ready → discussing"],
    });
    expect(findVersion(db, "V1")?.assignee).toBeNull();
    expect(flagsOf(db, task)).toEqual(["review"]);
  });

  it("puts a spike into a version", async () => {
    const id = cardIn("pool", "spike");
    expect(await pick(id, { kind: "existing", id: "V1" })).toEqual({
      kind: "done",
      value: { id, from: "pool", to: "exploring" },
    });
    expect(saved(id)).toMatchObject({ state: "exploring", version: "V1", product: false });
  });

  it("puts a spike into the product layer", async () => {
    const id = cardIn("pool", "spike");
    expect(await pick(id, { kind: "product" })).toEqual({
      kind: "done",
      value: { id, from: "pool", to: "exploring" },
    });
    expect(saved(id)).toEqual({
      state: "exploring",
      version: null,
      product: true,
      history: ["pool → exploring"],
    });
  });

  it("creates a version and puts the card into it", async () => {
    const id = cardIn("ready");
    expect(await pick(id, { kind: "new", type: "x", goal: "换一套界面" })).toEqual({
      kind: "done",
      value: { id, from: "ready", to: "discussing" },
    });
    expect(saved(id)).toMatchObject({ state: "discussing", version: "V2" });
    expect(findVersion(db, "V2")?.type).toBe("x");
    expect(readVersion(versionPaths(fake.root, "V2").json).goal).toBe("换一套界面");
    expect(versions()).toEqual({ rows: ["V1", "V2"], dirs: ["V1", "V2"] });
  });
});

describe("a page that is out of date", () => {
  /** 退回梳理中再标为可以开工: 状态名没变, 多了两条历史 */
  function readyAgain(id: string) {
    commitBackCard(ctx, prepareBackCard(ctx, id, "refining").row, "refining", "再想想");
    readyCard(ctx, id);
  }

  it.each<[string, Target]>([
    ["an existing version", { kind: "existing", id: "V1" }],
    ["a new version", { kind: "new", type: "y", goal: "" }],
  ])("picks into %s only after being asked again", async (_, target) => {
    const id = cardIn("ready");
    const { seen } = await pageOf(id);
    readyAgain(id);
    const now = seenOf(ctx, "card", id);
    expect(await pick(id, target, seen)).toEqual({ kind: "changed", now });
    expect(saved(id)).toMatchObject({ state: "ready", version: null });
    expect(versions()).toEqual(onlyV1);
    expect(await pick(id, target)).toMatchObject({ kind: "done" });
    expect(saved(id).state).toBe("discussing");
  });

  it("creates nothing when only who does a task below has changed", async () => {
    const id = cardIn("ready");
    const task = createTask(db, fake.root, { cardId: id, title: "搭页面" }, "en");
    db.prepare("UPDATE tasks SET state = 'doing' WHERE id = ?").run(task);
    const { seen } = await pageOf(id);
    updateTaskAssignment(db, task, { assignee: "agent", result: null, worktree: null });
    expect(await pick(id, { kind: "new", type: "y" }, seen)).toEqual({
      kind: "changed",
      now: seenOf(ctx, "card", id),
    });
    expect(saved(id)).toEqual(untouched("ready"));
    expect(versions()).toEqual(onlyV1);
  });
});

describe("a version that does not take the card any more", () => {
  /** 打开弹框以后版本变了: 卡片没变, 提交时才查得出来 */
  const CHANGES: [string, () => void, () => string][] = [
    [
      "verified",
      () => verifyVersion(ctx, "V1"),
      () => t("common.refusalFact.unverifyVersionFirst", { number: "V1" }),
    ],
    [
      "being checked",
      () => checkV1({ assignee: "agent", result: null }),
      () => t("common.refusalFact.versionCheckedByAgent", { number: "V1" }),
    ],
    [
      "released",
      () => db.prepare("UPDATE versions SET released_at = 'x', number = '0.1.0'").run(),
      () => t("card.versionReleased", { version: "0.1.0" }),
    ],
    [
      "gone",
      () => db.prepare("DELETE FROM versions").run(),
      () => t("card.versionNotFound", { version: "V1" }),
    ],
  ];

  it.each(CHANGES)("is refused with the reason when it is %s", async (_, change, reason) => {
    const id = cardIn("ready");
    const { seen } = await pageOf(id);
    change();
    expect(await pick(id, { kind: "existing", id: "V1" }, seen)).toEqual({
      kind: "refused",
      reason: reason(),
    });
    expect(saved(id)).toEqual(untouched("ready"));
  });

  it("is refused for a story when it is a patch version", async () => {
    createVersion(db, fake.root, { type: "z", gates: [] });
    const id = cardIn("ready");
    expect(await pick(id, { kind: "existing", id: "V2" })).toEqual({
      kind: "refused",
      reason: t("card.patchTakesNoStory", { version: "V2" }),
    });
    expect(saved(id)).toEqual(untouched("ready"));
    expect(existsSync(versionPaths(fake.root, "V2").dir)).toBe(true);
  });
});

describe("the product layer", () => {
  it("is refused for a story", async () => {
    const id = cardIn("ready");
    expect(await pick(id, { kind: "product" })).toEqual({
      kind: "refused",
      reason: t("card.productNeedsSpike", { id, type: "story" }),
    });
    expect(saved(id)).toEqual(untouched("ready"));
  });
});
