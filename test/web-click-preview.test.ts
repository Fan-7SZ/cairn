import "./utils/dom.ts";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardStateName } from "../src/domain/card.ts";
import { setCard } from "../src/services/cards.ts";
import { removeTask } from "../src/services/tasks.ts";
import { loadPreviewWidth, savePreviewWidth } from "../src/services/web.ts";
import { cardPaths } from "../src/store/paths.ts";
import { readCard } from "../src/store/schemas/card.ts";
import { t } from "../src/utils/i18n.ts";
import {
  closeWeb,
  inSection,
  openWeb,
  seeNoDialog,
  toasts,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 「卡片」和 Task 两页右边的预览: 怎么打开、换、关, 里面能改什么; 窗口变窄时藏起来、焦点在真浏览器里去哪, 在 e2e/preview.spec.ts

let project: WebProject;
let version: string;

beforeEach(() => {
  project = fakeWebProject();
  version = project.version();
  project.card("developing", { title: "登录页", version });
  project.card("pool", { title: "登录报错", type: "bug" });
  project.task("C1", "doing", "搭页面");
  project.task("C1", "todo", "接接口");
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

/** 右边的预览, 没有时抛错 */
const preview = () => {
  const found = document.getElementById("page-detail");
  if (!found) throw new Error("no preview is open");
  return within(found);
};
const seePreview = (id: string) =>
  waitFor(() => expect(preview().getByText(id, { exact: true })).toBeDefined());
const seeNoPreview = () => waitFor(() => expect(document.getElementById("page-detail")).toBeNull());
const list = () => within(document.getElementById("page-list") as HTMLElement);
/** 列表里一行的链接 */
const row = (title: string) => list().getByRole("link", { name: title });
const current = () =>
  list()
    .getAllByRole("link")
    .filter((link) => link.hasAttribute("aria-current"))
    .map((link) => [link.textContent, link.getAttribute("aria-current")]);
const seeUrl = (app: WebApp, path: string) => waitFor(() => expect(app.url()).toBe(webUrl(path)));
const close = () => preview().getByRole("button", { name: t("web.preview.close") });

describe.each([
  {
    name: "the pool",
    path: "/pool",
    page: "/cards",
    rows: [
      ["C2", "登录报错"],
      ["C1", "登录页"],
    ],
  },
  {
    name: "the tasks",
    path: "/tasks",
    page: "/tasks",
    rows: [
      ["T1", "搭页面"],
      ["T2", "接接口"],
    ],
  },
])("a click on a row of $name", ({ path, page, rows }) => {
  const [[first, firstTitle], [second, secondTitle]] = rows as [[string, string], [string, string]];

  it("opens it on the right, moves on to another one, and closes, all in one step of the history", async () => {
    const app = await openWeb(webUrl("/project"));
    app.goTo(webUrl(path));
    await waitFor(() => expect(row(firstTitle)).toBeDefined());
    expect([document.getElementById("page-detail"), current()]).toEqual([null, []]);
    await app.user.click(row(firstTitle));
    await seePreview(first);
    expect(app.url()).toBe(webUrl(`${path}?preview=${first}`));
    expect(current()).toEqual([[firstTitle, "true"]]);

    await app.user.click(row(secondTitle));
    await seePreview(second);
    expect(app.url()).toBe(webUrl(`${path}?preview=${second}`));
    expect(current()).toEqual([[secondTitle, "true"]]);

    await app.user.click(close());
    await seeNoPreview();
    expect([app.url(), current()]).toEqual([webUrl(path), []]);
    app.goTo(-1);
    await seeUrl(app, "/project");
  });

  it("opens its page from the preview, and has the preview again when going back", async () => {
    const app = await openWeb(webUrl(path));
    await app.user.click(row(firstTitle));
    await seePreview(first);
    await app.user.click(preview().getByRole("link", { name: t("web.preview.open") }));
    await seeUrl(app, `${page}/${first}`);
    app.goTo(-1);
    await seeUrl(app, `${path}?preview=${first}`);
    await seePreview(first);
  });

  it("closes with Esc, and gives the focus back to the row, where Enter opens it again", async () => {
    const app = await openWeb(webUrl(path));
    await app.user.click(row(firstTitle));
    await seePreview(first);
    close().focus();
    await app.user.keyboard("{Escape}");
    await seeNoPreview();
    expect(document.activeElement).toBe(row(firstTitle));
    await app.user.keyboard("{Enter}");
    await seePreview(first);
    await app.user.click(close());
    await seeNoPreview();
    expect(document.activeElement).toBe(row(firstTitle));
  });

  it.each(["metaKey", "ctrlKey", "shiftKey", "altKey"])(
    "leaves a click with %s to the browser",
    async (key) => {
      const app = await openWeb(webUrl(path));
      // 返回 true 是没有拦下来; jsdom 不会开新标签页
      expect(fireEvent.click(row(firstTitle), { [key]: true })).toBe(true);
      expect(row(firstTitle).getAttribute("href")).toBe(webUrl(`${page}/${first}`));
      await new Promise((done) => setTimeout(done, 100));
      expect(app.url()).toBe(webUrl(path));
      expect(document.getElementById("page-detail")).toBeNull();
    },
  );

  it("goes to its page where the two columns do not fit", async () => {
    const app = await openWeb(webUrl(path));
    // 测试里是英文, 列表最窄 544, 线 1, 预览最窄 400
    const main = document.querySelector("main") as HTMLElement;
    Object.defineProperty(main, "offsetWidth", { value: 944, configurable: true });
    await app.user.click(row(firstTitle));
    await seeUrl(app, `${page}/${first}`);
    closeWeb();

    const again = await openWeb(webUrl(path));
    const wider = document.querySelector("main") as HTMLElement;
    Object.defineProperty(wider, "offsetWidth", { value: 945, configurable: true });
    await again.user.click(row(firstTitle));
    await seeUrl(again, `${path}?preview=${first}`);
  });

  it("keeps the preview when the filters change, and comes back to it from the sidebar", async () => {
    const app = await openWeb(webUrl(path));
    await app.user.click(row(firstTitle));
    await seePreview(first);
    await app.user.click(screen.getByRole("checkbox", { name: t("web.lists.showEnded") }));
    await seeUrl(app, `${path}?ended=1&preview=${first}`);
    app.goTo(webUrl("/project"));
    await seeUrl(app, "/project");
    const entry = path === "/pool" ? t("web.page.pool") : t("web.page.tasks");
    await app.user.click(screen.getByRole("link", { name: new RegExp(`^${entry}`) }));
    await seeUrl(app, `${path}?ended=1&preview=${first}`);
    await seePreview(first);
  });
});

describe("Esc in a preview", () => {
  const titleBox = () => preview().getByRole("textbox", { name: t("web.text.title") });

  it("only leaves the box that is being typed in", async () => {
    const app = await openWeb(webUrl("/pool?preview=C2"));
    await app.user.click(preview().getByRole("button", { name: "登录报错" }));
    expect(document.activeElement).toBe(titleBox());
    await app.user.keyboard("写错了{Escape}");
    expect(preview().queryByRole("textbox")).toBeNull();
    expect(app.url()).toBe(webUrl("/pool?preview=C2"));
    await app.user.keyboard("{Escape}");
    await seeNoPreview();
  });

  it("does nothing from the search box of the sidebar", async () => {
    const app = await openWeb(webUrl("/pool?preview=C2"));
    await app.user.click(screen.getByRole("combobox", { name: t("web.sidebar.search") }));
    await app.user.keyboard("{Escape}");
    await new Promise((done) => setTimeout(done, 100));
    expect(app.url()).toBe(webUrl("/pool?preview=C2"));
  });

  it("only closes the dialog, and the menu, that is open", async () => {
    const app = await openWeb(webUrl("/pool?preview=C2"));
    const add = inSection(t("web.tree.materials")).getByRole("button", {
      name: t("web.dialog.add"),
    });
    await app.user.click(add);
    const dialog = await screen.findByRole("dialog");
    // 焦点不在输入框里, 也只关弹框
    within(dialog)
      .getByRole("button", { name: t("web.dialog.cancel") })
      .focus();
    await app.user.keyboard("{Escape}");
    await seeNoDialog();
    expect(app.url()).toBe(webUrl("/pool?preview=C2"));

    const [filter] = list()
      .getAllByRole("button", { name: new RegExp(`^${t("web.property.state")}`) })
      .filter((each) => !each.closest("table"));
    await app.user.click(filter as HTMLElement);
    await screen.findByRole("menuitemcheckbox", { name: cardStateName("pool") });
    await app.user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    expect(app.url()).toBe(webUrl("/pool?preview=C2"));
    await app.user.keyboard("{Escape}");
    await seeNoPreview();
  });

  it("does nothing while the preview does not fit", async () => {
    const app = await openWeb(webUrl("/pool?preview=C2"));
    const main = document.querySelector("main") as HTMLElement;
    Object.defineProperty(main, "offsetWidth", { value: 944, configurable: true });
    await app.user.keyboard("{Escape}");
    await new Promise((done) => setTimeout(done, 100));
    expect(app.url()).toBe(webUrl("/pool?preview=C2"));
  });
});

describe("what a preview shows", () => {
  it.each(["/pool?preview=C99", "/pool?preview=C3", "/pool?preview=x", "/tasks?preview=T99"])(
    "is nothing for %s, without an error",
    async (path) => {
      project.card("inbox", { title: "还没接收的" });
      await openWeb(webUrl(path));
      expect(document.getElementById("page-detail")).toBeNull();
      expect(screen.getByRole("table")).toBeDefined();
      expect(toasts()).toEqual([]);
    },
  );

  it("stays when a filter hides its row, which is then not marked", async () => {
    await openWeb(webUrl("/pool?type=story&preview=c2"));
    await seePreview("C2");
    expect(current()).toEqual([]);
  });

  it("is the card without its history, with its tasks and no button to add one", async () => {
    await openWeb(webUrl("/pool?preview=C1"));
    const headings = preview()
      .getAllByRole("heading")
      .map((each) => each.textContent);
    expect(headings).toEqual([
      "登录页",
      t("web.tree.materials"),
      t("web.section.acceptance"),
      t("web.page.tasks"),
    ]);
    const buttons = inSection(t("web.page.tasks")).queryAllByRole("button");
    expect(buttons).toEqual([]);
    expect(
      preview()
        .getByRole("link", { name: /搭页面/ })
        .getAttribute("href"),
    ).toBe(webUrl("/tasks/T1"));
  });

  it("has neither criteria nor tasks for a Spike", async () => {
    project.card("exploring", { type: "spike", title: "怎么存" });
    await openWeb(webUrl("/pool?preview=C3"));
    expect(
      preview()
        .getAllByRole("heading")
        .map((each) => each.textContent),
    ).toEqual(["怎么存", t("web.tree.materials")]);
  });

  it("is the task under its card, with its two documents", async () => {
    await openWeb(webUrl("/tasks?preview=T1"));
    expect(
      preview()
        .getAllByRole("heading")
        .map((each) => each.textContent),
    ).toEqual([
      "搭页面",
      t("web.section.taskDocs"),
      t("web.tree.materials"),
      t("web.section.verification"),
    ]);
    expect(preview().getAllByRole("link", { name: "C1" })[0]?.getAttribute("href")).toBe(
      webUrl("/cards/C1"),
    );
  });
});

describe("changes while a preview is open", () => {
  it("saves a new title, and shows it in the list too", async () => {
    const app = await openWeb(webUrl("/pool?preview=C2"));
    await app.user.click(preview().getByRole("button", { name: "登录报错" }));
    await app.user.keyboard(" 两次{Enter}");
    await waitFor(() => expect(row("登录报错 两次")).toBeDefined());
    await preview().findByRole("button", { name: "登录报错 两次" });
    expect(readCard(cardPaths(project.root, "C2").json).title).toBe("登录报错 两次");
    expect(app.url()).toBe(webUrl("/pool?preview=C2"));
  });

  it("drops what was not saved when moving on to another one", async () => {
    const app = await openWeb(webUrl("/pool?preview=C2"));
    await app.user.click(preview().getByRole("button", { name: "登录报错" }));
    await app.user.keyboard("改到一半");
    await app.user.click(row("登录页"));
    await seePreview("C1");
    expect([preview().queryByRole("textbox"), screen.queryByRole("dialog")]).toEqual([null, null]);
    await app.user.click(row("登录报错"));
    await seePreview("C2");
    expect(preview().getByRole("button", { name: "登录报错" })).toBeDefined();
  });

  it("follows changes made elsewhere without a word", async () => {
    const app = await openWeb(webUrl("/pool?preview=C2"));
    setCard(project.ctx, "C2", { title: "换了标题" });
    app.show();
    await waitFor(() => expect(row("换了标题")).toBeDefined());
    expect(preview().getByRole("button", { name: "换了标题" })).toBeDefined();
    expect(toasts()).toEqual([]);
  });

  it("closes without a word when the task is removed elsewhere", async () => {
    const app = await openWeb(webUrl("/tasks?preview=T2"));
    await seePreview("T2");
    removeTask(project.ctx, "T2");
    app.show();
    await seeNoPreview();
    expect(list().queryByRole("link", { name: "接接口" })).toBeNull();
    expect(toasts()).toEqual([]);
  });
});

describe("the width of the previews", () => {
  const line = () => screen.getByRole("separator", { name: t("web.columns.resize") });
  const listWidth = () => Number(line().getAttribute("aria-valuenow"));

  it("is shared by the two pages, and saved apart from that of the inbox", async () => {
    savePreviewWidth(project.home, 40);
    const app = await openWeb(webUrl("/pool?preview=C2"));
    expect(listWidth()).toBe(60);
    line().focus();
    await app.user.keyboard("{ArrowLeft}");
    await waitFor(() => expect(loadPreviewWidth(project.home)).toBe(45));
    app.goTo(webUrl("/tasks?preview=T1"));
    await seePreview("T1");
    expect(listWidth()).toBe(55);
  });

  it("is still there after closing and opening again", async () => {
    const app = await openWeb(webUrl("/pool?preview=C2"));
    line().focus();
    await app.user.keyboard("{ArrowRight}");
    expect(listWidth()).toBe(55);
    await app.user.click(close());
    await seeNoPreview();
    await app.user.click(row("登录页"));
    await seePreview("C1");
    expect(listWidth()).toBe(55);
  });
});
