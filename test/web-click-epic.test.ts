import "./utils/dom.ts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addEpic,
  attachCards,
  epicCardIds,
  epicInfo,
  listEpicSummaries,
  removeEpic,
  updateEpic,
} from "../src/services/epics.ts";
import { t } from "../src/utils/i18n.ts";
import {
  closeWeb,
  disconnected,
  inSection,
  notDone,
  openWeb,
  optional,
  seeNoDialog,
  seeToasts,
  toasts,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 项目页的分组: 新建、改名称和描述、管理卡片、删除, 展开了哪些写在网址里

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const openProject = (query = "") => openWeb(webUrl(`/project${query}`));
const section = () => inSection(t("web.tree.epics"));
const inDialog = () => within(screen.getByRole("dialog"));
const choose = (name: string) => inDialog().getByRole("button", { name });
const dialog = (name: string) => screen.findByRole("dialog", { name });
const name = () => inDialog().getByRole("textbox", { name: t("web.dialog.epicInfo.name") });
const description = () =>
  inDialog().getByRole("textbox", { name: optional(t("web.dialog.epicInfo.description")) });
const save = () => choose(t("web.dialog.save"));

/** 从第几个分组的菜单里点一项 */
async function pickInMenu(app: WebApp, item: string, index = 0) {
  const menus = section().getAllByRole("button", { name: t("web.list.more") });
  await app.user.click(menus[index] as HTMLElement);
  await app.user.click(await screen.findByRole("menuitem", { name: new RegExp(`^${item}`) }));
}

describe("opening and closing epics", () => {
  it("keeps which ones are open in the address, without adding to the history", async () => {
    const login = addEpic(project.ctx, "登录");
    const pay = addEpic(project.ctx, "支付");
    attachCards(project.ctx, login, [project.card("pool", { title: "登录页改版" })]);
    const app = await openWeb(webUrl("/pool"));
    app.goTo(webUrl("/project"));
    await screen.findByRole("heading", { name: t("web.tree.epics") });
    const toggle = (id: string) => section().getByRole("button", { name: new RegExp(`^${id}`) });
    const isOpen = (id: string) => toggle(id).getAttribute("aria-expanded") === "true";
    expect(section().queryByText("登录页改版")).toBeNull();
    await app.user.click(toggle(login));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/project?open=${login}`)));
    expect(section().queryByText("登录页改版")).not.toBeNull();
    await app.user.click(toggle(pay));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/project?open=${login}&open=${pay}`)));
    expect([isOpen(login), isOpen(pay)]).toEqual([true, true]);
    await app.user.click(section().getByRole("link", { name: /登录页改版/ }));
    await waitFor(() => expect(app.url()).toBe(webUrl("/cards/C1")));
    app.goTo(-1);
    await waitFor(() => expect(app.url()).toBe(webUrl(`/project?open=${login}&open=${pay}`)));
    await app.user.click(await section().findByRole("button", { name: new RegExp(`^${login}`) }));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/project?open=${pay}`)));
    expect([isOpen(login), isOpen(pay)]).toEqual([false, true]);
    app.goTo(-1);
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool")));
  });
});

describe("creating an epic", () => {
  const openCreate = async () => {
    const app = await openProject();
    await app.user.click(section().getByRole("button", { name: t("web.dialog.epicInfo.create") }));
    await dialog(t("web.dialog.epicInfo.create"));
    return app;
  };
  const submit = () => choose(t("web.dialog.epicInfo.submit"));

  it("creates it with a name and a description", async () => {
    const app = await openCreate();
    expect(submit()).toHaveProperty("disabled", true);
    await app.user.type(name(), " 登录 ");
    await app.user.type(description(), "登录相关的");
    await app.user.click(submit());
    await seeToasts({ title: t("web.toast.created", { id: "E1" }) });
    await seeNoDialog();
    expect(epicInfo(project.ctx, "E1")).toEqual({ name: "登录", description: "登录相关的" });
    expect(section().queryByText("E1 登录")).not.toBeNull();
  });

  it("keeps what was filled in and says why when the name is taken", async () => {
    addEpic(project.ctx, "登录");
    const app = await openCreate();
    await app.user.type(name(), "登录");
    await app.user.type(description(), "写了很多");
    await app.user.click(submit());
    await inDialog().findByText(t("epic.alreadyExists", { name: "登录" }));
    expect(description()).toHaveProperty("value", "写了很多");
    await app.user.type(name(), "页");
    await app.user.click(submit());
    await seeNoDialog();
    expect(listEpicSummaries(project.ctx).map(({ name }) => name)).toEqual(["登录", "登录页"]);
  });
});

describe("editing an epic", () => {
  const openEdit = async (query = "") => {
    const app = await openProject(query);
    await pickInMenu(app, t("web.list.edit"));
    await dialog(t("web.dialog.epicInfo.edit"));
    return app;
  };

  it("changes the name, and clearing the description takes it away", async () => {
    const id = addEpic(project.ctx, "登录", "登录相关的");
    const app = await openEdit();
    expect(name()).toHaveProperty("value", "登录");
    expect(description()).toHaveProperty("value", "登录相关的");
    await app.user.type(name(), "和注册");
    await app.user.clear(description());
    await app.user.click(save());
    await seeNoDialog();
    expect(epicInfo(project.ctx, id)).toEqual({ name: "登录和注册", description: null });
    expect(toasts()).toEqual([]);
  });

  it("asks again when it was changed elsewhere, then overwrites it", async () => {
    const id = addEpic(project.ctx, "登录");
    const app = await openEdit();
    await app.user.type(name(), "和注册");
    updateEpic(project.ctx, id, { desc: "别处写的" });
    await app.user.click(save());
    await inDialog().findByText(t("web.text.changed"));
    expect(name()).toHaveProperty("value", "登录和注册");
    expect(epicInfo(project.ctx, id).description).toBe("别处写的");
    await app.user.click(save());
    await seeNoDialog();
    expect(epicInfo(project.ctx, id)).toEqual({ name: "登录和注册", description: null });
  });

  it("closes and says it is not found when it was removed elsewhere", async () => {
    const id = addEpic(project.ctx, "登录");
    const app = await openEdit();
    await app.user.type(name(), "和注册");
    removeEpic(project.ctx, id);
    await app.user.click(save());
    await seeToasts(notDone(t("web.error.notFound", { id })));
    await seeNoDialog();
  });
});

describe("removing an epic", () => {
  const openRemove = async (id: string) => {
    const app = await openProject();
    await pickInMenu(app, t("web.list.remove"));
    await dialog(t("web.dialog.remove.title", { name: id }));
    return app;
  };

  it("asks first, then removes it and puts the focus on the create button", async () => {
    const id = addEpic(project.ctx, "登录");
    const app = await openRemove(id);
    await app.user.click(choose(t("web.dialog.remove.submit")));
    await seeToasts({ title: t("web.toast.removed", { id }) });
    await seeNoDialog();
    expect(listEpicSummaries(project.ctx)).toEqual([]);
    const create = section().getByRole("button", { name: t("web.dialog.epicInfo.create") });
    await waitFor(() => expect(document.activeElement).toBe(create));
  });

  it("cannot be removed while it has cards", async () => {
    const id = addEpic(project.ctx, "登录");
    attachCards(project.ctx, id, [project.card("pool")]);
    const app = await openProject();
    await pickInMenu(app, t("web.list.remove"));
    const item = screen.getByRole("menuitem", { name: new RegExp(`^${t("web.list.remove")}`) });
    expect(item.textContent).toContain(t("web.project.epicHasCards"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes and says why when a card was added elsewhere", async () => {
    const id = addEpic(project.ctx, "登录");
    const app = await openRemove(id);
    attachCards(project.ctx, id, [project.card("pool")]);
    await app.user.click(choose(t("web.dialog.remove.submit")));
    await seeToasts(notDone(t("web.project.epicHasCards")));
    await seeNoDialog();
    expect(listEpicSummaries(project.ctx)).toHaveLength(1);
  });
});

describe("managing the cards of an epic", () => {
  let epic: string;
  let login: string;
  let pay: string;
  const search = () => inDialog().getByRole("combobox");
  const option = (name: RegExp) => screen.findByRole("option", { name });
  const removeLabel = (id: string) => t("web.picker.remove", { id });
  const picked = () =>
    inDialog()
      .queryAllByRole("button", { name: /^Remove / })
      .map((each) => each.getAttribute("aria-label"));
  const cards = () => epicCardIds(project.ctx, epic).toSorted();

  beforeEach(() => {
    epic = addEpic(project.ctx, "登录");
    login = project.card("pool", { title: "登录页" });
    pay = project.card("pool", { title: "支付页" });
  });

  const openManage = async () => {
    const app = await openProject();
    await pickInMenu(app, t("web.project.manageCards"));
    await dialog(t("web.dialog.epicCards.title", { id: epic }));
    return app;
  };

  it("adds and removes several in one go", async () => {
    attachCards(project.ctx, epic, [login]);
    const app = await openManage();
    expect(picked()).toEqual([removeLabel(login)]);
    expect(save()).toHaveProperty("disabled", true);
    await app.user.type(search(), "支付");
    await app.user.click(await option(/支付页/));
    // 新加的排在前面
    expect(picked()).toEqual([removeLabel(pay), removeLabel(login)]);
    await app.user.click(choose(removeLabel(login)));
    await app.user.click(save());
    await seeNoDialog();
    expect(cards()).toEqual([pay]);
  });

  it("says which epic a card will leave", async () => {
    const other = addEpic(project.ctx, "支付");
    attachCards(project.ctx, other, [pay]);
    const app = await openManage();
    await app.user.type(search(), "页");
    expect((await option(/支付页/)).textContent).toContain(`${other} 支付`);
    expect((await option(/登录页/)).textContent).toContain(t("web.dialog.epic.none"));
    await app.user.click(await option(/支付页/));
    const moved = t("web.dialog.epicCards.moved", { id: pay, epic: `${other} 支付` });
    expect(inDialog().queryByText(moved)).not.toBeNull();
    await app.user.click(save());
    await seeNoDialog();
    expect(cards()).toEqual([pay]);
    expect(epicCardIds(project.ctx, other)).toEqual([]);
  });

  it("can take back what was just added or removed", async () => {
    attachCards(project.ctx, epic, [login]);
    const app = await openManage();
    await app.user.type(search(), "支付");
    await app.user.click(await option(/支付页/));
    await app.user.click(choose(removeLabel(pay)));
    expect(picked()).toEqual([removeLabel(login)]);
    await app.user.click(choose(removeLabel(login)));
    expect(picked()).toEqual([]);
    await app.user.type(search(), "登录");
    await app.user.click(await option(/登录页/));
    expect(picked()).toEqual([removeLabel(login)]);
    expect(save()).toHaveProperty("disabled", true);
  });

  it("lists a card once when it was added elsewhere too", async () => {
    const app = await openManage();
    await app.user.type(search(), "支付");
    await app.user.click(await option(/支付页/));
    attachCards(project.ctx, epic, [login, pay]);
    await app.user.click(save());
    await inDialog().findByText(t("web.text.changed"));
    expect(picked().toSorted()).toEqual([removeLabel(login), removeLabel(pay)]);
  });

  it("lists what was added elsewhere before asking again, and keeps it", async () => {
    const app = await openManage();
    await app.user.type(search(), "支付");
    await app.user.click(await option(/支付页/));
    attachCards(project.ctx, epic, [login]);
    await app.user.click(save());
    await inDialog().findByText(t("web.text.changed"));
    expect(picked()).toEqual([removeLabel(pay), removeLabel(login)]);
    expect(cards()).toEqual([login]);
    await app.user.click(save());
    await seeNoDialog();
    expect(cards()).toEqual([login, pay]);
  });

  it("does not open when it cannot connect", async () => {
    const app = await openProject();
    app.disconnect();
    await pickInMenu(app, t("web.project.manageCards"));
    await seeToasts(disconnected());
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
