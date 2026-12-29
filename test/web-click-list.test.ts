import "./utils/dom.ts";
import { readFileSync, writeFileSync } from "node:fs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardStateName, cardTypeName } from "../src/domain/card.ts";
import { taskStateName } from "../src/domain/task.ts";
import { addEpic, attachCards } from "../src/services/epics.ts";
import { blockTask } from "../src/services/tasks.ts";
import { cardPaths } from "../src/store/paths.ts";
import { currentLanguage, t } from "../src/utils/i18n.ts";
import { closeWeb, openWeb, type WebApp } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 卡片列表页、Task 页: 排法、筛选、收起的分组写在网址里, 回来时都还在

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const page = () => within(screen.getByRole("main"));
/** 表格里现在列出的标题, 每行的第一个链接 */
const titles = () =>
  page()
    .queryAllByRole("row")
    .flatMap((row) => within(row).queryAllByRole("link").slice(0, 1))
    .map((link) => link.textContent);
/** 每个分组的标题 */
const groups = () =>
  page()
    .queryAllByRole("button", { expanded: true })
    .filter((each) => each.closest("table"))
    .map((each) => each.textContent);
const groupBy = ({ user }: WebApp, name: string) =>
  user.click(page().getByRole("button", { name }));
/** 点开一个筛选, 勾一个值 */
async function filter({ user }: WebApp, name: string, value: string) {
  const [trigger] = page()
    .getAllByRole("button", { name: new RegExp(`^${name}`) })
    .filter((each) => !each.closest("table"));
  await user.click(trigger as HTMLElement);
  await user.click(await screen.findByRole("menuitemcheckbox", { name: value }));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
}
const ended = () => screen.getByRole("checkbox", { name: t("web.lists.showEnded") });
const clear = () => page().getAllByRole("button", { name: t("web.lists.clearFilters") });
const see = (...expected: string[]) => waitFor(() => expect(titles()).toEqual(expected));

