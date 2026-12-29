import "./utils/dom.ts";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { versionStateName } from "../src/web/app/components/state-badge.tsx";
import { closeWeb, disconnected, openWeb, seeToasts } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 侧栏的搜索: 打字出结果, 回车或点一下打开, 读不出来、连不上时怎么说

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const box = () => screen.getByRole<HTMLInputElement>("combobox", { name: t("web.sidebar.search") });
/** 每一组的标题和里面的几条 */
const results = () =>
  screen
    .getAllByRole("group")
    .filter((group) => group.dataset.slot === "combobox-group")
    .map((group) => [
      group.firstChild?.textContent,
      [...group.querySelectorAll("[role=option]")].map((option) => option.textContent),
    ]);

describe("searching in the sidebar", () => {
  it("finds cards, tasks and versions by ID and title, ended ones too", async () => {
    const version = project.version("y", "把登录做好用");
    const card = project.card("done", { version, title: "登录页改版" });
    const task = project.task(card, "done", "搭登录页");
    project.card("pool", { title: "支付" });
    const app = await openWeb(webUrl("/pool"));
    await app.user.type(box(), "登录");
    await screen.findAllByRole("option");
    expect(results()).toEqual([
      [t("web.search.cards"), [expect.stringContaining(`${card}登录页改版`)]],
      [t("web.search.tasks"), [expect.stringContaining(`${task}搭登录页`)]],
      [t("web.search.versions"), [`${version}把登录做好用${versionStateName("open")}`]],
    ]);
  });

  it("puts the exact ID first, and Enter opens it", async () => {
    const card = project.card("discussing", { version: project.version(), title: "照着 T1 改" });
    const task = project.task(card, "todo", "搭登录页");
    const app = await openWeb(webUrl("/pool"));
    await app.user.type(box(), task.toLowerCase());
    await screen.findAllByRole("option");
    // 平时卡片排在 Task 前面
    expect(results().map(([name]) => name)).toEqual([t("web.search.tasks"), t("web.search.cards")]);
    await app.user.keyboard("{Enter}");
    await waitFor(() => expect(app.url()).toBe(webUrl(`/tasks/${task}`)));
    expect(box().value).toBe("");
    expect(document.activeElement).not.toBe(box());
  });

  it("opens the first one with Enter when coming back to the words left in it", async () => {
    project.card("discussing", { version: project.version(), title: "登录页" });
    const app = await openWeb(webUrl("/pool"));
    await app.user.type(box(), "登录页");
    await screen.findByRole("option");
    await app.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    expect(box().value).toBe("登录页");
    await app.user.click(box());
    await screen.findByRole("option");
    await app.user.keyboard("{Enter}");
    await waitFor(() => expect(app.url()).toBe(webUrl("/cards/C1")));
  });

  it.each([
    { kind: "card", word: "登录页", path: () => "/cards/C1" },
    { kind: "version", word: "好用", path: () => "/versions/V1" },
  ])("opens the clicked $kind", async ({ word, path }) => {
    project.card("discussing", { version: project.version("y", "好用"), title: "登录页" });
    const app = await openWeb(webUrl("/pool"));
    await app.user.type(box(), word);
    await app.user.click(await screen.findByRole("option", { name: new RegExp(word) }));
    await waitFor(() => expect(app.url()).toBe(webUrl(path())));
  });

  it("shows the number of a released version, and says when there is no goal", async () => {
    const id = project.version("y", "");
    project.db
      .prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-25' WHERE id = ?")
      .run(id);
    const app = await openWeb(webUrl("/pool"));
    await app.user.type(box(), "0.1.0");
    const option = await screen.findByRole("option");
    expect(option.textContent).toBe(
      `0.1.0${id}${t("web.text.noGoal")}${versionStateName("released")}`,
    );
  });

  it("says when nothing is found, and shows nothing for spaces", async () => {
    project.card("pool", { title: "登录页" });
    const app = await openWeb(webUrl("/pool"));
    await app.user.type(box(), "没有的");
    await screen.findByText(t("web.search.noResult"));
    await app.user.clear(box());
    await app.user.type(box(), "  ");
    await waitFor(() => expect(screen.queryByText(t("web.search.noResult"))).toBeNull());
  });

  it("counts the ones it does not list", async () => {
    for (let no = 1; no <= 22; no++) project.card("pool", { title: `登录 ${no}` });
    const app = await openWeb(webUrl("/pool"));
    await app.user.type(box(), "登录");
    await screen.findByText(t("web.search.rest", { count: 2 }));
    expect(screen.getAllByRole("option")).toHaveLength(20);
  });

  it("reads again each time it is entered", async () => {
    const app = await openWeb(webUrl("/pool"));
    await app.user.type(box(), "登录");
    await screen.findByText(t("web.search.noResult"));
    await app.user.keyboard("{Escape}{Escape}");
    expect(document.activeElement).not.toBe(box());
    project.card("pool", { title: "登录页" });
    await app.user.clear(box());
    await app.user.type(box(), "登录");
    await screen.findByRole("option", { name: /登录页/ });
  });

  it("says which file is broken without leaving the page, and works once it is fixed", async () => {
    const id = project.card("pool", { title: "登录页" });
    const app = await openWeb(webUrl("/settings"));
    const file = cardPaths(project.root, id).json;
    const good = readFileSync(file, "utf8");
    writeFileSync(file, "{}");
    await app.user.type(box(), "登");
    await screen.findByText(t("common.invalidFile", { file: "card.json" }));
    screen.getByText(file);
    // 哪个字段有问题
    expect(document.querySelector("[data-slot=combobox-content]")?.textContent).toContain("title");
    expect(app.url()).toBe(webUrl("/settings"));
    writeFileSync(file, good);
    await app.user.keyboard("录");
    await screen.findByRole("option", { name: /登录页/ });
  });

  it("says where the project was when its folder was moved away", async () => {
    const app = await openWeb(webUrl("/settings"));
    renameSync(project.root, `${project.root}-moved`);
    await app.user.type(box(), "登");
    await screen.findByText(t("web.error.projectNotFound"));
    // 下面是原来的路径
    expect(document.querySelector("[data-slot=combobox-content]")?.textContent).toContain(
      `${t("web.error.projectNotFound")}${project.root}`,
    );
    expect(app.url()).toBe(webUrl("/settings"));
  });

  it("shows no results when it cannot connect, and works once it can again", async () => {
    project.card("pool", { title: "登录页" });
    const app = await openWeb(webUrl("/pool"));
    app.disconnect();
    await app.user.type(box(), "登");
    await seeToasts(disconnected());
    expect(screen.queryByRole("option")).toBeNull();
    app.connect();
    await app.user.keyboard("录");
    await screen.findByRole("option", { name: /登录页/ });
  });
});
