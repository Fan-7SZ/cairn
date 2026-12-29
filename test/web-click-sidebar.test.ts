import "./utils/dom.ts";
import { readFileSync } from "node:fs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeWeb, loadSidebarCollapsed, saveSidebarCollapsed } from "../src/services/web.ts";
import { globalDataPaths, taskPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { closeWeb, openWeb, toasts } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 收起、展开侧栏: 存没存下, 哪些页面有展开的按钮, 窗口窄时浮在页面上面

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
  document.getElementById("wide")?.remove();
  window.innerWidth = 1024;
});

const saved = () => JSON.parse(readFileSync(globalDataPaths(project.home).web, "utf8"));
const collapsed = () => document.querySelector("aside [inert]") !== null;
const expandButtons = () => screen.queryAllByRole("button", { name: t("web.sidebar.expand") });
const button = (name: string) => screen.getByRole("button", { name });

/** 在宽窗口里打开; 测试里没有样式, 补上按宽窄藏起来的那一条 */
async function openWide(path = "") {
  const app = await openWeb(path.startsWith("//") ? path.slice(1) : webUrl(path));
  const style = document.createElement("style");
  style.id = "wide";
  style.textContent = ".md\\:hidden { display: none }";
  document.head.append(style);
  return app;
}

describe("collapsing the sidebar", () => {
  it("collapses and expands with the buttons, and saves it next to the other settings", async () => {
    changeWeb(project.home, { appearance: "dark" });
    const before = saved();
    const { user } = await openWide();
    expect([collapsed(), expandButtons().length]).toEqual([false, 0]);

    await user.click(button(t("web.sidebar.collapse")));
    expect([collapsed(), expandButtons().length]).toEqual([true, 1]);
    await waitFor(() => expect(saved()).toEqual({ ...before, sidebarCollapsed: true }));

    await user.click(button(t("web.sidebar.expand")));
    expect([collapsed(), expandButtons().length]).toEqual([false, 0]);
    await waitFor(() => expect(saved()).toEqual(before));
  });

  it.each(["Meta", "Control"])("collapses and expands with %s+B", async (key) => {
    const { user } = await openWide();
    await user.keyboard(`{${key}>}b{/${key}}`);
    expect(collapsed()).toBe(true);
    await waitFor(() => expect(loadSidebarCollapsed(project.home)).toBe(true));
    await user.keyboard(`{${key}>}b{/${key}}`);
    expect(collapsed()).toBe(false);
    await waitFor(() => expect(loadSidebarCollapsed(project.home)).toBe(false));
  });

  it("starts the way it was left, and stays when another tab changes it", async () => {
    saveSidebarCollapsed(project.home, true);
    project.card("inbox", { title: "旧标题" });
    const app = await openWide("/inbox/C1");
    expect(collapsed()).toBe(true);
    saveSidebarCollapsed(project.home, false);
    project.card("inbox", { title: "另一张" });
    app.show();
    // 页面已经取过最新的
    await screen.findByRole("link", { name: /另一张/ });
    expect(collapsed()).toBe(true);
  });

  it("collapses without a word when cairn web is stopped", async () => {
    const app = await openWide();
    app.disconnect();
    await app.user.click(button(t("web.sidebar.collapse")));
    await new Promise((done) => setTimeout(done, 200));
    expect([collapsed(), expandButtons().length, toasts()]).toEqual([true, 1, []]);
    expect(loadSidebarCollapsed(project.home)).toBe(false);
  });
});

describe("the button that expands the sidebar", () => {
  beforeEach(() => {
    saveSidebarCollapsed(project.home, true);
    const version = project.version();
    project.task(project.card("developing", { version }), "todo");
  });

  /** 按钮后面跟着的文字, 页头的第一段 */
  const nextTo = () => expandButtons().map((each) => each.parentElement?.nextSibling?.textContent);

  it.each([
    ["the overview", "", t("web.page.overview")],
    ["an empty inbox", "/inbox", t("web.page.inbox")],
    ["the pool", "/pool", t("web.page.pool")],
    ["the tasks", "/tasks", t("web.page.tasks")],
    ["a card", "/cards/C1", "C1"],
    ["a task", "/tasks/T1", "C1T1"],
    ["a version", "/versions/V1", `${t("web.page.project")}V1`],
    ["the project", "/project", "test"],
    ["the settings", "/settings", t("web.page.settings")],
    [
      "a new check record",
      "/cards/C1/checks/new",
      `C1${t("web.page.check")}${t("web.list.round", { round: 1 })}`,
    ],
  ])("is left of the first text of %s", async (_, path, text) => {
    await openWide(path);
    expect(nextTo()).toEqual([text]);
  });

  it("is on the left of the inbox only, not above the card on the right", async () => {
    project.card("inbox", { title: "新卡" });
    await openWide("/inbox/C2");
    screen.getByRole("button", { name: "新卡" });
    expect(nextTo()).toEqual([t("web.page.inbox")]);
  });

  it("is left of the path of a document", async () => {
    const { handoff } = taskPaths(project.root, "C1", "T1");
    await openWide(`/tasks/T1/doc?path=${encodeURIComponent(handoff)}`);
    expect(nextTo()).toEqual([`T1${t("web.tree.handoff")}`]);
  });

  it("stands alone on an error page of the project", async () => {
    await openWide("/cards/C9");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      t("web.error.notFound", { id: "C9" }),
    );
    expect(nextTo()).toEqual([undefined]);
  });

  it.each([
    ["the page that opens a project", "//"],
    ["the user guide", "//guide"],
    ["an error page outside a project", "//00000000"],
  ])("is not on %s", async (_, path) => {
    await openWide(path);
    expect(expandButtons()).toEqual([]);
  });
});

describe("the sidebar in a narrow window", () => {
  beforeEach(() => {
    window.innerWidth = 700;
  });

  it("opens above the page, closes on the next page, and saves nothing", async () => {
    const before = saved();
    const app = await openWeb(webUrl());
    expect(screen.queryByRole("dialog")).toBeNull();
    await app.user.click(button(t("web.sidebar.expand")));
    const sidebar = await screen.findByRole("dialog", { name: t("web.sidebar.name") });
    await app.user.click(within(sidebar).getByRole("link", { name: t("web.page.pool") }));
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool")));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(saved()).toEqual(before);
  });

  it("closes with its own button", async () => {
    const { user } = await openWeb(webUrl());
    await user.click(button(t("web.sidebar.expand")));
    const sidebar = await screen.findByRole("dialog", { name: t("web.sidebar.name") });
    await user.click(within(sidebar).getByRole("button", { name: t("web.sidebar.collapse") }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(loadSidebarCollapsed(project.home)).toBe(false);
  });
});
