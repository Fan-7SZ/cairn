import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type ActionFunctionArgs,
  type ClientLoaderFunctionArgs,
  createMemoryRouter,
  type LoaderFunctionArgs,
  RouterProvider,
  redirect,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CardType } from "../src/domain/card.ts";
import { changeProjectWeb, loadProjectWeb, rememberProject } from "../src/services/web.ts";
import { createCard, createEpic } from "../src/store/create.ts";
import { getRowById } from "../src/store/db/cards.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { listHistory } from "../src/store/db/history.ts";
import { cairnDataPaths, cairnPaths, cardPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { AppSidebar } from "../src/web/app/components/app-sidebar.tsx";
import { nextCard } from "../src/web/app/inbox.ts";
import InboxPage, { action, clientLoader, loader } from "../src/web/app/routes/inbox.tsx";
import { loader as layoutLoader } from "../src/web/app/routes/project-layout.tsx";
import { SidebarProvider } from "../src/web/app/ui/sidebar.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 收件箱页: 选中哪一张, 不在了换哪一张, 接收写了什么, 侧栏的圆点

const INBOX = `/${FAKE_ID}/inbox`;

describe("the next card once the current one is gone", () => {
  it.each<[string, string, string[], string[], string | undefined]>([
    ["the one below", "C2", ["C1", "C2", "C3"], ["C1", "C3"], "C3"],
    ["the one above, after the last", "C3", ["C1", "C2", "C3"], ["C1", "C2"], "C2"],
    ["past several that are gone too", "C2", ["C1", "C2", "C3", "C4"], ["C1", "C4"], "C4"],
    ["up past several that are gone too", "C3", ["C1", "C2", "C3", "C4"], ["C1"], "C1"],
    ["one from the old list before a new one", "C2", ["C1", "C2"], ["C9", "C1"], "C1"],
    ["nothing when none is left", "C1", ["C1", "C2"], [], undefined],
    ["the first when there was no list yet", "C7", [], ["C4", "C5"], "C4"],
  ])("is %s", (_name, gone, before, now, next) => {
    expect(nextCard(gone, before, now)).toBe(next);
  });
});

describe("the inbox", () => {
  let fake: FakeProject;
  let home: string;
  let db: Db;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    db = openDb(cairnPaths(fake.root).db);
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const add = (title: string, type?: CardType, epicId?: string) =>
    createCard(db, fake.root, { title, type, epicId });
  const load = (card?: string) =>
    loader({ params: { project: FAKE_ID, card } } as unknown as LoaderFunctionArgs);

  describe("the page", () => {
    it("goes to the first card, in the order of the list", async () => {
      createEpic(db, "视图");
      add("没有分组的");
      add("在分组里的", "story", "E1");
      const moved = await load().catch((thrown: unknown) => thrown);
      expect(moved).toBeInstanceOf(Response);
      const { status, headers } = moved as Response;
      expect([status, headers.get("location")]).toEqual([302, `${INBOX}/C2`]);
    });

    it("adds no history entry when the address is already the inbox", async () => {
      const serverLoader = async () => {
        throw redirect(`${INBOX}/C1`);
      };
      const request = new Request(`http://127.0.0.1${INBOX}`);
      const moved = async (pathname: string) => {
        vi.stubGlobal("window", { location: { pathname } });
        const args = { request, serverLoader } as unknown as ClientLoaderFunctionArgs;
        const { headers } = (await clientLoader(args).catch((thrown) => thrown)) as Response;
        return [headers.get("location"), headers.has("X-Remix-Replace")];
      };
      expect(await moved(INBOX)).toEqual([`${INBOX}/C1`, true]);
      expect(await moved(`/${FAKE_ID}`)).toEqual([`${INBOX}/C1`, false]);
      vi.unstubAllGlobals();
    });

    it("stays when there is no card", async () => {
      expect(await load()).toEqual({ groups: [], card: undefined, detailWidth: 50 });
    });

    it("lists the epics that have cards, and reads the card in the address", async () => {
      createEpic(db, "视图");
      createEpic(db, "空的");
      add("没有分组的");
      add("在分组里的", "story", "E1");
      const page = await load("c1");
      expect(page.groups).toEqual([
        {
          epic: { id: "E1", name: "视图" },
          cards: [{ id: "C2", title: "在分组里的", type: "story" }],
        },
        { epic: null, cards: [{ id: "C1", title: "没有分组的", type: null }] },
      ]);
      expect(page.card).toMatchObject({ id: "C1", title: "没有分组的", type: null, epic: null });
    });

    it("still gives the list when the card in the address is not in the inbox", async () => {
      add("进了待办池的");
      add("还在的");
      db.prepare("UPDATE cards SET state = 'pool' WHERE id = 'C1'").run();
      for (const id of ["C1", "C99"]) {
        const page = await load(id);
        expect(page.groups.flatMap(({ cards }) => cards.map((card) => card.id))).toEqual(["C2"]);
        expect(page.card).toBeUndefined();
      }
    });

    /** 画出整页 */
    const page = async (card: string) => {
      const router = createMemoryRouter(
        [{ id: "inbox", path: "/:project/inbox/:card?", loader, Component: InboxPage }],
        {
          initialEntries: [`${INBOX}/${card}`],
          hydrationData: { loaderData: { inbox: await load(card) } },
        },
      );
      return renderToStaticMarkup(createElement(RouterProvider, { router }));
    };

    it("cannot accept a card without a type before one is chosen", async () => {
      add("没有类型的");
      add("有类型的", "bug");
      const accept = (html: string) =>
        html.match(new RegExp(`<button([^>]*)>${t("web.inbox.accept")}</button>`))?.[1];
      const untyped = await page("C1");
      expect(untyped).toContain(t("web.inbox.chooseType"));
      expect(untyped).toContain('role="combobox"');
      expect(accept(untyped)).toContain('disabled=""');
      const typed = await page("C2");
      expect(typed).not.toContain(t("web.inbox.chooseType"));
      expect(typed).not.toContain('role="combobox"');
      expect(accept(typed)).not.toContain("disabled=");
    });
  });

  describe("accepting", () => {
    /** 照 seen 的样子提交接收 */
    const accept = (id: string, type: CardType, seen: unknown) => {
      const request = new Request(`http://127.0.0.1${INBOX}/${id}`, {
        method: "POST",
        body: JSON.stringify({ what: "accept", id, type, seen }),
      });
      const params = { project: FAKE_ID, card: id };
      return action({ request, params } as unknown as ActionFunctionArgs);
    };

    it("writes the type and the state together, with one more history entry", async () => {
      add("登录页改版");
      const before = listHistory(db, "card", "C1").length;
      const { card } = await load("C1");
      expect(await accept("C1", "debt", card?.seen)).toMatchObject({ kind: "done" });
      expect(getRowById(db, "C1")).toMatchObject({ type: "debt", state: "pool" });
      const history = listHistory(db, "card", "C1");
      expect(history).toHaveLength(before + 1);
      expect(history.at(-1)).toMatchObject({ from_state: "inbox", to_state: "pool" });
    });

    it("does nothing when the card has changed since the page was read", async () => {
      add("登录页改版");
      const { card } = await load("C1");
      db.prepare("UPDATE cards SET state = 'dropped' WHERE id = 'C1'").run();
      const row = getRowById(db, "C1");
      const history = listHistory(db, "card", "C1");
      expect(await accept("C1", "story", card?.seen)).toMatchObject({
        kind: "changed",
        now: { state: "dropped" },
      });
      expect(getRowById(db, "C1")).toEqual(row);
      expect(listHistory(db, "card", "C1")).toEqual(history);
    });
  });

  describe("the dot in the sidebar", () => {
    const layout = () =>
      layoutLoader({ params: { project: FAKE_ID } } as unknown as LoaderFunctionArgs);
    const hasNew = async () => (await layout()).sidebar?.hasNewCards;
    const openedAt = () => loadProjectWeb(home, FAKE_ID).inboxOpenedAt;
    const open = (at: string) => changeProjectWeb(home, FAKE_ID, { inboxOpenedAt: at });

    it("counts every card as new until the inbox is opened", async () => {
      expect(await hasNew()).toBe(false);
      add("登录页改版");
      expect(await hasNew()).toBe(true);
      await load("C1");
      expect(await hasNew()).toBe(false);
    });

    it("compares when the cards were added with when the inbox was opened", async () => {
      add("登录页改版");
      const added = getRowById(db, "C1").created_at;
      open("2000-01-01T00:00:00.000Z");
      expect(await hasNew()).toBe(true);
      open(added);
      expect(await hasNew()).toBe(false);
    });

    it("leaves out new cards that are only in the pool", async () => {
      add("登录页改版");
      db.prepare("UPDATE cards SET state = 'pool'").run();
      expect(await hasNew()).toBe(false);
    });

    it("writes the time only when there is a new card", async () => {
      await load();
      expect(openedAt()).toBeUndefined();
      add("登录页改版");
      const future = "2999-01-01T00:00:00.000Z";
      open(future);
      await load("C1");
      expect(openedAt()).toBe(future);
      open("2000-01-01T00:00:00.000Z");
      const from = new Date().toISOString();
      await load("C1");
      expect((openedAt() as string) >= from).toBe(true);
    });

    it("is left out when it cannot be read, and the sidebar still works", async () => {
      add("登录页改版");
      expect(await hasNew()).toBe(true);
      open("2000-01-01T00:00:00.000Z");
      const { web } = cairnDataPaths(home, FAKE_ID);
      writeFileSync(web, "{");
      expect(await layout()).toEqual({
        id: FAKE_ID,
        title: "test",
        others: [],
        sidebar: undefined,
        sidebarCollapsed: false,
      });
      db.close();
      writeFileSync(web, "{}");
      writeFileSync(cairnPaths(fake.root).db, "not a database");
      expect(await layout()).toEqual({
        id: FAKE_ID,
        title: "test",
        others: [],
        sidebar: undefined,
        sidebarCollapsed: false,
      });
    });

    it("is drawn next to the inbox, but not while the inbox is open", () => {
      const draw = (path: string, hasNewCards: boolean) => {
        const sidebar = createElement(AppSidebar, {
          project: { id: FAKE_ID, title: "test" },
          data: {
            hasNewCards,
            counts: { attention: 1, inbox: 1, pool: 0, tasks: 0 },
            versions: [],
          },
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
        const element = createElement(SidebarProvider, null, sidebar);
        const router = createMemoryRouter([{ path: "*", element }], { initialEntries: [path] });
        return renderToStaticMarkup(createElement(RouterProvider, { router }));
      };
      const dot = `role="img" aria-label="${t("web.sidebar.newCards")}"`;
      expect(draw(`/${FAKE_ID}`, true)).toContain(dot);
      expect(draw(`/${FAKE_ID}`, false)).not.toContain(dot);
      for (const path of [INBOX, `${INBOX}/C1`]) {
        const html = draw(path, true);
        expect(html).not.toContain(dot);
        expect(html.match(/<a[^>]*aria-current="page"[^>]*>/)?.[0]).toContain(`href="${INBOX}"`);
      }
    });
  });

  it("shows the error page when the content of a card is broken", async () => {
    add("登录页改版");
    const { json } = cardPaths(fake.root, "C1");
    writeFileSync(json, readFileSync(json, "utf8").slice(1));
    await expect(load("C1")).rejects.toBeTruthy();
  });
});