describe("the pool", () => {
  const type = () => t("web.property.type");
  const typeName = (type: "bug" | "story") => cardTypeName(type, currentLanguage());

  beforeEach(() => {
    const epic = addEpic(project.ctx, "登录");
    const version = project.version();
    const story = project.card("pool", { title: "登录页" });
    attachCards(project.ctx, epic, [story]);
    project.card("developing", { title: "登录报错", type: "bug", version });
    project.card("done", { title: "做完的", version });
  });

  it("groups by epic or by state, in the address but not in the history", async () => {
    const app = await openWeb(webUrl("/project"));
    app.goTo(webUrl("/pool"));
    await see("登录页", "登录报错");
    expect(groups()).toEqual(["E1 登录1", `${t("web.dialog.epic.none")}1`]);
    await groupBy(app, t("web.lists.byState"));
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool?by=state")));
    expect(groups()).toEqual([`${cardStateName("developing")}1`, `${cardStateName("pool")}1`]);
    app.goTo(-1);
    await waitFor(() => expect(app.url()).toBe(webUrl("/project")));
  });

  it("filters by what is checked, and clears them all at once", async () => {
    const app = await openWeb(webUrl("/pool"));
    expect(screen.queryByRole("button", { name: t("web.lists.clearFilters") })).toBeNull();
    await filter(app, type(), typeName("bug"));
    await see("登录报错");
    expect(app.url()).toBe(webUrl("/pool?type=bug"));
    await filter(app, type(), typeName("story"));
    await see("登录页", "登录报错");
    await filter(app, type(), typeName("bug"));
    await see("登录页");
    await app.user.click(clear()[0] as HTMLElement);
    await see("登录页", "登录报错");
    expect(app.url()).toBe(webUrl("/pool"));
  });

  it("can clear the filters where the rows would be when nothing matches", async () => {
    const app = await openWeb(webUrl("/pool"));
    await filter(app, type(), typeName("bug"));
    await filter(app, t("web.property.state"), cardStateName("pool"));
    await screen.findByText(t("web.lists.noMatchedCards"));
    await app.user.click(clear().at(-1) as HTMLElement);
    await see("登录页", "登录报错");
  });

  it("lists the ended ones when asked, and drops their filters when they are hidden again", async () => {
    const app = await openWeb(webUrl("/pool"));
    await app.user.click(ended());
    await see("登录页", "登录报错", "做完的");
    await filter(app, t("web.property.state"), cardStateName("done"));
    await see("做完的");
    expect(app.url()).toBe(webUrl("/pool?state=done&ended=1"));
    await app.user.click(ended());
    await see("登录页", "登录报错");
    expect(app.url()).toBe(webUrl("/pool"));
  });

  it("does not lose the first of two quick changes", async () => {
    const app = await openWeb(webUrl("/pool"));
    await Promise.all([app.user.click(ended()), groupBy(app, t("web.lists.byState"))]);
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool?by=state&ended=1")));
    await see("登录报错", "登录页", "做完的");
  });

  it("collapses a group, and is still that way when coming back from the sidebar", async () => {
    const app = await openWeb(webUrl("/pool"));
    await app.user.click(button(/^E1 登录/));
    await see("登录报错");
    expect(app.url()).toBe(webUrl("/pool?closed=E1"));
    app.goTo(webUrl("/cards/C2"));
    await waitFor(() => expect(app.url()).toBe(webUrl("/cards/C2")));
    const entry = screen.getByRole("link", { name: new RegExp(`^${t("web.page.pool")}`) });
    await app.user.click(entry);
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool?closed=E1")));
    await see("登录报错");
    await app.user.click(button(/^E1 登录/));
    await see("登录页", "登录报错");
    expect(app.url()).toBe(webUrl("/pool"));
  });

  /** 列表自己滚动的那一层 */
  const scroller = () => document.querySelector("#page-list > div > div") as HTMLElement;
  /** 点「登录报错」, 在预览里点「打开」 */
  const openBug = async (app: WebApp) => {
    await app.user.click(page().getByRole("link", { name: "登录报错" }));
    await app.user.click(await page().findByRole("link", { name: t("web.preview.open") }));
    await waitFor(() => expect(app.url()).toBe(webUrl("/cards/C2")));
  };

  it("scrolls back to where it was when coming back", async () => {
    const app = await openWeb(webUrl("/pool"));
    scroller().scrollTop = 640;
    await openBug(app);
    app.goTo(webUrl("/pool"));
    await see("登录页", "登录报错");
    expect(scroller().scrollTop).toBe(640);
  });

  it("does not scroll when the filters or the preview change", async () => {
    const app = await openWeb(webUrl("/pool"));
    scroller().scrollTop = 640;
    await groupBy(app, t("web.lists.byState"));
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool?by=state")));
    await app.user.click(page().getByRole("link", { name: "登录报错" }));
    await app.user.click(await screen.findByRole("button", { name: t("web.preview.close") }));
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool?by=state")));
    expect(scroller().scrollTop).toBe(640);
  });

  it("scrolls back after a reload, and after a broken file is fixed", async () => {
    const { json } = cardPaths(project.root, "C1");
    const good = readFileSync(json, "utf8");
    const app = await openWeb(webUrl("/pool"));
    scroller().scrollTop = 320;
    window.dispatchEvent(new Event("pagehide"));
    expect(sessionStorage.getItem(`cairn:scroll:${webUrl("/pool")}`)).toBe("320");
    scroller().scrollTop = 640;
    writeFileSync(json, "{");
    app.show();
    await screen.findByRole("heading", { name: t("common.invalidFile", { file: "card.json" }) });
    writeFileSync(json, good);
    app.show();
    await see("登录页", "登录报错");
    expect(scroller().scrollTop).toBe(640);
  });
});

describe("the tasks", () => {
  let card: string;

  beforeEach(() => {
    card = project.card("developing", { version: project.version(), title: "登录页" });
    const first = project.task(card, "doing", "搭页面");
    const second = project.task(card, "todo", "接接口");
    blockTask(project.ctx, second, first);
    project.task(card, "todo", "写文案");
    project.task(card, "done", "画图");
  });

  it("tells the ones that can start from the blocked ones, and filters them", async () => {
    const app = await openWeb(webUrl("/tasks"));
    expect(groups()).toEqual([
      `${taskStateName("doing")}1`,
      `${t("web.lists.todo")}1`,
      `${t("web.lists.blocked")}1`,
    ]);
    await filter(app, t("web.property.state"), t("web.lists.blocked"));
    await see("接接口");
    expect(app.url()).toBe(webUrl("/tasks?state=blocked"));
  });

  it("groups by card, where only the arrow collapses and the title goes to the card", async () => {
    const app = await openWeb(webUrl("/tasks"));
    await groupBy(app, t("web.lists.byCard"));
    await waitFor(() => expect(app.url()).toBe(webUrl("/tasks?by=card")));
    await waitFor(() => expect(titles()).toEqual(expect.arrayContaining(["搭页面", "写文案"])));
    await app.user.click(page().getByRole("button", { name: t("web.list.collapse") }));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/tasks?by=card&closed=${card}`)));
    expect(titles()).not.toContain("搭页面");
    await app.user.click(page().getByRole("link", { name: `${card} 登录页` }));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/cards/${card}`)));
  });
});
