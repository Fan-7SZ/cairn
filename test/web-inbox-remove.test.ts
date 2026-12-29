import { existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type ActionFunctionArgs,
  createMemoryRouter,
  type LoaderFunctionArgs,
  RouterProvider,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CardState } from "../src/domain/card.ts";
import type { Ctx } from "../src/services/context.ts";
import type { Seen } from "../src/services/unchanged.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { addBlock, listOpenBlockers } from "../src/store/db/blocks.ts";
import { getRowById, listCards } from "../src/store/db/cards.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { listHistory } from "../src/store/db/history.ts";
import { cairnPaths, cardPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { InboxRequest } from "../src/web/app/inbox.ts";
import InboxPage, { action, loader } from "../src/web/app/routes/inbox.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 在收件箱里删除一张卡片: 弹框里列出什么, 提交后写进库的结果, 页面旧了不执行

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

/** 造一张停在这个状态的卡片 */
function cardIn(state: CardState, title: string): string {
  const id = createCard(db, ctx.root, { type: "story", title });
  db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, id);
  return id;
}

const params = (id: string) => ({ project: FAKE_ID, card: id });

const load = async (id: string) => loader({ params: params(id) } as unknown as LoaderFunctionArgs);

/** 读出页面上右边那张 */
async function shownCard(id: string) {
  const { card } = await load(id);
  if (card === undefined) throw new Error(`${id} is not in the inbox`);
  return card;
}

const remove = (id: string, seen: Seen) => {
  const request = new Request(`http://127.0.0.1/${FAKE_ID}/inbox/${id}`, {
    method: "POST",
    body: JSON.stringify({ what: "remove", id, seen } satisfies InboxRequest),
  });
  return action({ request, params: params(id) } as unknown as ActionFunctionArgs);
};

const cardIds = () => listCards(db).map(({ id }) => id);
const hasDir = (id: string) => existsSync(cardPaths(ctx.root, id).dir);

describe("the cards and tasks that depend on the card", () => {
  it("are listed with their titles and states, leaving out the ones that have ended", async () => {
    const id = cardIn("inbox", "导入");
    const refining = cardIn("refining", "导出");
    const done = cardIn("done", "登录页");
    const dropped = cardIn("dropped", "注册页");
    const developing = cardIn("developing", "列表页");
    const todo = createTask(db, ctx.root, { cardId: developing, title: "搭页面" }, "en");
    const ended = createTask(db, ctx.root, { cardId: developing, title: "写文档" }, "en");
    db.prepare("UPDATE tasks SET state = 'done' WHERE id = ?").run(ended);
    for (const each of [refining, done, dropped, todo, ended]) addBlock(db, each, id);
    // 反过来的、隔了一层的都不算
    addBlock(db, id, cardIn("pool", "它依赖的"));
    addBlock(db, cardIn("pool", "隔了一层的"), refining);

    const { openDependents } = await shownCard(id);
    expect(openDependents).toHaveLength(2);
    expect(openDependents).toEqual(
      expect.arrayContaining([
        { kind: "card", id: refining, title: "导出", state: "refining" },
        { kind: "task", id: todo, title: "搭页面", state: "todo" },
      ]),
    );
  });

  it("are none when nothing depends on it", async () => {
    expect((await shownCard(cardIn("inbox", "导入"))).openDependents).toEqual([]);
  });
});

describe("removing the card", () => {
  it("removes it with its directory, and no longer blocks the ones that depended on it", async () => {
    const id = cardIn("inbox", "导入");
    const dependent = cardIn("refining", "导出");
    addBlock(db, dependent, id);
    expect(listOpenBlockers(db, dependent)).toEqual([id]);
    expect(hasDir(id)).toBe(true);

    const { seen } = await shownCard(id);
    expect(await remove(id, seen)).toMatchObject({ kind: "done", value: { id } });
    expect(cardIds()).toEqual([dependent]);
    expect(hasDir(id)).toBe(false);
    expect(hasDir(dependent)).toBe(true);
    expect(listOpenBlockers(db, dependent)).toEqual([]);
  });

  it("goes ahead when another card has come to depend on it since", async () => {
    const id = cardIn("inbox", "导入");
    const other = cardIn("pool", "导出");
    const { seen } = await shownCard(id);
    addBlock(db, other, id);
    expect(await remove(id, seen)).toMatchObject({ kind: "done", value: { id } });
    expect(cardIds()).toEqual([other]);
  });

  it("does nothing when the card has been accepted since the page was read", async () => {
    const id = cardIn("inbox", "导入");
    const { seen } = await shownCard(id);
    db.prepare("UPDATE cards SET state = 'pool' WHERE id = ?").run(id);
    const history = listHistory(db, "card", id);
    expect(await remove(id, seen)).toMatchObject({ kind: "changed", now: { state: "pool" } });
    expect(getRowById(db, id).state).toBe("pool");
    expect(listHistory(db, "card", id)).toEqual(history);
    expect(hasDir(id)).toBe(true);
  });

  it("tells which card is gone when it has been removed since", async () => {
    const id = cardIn("inbox", "导入");
    const other = cardIn("inbox", "导出");
    const { seen } = await shownCard(id);
    expect(await remove(id, seen)).toMatchObject({ kind: "done" });
    expect(await remove(id, seen)).toEqual({ kind: "gone", id });
    expect(cardIds()).toEqual([other]);
    expect(hasDir(other)).toBe(true);
  });
});

it("has the button to remove a card before the one to accept it, also without a type", async () => {
  const id = createCard(db, ctx.root, { title: "没有类型的" });
  const router = createMemoryRouter(
    [{ id: "inbox", path: "/:project/inbox/:card?", loader, Component: InboxPage }],
    {
      initialEntries: [`/${FAKE_ID}/inbox/${id}`],
      hydrationData: { loaderData: { inbox: await load(id) } },
    },
  );
  const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
  const buttons = [...html.matchAll(/<button([^>]*)>([^<]+)<\/button>/g)].map(
    ([, attributes, text]) => [text, attributes?.includes('disabled=""')],
  );
  expect(buttons).toEqual([
    [t("web.step.remove"), false],
    [t("web.inbox.accept"), true],
  ]);
});
