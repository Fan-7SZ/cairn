import "./utils/dom.ts";
import { readFileSync } from "node:fs";
import { screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeWeb, loadInboxWidth, saveInboxWidth } from "../src/services/web.ts";
import { globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { closeWeb, openWeb, toasts } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 收件箱中间的线: 动了以后存没存下, 打开时用不用存着的; 停在哪要真的排版, 在 e2e/resize.spec.ts

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
  project.card("inbox", { title: "第一张" });
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const saved = () => JSON.parse(readFileSync(globalDataPaths(project.home).web, "utf8"));
const line = () => screen.getByRole("separator", { name: t("web.columns.resize") });
/** 左边占百分之几 */
const listWidth = () => Number(line().getAttribute("aria-valuenow"));
const open = () => openWeb(webUrl("/inbox/C1"));

describe("the line between the columns of the inbox", () => {
  it("starts in the middle, moves with the arrow keys, and saves next to the other settings", async () => {
    changeWeb(project.home, { appearance: "dark" });
    const before = saved();
    const { user } = await open();
    expect(listWidth()).toBe(50);
    line().focus();
    await user.keyboard("{ArrowRight}");
    expect(listWidth()).toBe(55);
    await waitFor(() => expect(saved()).toEqual({ ...before, inboxWidth: 45 }));

    await user.keyboard("{ArrowLeft}");
    expect(listWidth()).toBe(50);
    await waitFor(() => expect(saved()).toEqual(before));
  });

  it("starts where it was left, and stays when another tab moves it", async () => {
    saveInboxWidth(project.home, 40);
    const app = await open();
    expect(listWidth()).toBe(60);
    saveInboxWidth(project.home, 45);
    project.card("inbox", { title: "第二张" });
    app.show();
    // 页面已经取过最新的
    await screen.findByRole("link", { name: /第二张/ });
    expect(listWidth()).toBe(60);
    expect(loadInboxWidth(project.home)).toBe(45);
  });

  it("stays when another card is opened", async () => {
    project.card("inbox", { title: "第二张" });
    const { user } = await open();
    line().focus();
    await user.keyboard("{ArrowRight}");
    await user.click(screen.getByRole("link", { name: /第二张/ }));
    await screen.findByRole("button", { name: "第二张" });
    expect(listWidth()).toBe(55);
  });

  it("goes where it was moved to after the inbox was empty for a while", async () => {
    const app = await open();
    line().focus();
    await app.user.keyboard("{ArrowRight}");
    await app.user.click(screen.getByRole("button", { name: t("web.inbox.accept") }));
    await waitFor(() => expect(app.url()).toBe(webUrl("/inbox")));
    expect(screen.queryByRole("separator", { name: t("web.columns.resize") })).toBeNull();
    project.card("inbox", { title: "第二张" });
    app.show();
    await screen.findByRole("button", { name: "第二张" });
    expect(listWidth()).toBe(55);
  });

  it("goes back to half on a double click, and forgets the width", async () => {
    const before = saved();
    saveInboxWidth(project.home, 40);
    const { user } = await open();
    expect(listWidth()).toBe(60);
    await user.dblClick(line());
    expect(listWidth()).toBe(50);
    await waitFor(() => expect(saved()).toEqual(before));
  });

  it("moves without a word when cairn web is stopped", async () => {
    const app = await open();
    app.disconnect();
    line().focus();
    await app.user.keyboard("{ArrowRight}");
    await new Promise((done) => setTimeout(done, 200));
    expect([listWidth(), toasts()]).toEqual([55, []]);
    expect(loadInboxWidth(project.home)).toBe(50);
  });
});
