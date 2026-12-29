import "./utils/dom.ts";
import { existsSync, renameSync } from "node:fs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type CardType, cardStateName, cardTypeName } from "../src/domain/card.ts";
import { versionTypeName } from "../src/domain/version.ts";
import { blockCard, cardDetail, setCard } from "../src/services/cards.ts";
import { addEpic, epicCardIds, epicInfo } from "../src/services/epics.ts";
import { getVersion, versionDetail } from "../src/services/versions.ts";
import { getRowById, listCards } from "../src/store/db/cards.ts";
import { cardPaths } from "../src/store/paths.ts";
import { currentLanguage, t } from "../src/utils/i18n.ts";
import {
  closeWeb,
  disconnected,
  notDone,
  openWeb,
  optional,
  seeNoDialog,
  seeToasts,
  toasts,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 收件箱里接收、删除一张以后换成哪一张, 和侧栏上的新建卡片、新建版本

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const inDialog = () => within(screen.getByRole("dialog"));
const choose = (name: string) => inDialog().getByRole("button", { name });
const typeName = (type: CardType) => cardTypeName(type, currentLanguage());
const inboxUrl = (id: string) => webUrl(`/inbox/${id}`);
const noType = (id: string) =>
  project.db.prepare("UPDATE cards SET type = NULL WHERE id = ?").run(id);
const accept = () => button(t("web.inbox.accept"));

/** 在一个下拉里选一项 */
async function select({ user }: WebApp, box: string, item: string) {
  await user.click(screen.getByRole("combobox", { name: box }));
  await user.click(await screen.findByRole("option", { name: item }));
}

/** 往收件箱放三张 */
const three = () => ["第一张", "第二张", "第三张"].map((title) => project.card("inbox", { title }));

describe("accepting a card", () => {
  it("moves it to the pool, goes to the next one and offers to view it", async () => {
    const [first, second] = three() as [string, string, string];
    const app = await openWeb(inboxUrl(first));
    await app.user.click(accept());
    await waitFor(() => expect(app.url()).toBe(inboxUrl(second)));
    await seeToasts({ title: t("web.toast.accepted", { id: first }), action: t("web.toast.view") });
    expect(project.stateOf(first)).toBe("pool");
    expect(project.stateOf(second)).toBe("inbox");
    await app.user.click(button(t("web.toast.view")));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/cards/${first}`)));
  });

  it("goes to the one above after the last, and to an empty page after the only one", async () => {
    const [first, second, third] = three() as [string, string, string];
    const app = await openWeb(inboxUrl(third));
    await app.user.click(accept());
    await waitFor(() => expect(app.url()).toBe(inboxUrl(second)));
    await screen.findByRole("button", { name: "第二张" });
    await app.user.click(accept());
    await waitFor(() => expect(app.url()).toBe(inboxUrl(first)));
    await screen.findByRole("button", { name: "第一张" });
    await app.user.click(accept());
    await waitFor(() => expect(app.url()).toBe(webUrl("/inbox")));
    expect(screen.queryByRole("button", { name: t("web.inbox.accept") })).toBeNull();
    expect(listCards(project.db).map(({ state }) => state)).toEqual(["pool", "pool", "pool"]);
  });

  it("needs a type first, and a chosen type is not carried over to the next card", async () => {
    const [first, second] = three() as [string, string, string];
    noType(first);
    noType(second);
    const app = await openWeb(inboxUrl(first));
    expect(accept()).toHaveProperty("disabled", true);
    expect(screen.queryByText(t("web.inbox.chooseType"))).not.toBeNull();
    await select(app, t("web.property.type"), typeName("debt"));
    expect(screen.queryByText(t("web.inbox.chooseType"))).toBeNull();
    expect(getRowById(project.db, first).type).toBeNull();
    await app.user.click(accept());
    await waitFor(() => expect(app.url()).toBe(inboxUrl(second)));
    expect(getRowById(project.db, first)).toMatchObject({ type: "debt", state: "pool" });
    await waitFor(() => expect(accept()).toHaveProperty("disabled", true));
  });

  it("says the state and moves on when it was accepted elsewhere", async () => {
    const [first, second] = three() as [string, string, string];
    const app = await openWeb(inboxUrl(first));
    project.setCard(first, "refining");
    await app.user.click(accept());
    await seeToasts(notDone(t("web.toast.now", { id: first, state: cardStateName("refining") })));
    await waitFor(() => expect(app.url()).toBe(inboxUrl(second)));
    expect(project.stateOf(first)).toBe("refining");
  });

  it("says it is not found when it was removed elsewhere", async () => {
    const [first, second] = three() as [string, string, string];
    const app = await openWeb(inboxUrl(first));
    project.db.prepare("DELETE FROM cards WHERE id = ?").run(first);
    await app.user.click(accept());
    await seeToasts(notDone(t("web.error.notFound", { id: first })));
    await waitFor(() => expect(app.url()).toBe(inboxUrl(second)));
  });
});

describe("which card is shown", () => {
  it("opens the first one, also when asked for one that is not in the inbox", async () => {
    const [first, second] = three() as [string, string, string];
    const app = await openWeb(webUrl("/inbox"));
    await waitFor(() => expect(app.url()).toBe(inboxUrl(first)));
    project.setCard(second, "pool");
    app.goTo(inboxUrl(second));
    await waitFor(() => expect(app.url()).toBe(inboxUrl(first)));
    expect(toasts()).toEqual([]);
  });

  it("does not go through the cards already accepted when going back", async () => {
    const [first, second] = three() as [string, string, string];
    const app = await openWeb(webUrl("/pool"));
    app.goTo(inboxUrl(first));
    await app.user.click(await screen.findByRole("button", { name: t("web.inbox.accept") }));
    await waitFor(() => expect(app.url()).toBe(inboxUrl(second)));
    app.goTo(-1);
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool")));
  });

  it("moves on without a word when the shown one is accepted elsewhere", async () => {
    const [, second, third] = three() as [string, string, string];
    const app = await openWeb(inboxUrl(second));
    project.setCard(second, "pool");
    app.show();
    await waitFor(() => expect(app.url()).toBe(inboxUrl(third)));
    await screen.findByRole("button", { name: "第三张" });
    expect(toasts()).toEqual([]);
  });
});

describe("removing a card from the inbox", () => {
  const openRemove = async (id: string) => {
    const app = await openWeb(inboxUrl(id));
    await app.user.click(button(t("web.step.remove")));
    await screen.findByRole("dialog", { name: t("web.dialog.remove.title", { name: id }) });
    return app;
  };
  const confirm = () => choose(t("web.dialog.remove.submit"));

  it("lists what depends on it, removes its folder too and goes to the next one", async () => {
    const [first, second] = three() as [string, string, string];
    blockCard(project.ctx, second, first);
    const app = await openRemove(first);
    const dependents = inDialog().getByRole("group", { name: t("web.dialog.drop.dependents") });
    expect(dependents.textContent).toContain(`${second}第二张`);
    expect(inDialog().queryByText(t("web.dialog.remove.cardHint"))).not.toBeNull();
    await app.user.click(confirm());
    await waitFor(() => expect(app.url()).toBe(inboxUrl(second)));
    await seeToasts({ title: t("web.toast.removed", { id: first }) });
    await seeNoDialog();
    expect(existsSync(cardPaths(project.root, first).dir)).toBe(false);
    expect(listCards(project.db)).toHaveLength(2);
    const current = screen.getByRole("link", { name: /第二张/, current: "page" });
    await waitFor(() => expect(document.activeElement).toBe(current));
  });

  it("closes and says the state when it was accepted elsewhere", async () => {
    const [first] = three() as [string, string, string];
    const app = await openRemove(first);
    project.setCard(first, "pool");
    await app.user.click(confirm());
    await seeToasts(notDone(t("web.toast.now", { id: first, state: cardStateName("pool") })));
    await seeNoDialog();
    expect(project.stateOf(first)).toBe("pool");
  });

  it("gives the focus back when canceled", async () => {
    const [first] = three() as [string, string, string];
    const app = await openRemove(first);
    await app.user.click(choose(t("web.dialog.cancel")));
    await seeNoDialog();
    await waitFor(() => expect(document.activeElement).toBe(button(t("web.step.remove"))));
    expect(project.stateOf(first)).toBe("inbox");
  });
});

describe("creating a card from the sidebar", () => {
  const openNew = async (url = webUrl("/pool")) => {
    const app = await openWeb(url);
    await app.user.click(button(t("web.sidebar.newCard")));
    await screen.findByRole("dialog", { name: t("web.dialog.newCard.title") });
    return app;
  };
  const field = (name: string) => inDialog().getByRole("textbox", { name });
  const title = () => field(t("web.dialog.newCard.cardTitle"));
  const create = () => choose(t("web.dialog.newCard.submit"));
  const epicBox = () => optional(t("web.dialog.newCard.epic"));

  it("only needs a title for the inbox, stays on the page and offers to view it", async () => {
    const app = await openNew();
    expect(create()).toHaveProperty("disabled", true);
    await app.user.type(title(), "登录页改版");
    await app.user.click(create());
    await seeToasts({ title: t("web.toast.created", { id: "C1" }), action: t("web.toast.view") });
    await seeNoDialog();
    expect(app.url()).toBe(webUrl("/pool"));
    expect(getRowById(project.db, "C1")).toMatchObject({
      state: "inbox",
      type: null,
      epic_id: null,
    });
    await app.user.click(button(t("web.toast.view")));
    // 收件箱里的卡片在收件箱里看
    await waitFor(() => expect(app.url()).toBe(inboxUrl("C1")));
  });

  it("can be started from the empty inbox, which then shows the new card", async () => {
    const app = await openWeb(webUrl("/inbox"));
    const inPage = () =>
      within(screen.getByRole("main")).queryByRole("button", { name: t("web.sidebar.newCard") });
    await app.user.click(inPage() as HTMLElement);
    await screen.findByRole("dialog", { name: t("web.dialog.newCard.title") });
    await app.user.type(title(), "登录页改版");
    await app.user.click(create());
    await seeNoDialog();
    await waitFor(() => expect(app.url()).toBe(inboxUrl("C1")));
    expect(inPage()).toBeNull();
  });

  it("needs a type for the pool, and puts the card into the chosen epic", async () => {
    const epic = addEpic(project.ctx, "登录");
    const app = await openNew();
    await app.user.type(title(), "登录页改版");
    await app.user.click(inDialog().getByRole("radio", { name: t("web.dialog.newCard.pool") }));
    expect(create()).toHaveProperty("disabled", true);
    await select(app, t("web.dialog.newCard.type"), typeName("story"));
    await select(app, epicBox(), `${epic} 登录`);
    await app.user.type(field(optional(t("web.dialog.newCard.description"))), "改一改");
    await app.user.click(create());
    await seeNoDialog();
    expect(getRowById(project.db, "C1")).toMatchObject({
      state: "pool",
      type: "story",
      epic_id: epic,
    });
    expect(cardDetail(project.ctx, "C1").card.description).toBe("改一改");
  });

  it("can create the epic at the same time, and keeps everything when its name is taken", async () => {
    addEpic(project.ctx, "登录");
    const app = await openNew();
    await app.user.type(title(), "登录页改版");
    await select(app, epicBox(), t("web.dialog.newCard.newEpic"));
    expect(create()).toHaveProperty("disabled", true);
    await app.user.type(field(t("web.dialog.newCard.epicName")), "登录");
    await app.user.type(field(optional(t("web.dialog.newCard.epicDescription"))), "新的");
    await app.user.click(create());
    await inDialog().findByText(t("epic.alreadyExists", { name: "登录" }));
    expect(title()).toHaveProperty("value", "登录页改版");
    expect(listCards(project.db)).toEqual([]);
    await app.user.type(field(t("web.dialog.newCard.epicName")), "页");
    await app.user.click(create());
    await seeNoDialog();
    expect(epicInfo(project.ctx, "E2")).toEqual({ name: "登录页", description: "新的" });
    expect(epicCardIds(project.ctx, "E2")).toEqual(["C1"]);
  });

  it("does not open when it cannot connect", async () => {
    const app = await openWeb(webUrl("/pool"));
    app.disconnect();
    await app.user.click(button(t("web.sidebar.newCard")));
    await seeToasts(disconnected());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("creating a version from the project menu", () => {
  const openNew = async () => {
    const app = await openWeb(webUrl("/pool"));
    await app.user.click(button(/^test/));
    await app.user.click(
      await screen.findByRole("menuitem", { name: t("web.sidebar.newVersion") }),
    );
    await screen.findByRole("dialog", { name: t("web.dialog.newVersion.title") });
    return app;
  };
  const type = (name: string) => inDialog().getByRole("radio", { name });
  const goal = () =>
    inDialog().getByRole("textbox", { name: optional(t("web.dialog.newVersion.goal")) });
  const create = () => choose(t("web.dialog.newVersion.submit"));

  it("goes to the new version", async () => {
    const app = await openNew();
    expect(create()).toHaveProperty("disabled", true);
    await app.user.click(type(versionTypeName("y")));
    await app.user.type(goal(), "登录好用");
    await app.user.click(create());
    await waitFor(() => expect(app.url()).toBe(webUrl("/versions/V1")));
    await seeNoDialog();
    expect(getVersion(project.ctx, "V1").type).toBe("y");
    expect(versionDetail(project.ctx, "V1").goal).toBe("登录好用");
  });

  it("explains the first major version only until 1.0.0 is released", async () => {
    const app = await openNew();
    const hint = t("web.dialog.newVersion.firstMajor");
    expect(inDialog().queryByText(hint)).toBeNull();
    await app.user.click(type(versionTypeName("x")));
    expect(inDialog().queryByText(hint)).not.toBeNull();
    await app.user.click(choose(t("web.dialog.cancel")));
    await seeNoDialog();
    const id = project.version("x");
    project.db
      .prepare("UPDATE versions SET number = '1.0.0', released_at = '2026-12-25' WHERE id = ?")
      .run(id);
    await app.user.click(button(/^test/));
    await app.user.click(
      await screen.findByRole("menuitem", { name: t("web.sidebar.newVersion") }),
    );
    await screen.findByRole("dialog");
    await app.user.click(type(versionTypeName("x")));
    expect(inDialog().queryByText(hint)).toBeNull();
  });
});

describe("when the project folder was moved away", () => {
  it("says so instead of opening the dialog", async () => {
    const app = await openWeb(webUrl("/pool"));
    renameSync(project.root, `${project.root}-moved`);
    await app.user.click(button(t("web.sidebar.newCard")));
    await seeToasts(notDone(t("web.error.projectNotFound")));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("editing in the inbox", () => {
  it("does not carry a half-written title over to the next card", async () => {
    const [first, second] = three() as [string, string, string];
    const app = await openWeb(inboxUrl(first));
    await app.user.click(button("第一张"));
    await app.user.keyboard(" 写了一半");
    await app.user.click(screen.getByRole("link", { name: /第二张/ }));
    await waitFor(() => expect(app.url()).toBe(inboxUrl(second)));
    await screen.findByRole("button", { name: "第二张" });
    expect(screen.queryByRole("textbox", { name: t("web.text.title") })).toBeNull();
    expect(cardDetail(project.ctx, first).card.title).toBe("第一张");
    setCard(project.ctx, second, { title: "改过的第二张" });
    app.show();
    await screen.findByRole("button", { name: "改过的第二张" });
  });
});
