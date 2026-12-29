import "./utils/dom.ts";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeSettings } from "../src/services/config.ts";
import { mergeVersion } from "../src/services/versions.ts";
import { taskPaths, versionPaths } from "../src/store/paths.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { checkUrl, docUrl } from "../src/web/app/files.ts";
import { FAKE_ID } from "./utils/fake-init.ts";
import { closeWeb, openWeb } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 页头的几级路径: 哪几页有, 读屏念得到什么, 哪一级是正打开的

const ROUND = "2026-12-22-round-1.md";

let project: WebProject;
let version: string;
let task: string;

beforeEach(() => {
  project = fakeWebProject();
  version = project.version();
  task = project.task(project.card("developing", { version }), "verifying");
});

afterEach(() => {
  closeWeb();
  project.cleanup();
  initI18n("en");
});

const taskUrl = () => webUrl(`/tasks/${task}`);
const versionUrl = () => webUrl(`/versions/${version}`);
const path = () => screen.getByRole("navigation", { name: t("web.pageHeader.path") });

/** 读出一级一级: 写什么, 点了去哪, 是不是正打开的 */
const levels = () =>
  within(within(path()).getByRole("list"))
    .getAllByRole("listitem")
    .map((item) => ({
      text: item.textContent,
      to: item.querySelector("a")?.getAttribute("href") ?? undefined,
      current: item.querySelector("[aria-current]")?.getAttribute("aria-current") ?? undefined,
    }));

const level = (text: string) => ({ text, to: undefined, current: undefined });
const parent = (text: string, to: string) => ({ ...level(text), to });
const current = (text: string) => ({ ...level(text), current: "page" });

/** 给 Task 写一轮核对记录, 返回它的地址 */
function taskRound(name = ROUND) {
  const { checks } = taskPaths(project.root, "C1", task);
  mkdirSync(checks, { recursive: true });
  writeFileSync(join(checks, name), "都对");
  return checkUrl(taskUrl(), { file: name });
}

describe("the path in the page header", () => {
  it("of a task starts at its card", async () => {
    await openWeb(taskUrl());
    expect(levels()).toEqual([parent("C1", webUrl("/cards/C1")), current(task)]);
  });

  it("of a version starts at the project", async () => {
    await openWeb(versionUrl());
    const first = parent(t("web.page.project"), webUrl("/project"));
    expect(levels()).toEqual([first, current(version)]);
  });

  it("of a document ends with its name, and shows the full path when it gets the focus", async () => {
    const name = `${"a long name ".repeat(9)}.md`;
    const file = join(project.root, name);
    writeFileSync(file, "正文");
    const { user } = await openWeb(docUrl(taskUrl(), file));
    expect(levels()).toEqual([parent(task, taskUrl()), current(name)]);
    const last = within(path()).getByRole("button", { name });
    expect(last.getAttribute("aria-current")).toBe("page");
    expect(screen.queryByText(file)).toBeNull();
    within(path()).getByRole("link", { name: task }).focus();
    await user.tab();
    expect(document.activeElement).toBe(last);
    await screen.findByText(file);
  });

  it("of a check record ends with the round, the date is not one of the levels", async () => {
    await openWeb(taskRound());
    const round = current(t("web.list.round", { round: 1 }));
    expect(levels()).toEqual([parent(task, taskUrl()), level(t("web.page.check")), round]);
    screen.getByText("2026-12-22");
  });

  it("of a check record merged in does not take where it is from as a level", async () => {
    const other = project.version();
    const { checks } = versionPaths(project.root, other);
    mkdirSync(checks, { recursive: true });
    writeFileSync(join(checks, ROUND), "都对");
    mergeVersion(project.ctx, other, version);
    await openWeb(checkUrl(versionUrl(), { file: ROUND, from: other }));
    const round = current(t("web.list.round", { round: 1 }));
    expect(levels()).toEqual([parent(version, versionUrl()), level(t("web.page.check")), round]);
    screen.getByText("2026-12-22");
    screen.getByText(t("web.list.from", { version: other }));
  });

  it("of a check record being edited ends with the round", async () => {
    await openWeb(`${taskRound()}/edit`);
    const round = current(t("web.list.round", { round: 1 }));
    expect(levels()).toEqual([parent(task, taskUrl()), level(t("web.page.check")), round]);
  });

  it("goes to the level that is clicked", async () => {
    const app = await openWeb(taskRound());
    await app.user.click(within(path()).getByRole("link", { name: task }));
    await waitFor(() => expect(app.url()).toBe(taskUrl()));
  });

  it("hides the arrows from screen readers", async () => {
    await openWeb(taskRound());
    const arrows = [...path().querySelectorAll("svg")];
    expect(arrows.map((arrow) => arrow.getAttribute("aria-hidden"))).toEqual(["true", "true"]);
  });

  it.each(["zh-CN", "en"] as const)(
    "has a name in the interface language, %s",
    async (language) => {
      changeSettings(project.home, FAKE_ID, { levels: {}, languages: { output: language } });
      initI18n(language);
      await openWeb(taskUrl());
      expect(levels()).toEqual([parent("C1", webUrl("/cards/C1")), current(task)]);
    },
  );

  it.each(["developing", "inbox"] as const)("is not there for a card in %s", async (state) => {
    const card = project.card(state, { version: state === "inbox" ? undefined : version });
    await openWeb(state === "inbox" ? webUrl(`/inbox/${card}`) : webUrl(`/cards/${card}`));
    screen.getAllByText(card);
    expect(screen.queryByRole("navigation", { name: t("web.pageHeader.path") })).toBeNull();
  });
});
