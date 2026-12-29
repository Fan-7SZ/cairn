import "./utils/dom.ts";
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { changeCardMaterials } from "../src/services/cards.ts";
import { cardPaths, taskPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { docUrl } from "../src/web/app/files.ts";
import {
  closeWeb,
  disconnected,
  notDone,
  openWeb,
  seeToasts,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 读文档页和侧栏的树: 链接去哪, 本页目录标出看到哪一节, 用编辑器打开, 错误页上重新加载

let project: WebProject;
let card: string;
let realPath: string | undefined;

beforeEach(() => {
  project = fakeWebProject();
  card = project.card("pool");
  // PATH 里只有假的命令, 不会真的弹出编辑器
  realPath = process.env.PATH;
  mkdirSync(join(project.base, "bin"));
  process.env.PATH = join(project.base, "bin");
});

afterEach(() => {
  closeWeb();
  process.env.PATH = realPath;
  project.cleanup();
});

/** 在项目里写一份文件, 返回绝对路径 */
function file(name: string, text: string): string {
  const path = join(project.root, name);
  mkdirSync(join(path, ".."), { recursive: true });
  writeFileSync(path, text);
  return path;
}

const docOf = (path: string) => docUrl(webUrl(`/cards/${card}`), path);
const page = () => within(screen.getByRole("main"));
const outline = () => within(screen.getByRole("navigation", { name: t("web.doc.outline") }));

describe("links in a document", () => {
  it("go to local files here, to headings on this page and to other sites in a new tab", async () => {
    const other = file("docs/other.md", "# 另一份\n");
    const doc = file(
      "docs/login.md",
      `# 登录\n\n[另一份](other.md#第二节) [下面](#细节) [网站](https://example.com/a)\n\n看 \`${other}\`\n\n## 细节\n`,
    );
    const app = await openWeb(docOf(doc));
    const link = (name: string) => page().getByRole("link", { name });
    expect(link("网站").getAttribute("target")).toBe("_blank");
    expect(link("网站").getAttribute("href")).toBe("https://example.com/a");
    await app.user.click(link("下面"));
    await waitFor(() => expect(app.url()).toBe(`${docOf(doc)}#${encodeURIComponent("细节")}`));
    await app.user.click(link(other));
    await waitFor(() => expect(app.url()).toBe(docOf(other)));
    app.goTo(-1);
    await waitFor(() => expect(app.url()).toBe(`${docOf(doc)}#${encodeURIComponent("细节")}`));
    await page().findByRole("heading", { name: "细节" });
    await app.user.click(link("另一份"));
    await waitFor(() => expect(app.url()).toBe(`${docOf(other)}#${encodeURIComponent("第二节")}`));
  });

  it("shows what was written instead of an image that cannot be loaded", async () => {
    const doc = file("docs/login.md", "看图 ![登录页](login.png)\n");
    await openWeb(docOf(doc));
    const image = page().queryByRole("img", { name: "登录页" });
    if (image) fireEvent.error(image);
    await page().findByText(/!\[登录页\]\(login\.png\)/);
    expect(page().queryByRole("img", { name: "登录页" })).toBeNull();
  });
});

describe("the outline of a document", () => {
  // jsdom 不排版: 每个标题隔 1000px, 窗口高 768px, 滚到哪由测试给
  const HEIGHT = 3500;
  let scrolled = 0;

  function layOut(ids: string[]) {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const index = ids.indexOf(this.id);
      return new DOMRect(0, index < 0 ? 0 : (index + 1) * 1000 - scrolled, 0, 0);
    });
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(HEIGHT);
  }

  const scrollTo = (y: number) => {
    scrolled = y;
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    act(() => void window.dispatchEvent(new Event("scroll")));
  };
  const current = () =>
    outline()
      .getAllByRole("link", { current: "location" })
      .map((link) => link.textContent);

  afterEach(() => {
    scrolled = 0;
    Object.defineProperty(window, "scrollY", { value: 0, configurable: true });
  });

  it("marks the section being read, down to the last one at the end", async () => {
    layOut(["one", "two", "three"]);
    const doc = file("docs/long.md", "# 长\n\n## one\n\n## two\n\n### three\n\n#### four\n");
    const app = await openWeb(docOf(doc));
    expect(
      outline()
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["one", "two", "three"]);
    expect(current()).toEqual(["one"]);
    scrollTo(1500);
    expect(current()).toEqual(["one"]);
    scrollTo(1960);
    expect(current()).toEqual(["two"]);
    // 到底了, 最后一节还没到顶上
    scrollTo(HEIGHT - 768);
    expect(current()).toEqual(["three"]);
    // 到底时点前面一节, 标的是点的那一节
    scrollTo(1900);
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(1900 + 768);
    await app.user.click(outline().getByRole("link", { name: "two" }));
    await waitFor(() => expect(app.url()).toBe(`${docOf(doc)}#two`));
    // 网址先变, 标记等页面画完才换
    await waitFor(() => expect(current()).toEqual(["two"]));
  });

  it("is not there when the document has no such headings", async () => {
    await openWeb(docOf(file("docs/short.md", "# 短\n\n一句话\n")));
    expect(screen.queryByRole("navigation", { name: t("web.doc.outline") })).toBeNull();
  });
});

describe("opening a file in the editor", () => {
  const received = () => join(project.base, "open.args");
  const openIt = () => screen.getByRole("button", { name: t("web.file.openInEditor") });

  beforeEach(() => {
    vi.spyOn(process, "platform", "get").mockReturnValue("darwin");
    const command = join(project.base, "bin", "open");
    writeFileSync(command, `#!/bin/sh\nprintf '%s ' "$@" > '${received()}'\n`);
    chmodSync(command, 0o755);
  });

  it("opens the document shown", async () => {
    const doc = file("docs/login.md", "# 登录\n");
    const app = await openWeb(docOf(doc));
    await app.user.click(openIt());
    await waitFor(() => expect(existsSync(received())).toBe(true));
    await waitFor(() => expect(readFileSync(received(), "utf8")).toBe(`-t ${doc} `));
    expect(document.querySelector("[data-sonner-toast]")).toBeNull();
  });

  it("stays on the page and says so when it cannot connect", async () => {
    const app = await openWeb(docOf(file("docs/login.md", "# 登录\n")));
    app.disconnect();
    await app.user.click(openIt());
    await seeToasts(disconnected());
    expect(existsSync(received())).toBe(false);
  });

  it("stays on the page and says why when the file is gone", async () => {
    const doc = file("docs/login.md", "# 登录\n");
    const app = await openWeb(docOf(doc));
    rmSync(doc);
    await app.user.click(openIt());
    await seeToasts(notDone(t("web.tree.fileNotFound")));
    expect(app.url()).toBe(docOf(doc));
    expect(existsSync(received())).toBe(false);
  });
});

describe("the error page", () => {
  it("reads again when asked, once the file is fixed", async () => {
    const { json } = cardPaths(project.root, card);
    const good = readFileSync(json, "utf8");
    writeFileSync(json, "{");
    const app = await openWeb(webUrl(`/cards/${card}`));
    const broken = t("common.invalidFile", { file: "card.json" });
    screen.getByRole("heading", { name: broken });
    const reload = () => screen.getByRole("button", { name: t("web.error.reload") });
    app.disconnect();
    await app.user.click(reload());
    await seeToasts(disconnected());
    screen.getByRole("heading", { name: broken });
    app.connect();
    writeFileSync(json, good);
    await app.user.click(reload());
    await screen.findByRole("button", { name: "登录页改版" });
    expect(screen.queryByRole("heading", { name: broken })).toBeNull();
  });
});

describe("an address that is no page", () => {
  it("says so and keeps the sidebar", async () => {
    await openWeb(webUrl("/nowhere"));
    await screen.findByRole("heading", { name: t("web.error.pageNotFound") });
    expect(screen.queryByRole("link", { name: t("web.page.settings") })).not.toBeNull();
  });
});

describe("the tree in the sidebar", () => {
  /** 侧栏里的链接, 正文里也有同名的 */
  const item = (name: string) =>
    screen.queryAllByRole("link", { name }).find((link) => !link.closest("main"));
  const visit = async ({ user }: WebApp, name: string) => user.click(item(name) as HTMLElement);

  it("goes to a material and marks it, and folds the ones after the seventh", async () => {
    const paths = Array.from({ length: 9 }, (_, index) => file(`docs/${index + 1}.md`, "# 文档\n"));
    for (const source of paths) {
      changeCardMaterials(project.ctx, card, { kind: "add", source, description: "", tag: "" });
    }
    const app = await openWeb(webUrl(`/cards/${card}`));
    expect(item("7.md")).toBeDefined();
    expect(item("8.md")).toBeUndefined();
    await visit(app, "2.md");
    await waitFor(() => expect(app.url()).toBe(docOf(paths[1] as string)));
    expect(item("2.md")?.getAttribute("aria-current")).toBe("page");
    await app.user.click(
      screen.getByRole("button", { name: new RegExp(`^${t("web.tree.showAll")}`) }),
    );
    expect(item("9.md")).toBeDefined();
  });

  it("goes to the handoff of the open task", async () => {
    project.setCard(card, "developing", project.version());
    const task = project.task(card, "doing", "搭页面");
    const { handoff } = taskPaths(project.root, card, task);
    const app = await openWeb(webUrl(`/tasks/${task}`));
    await visit(app, t("web.tree.handoff"));
    await waitFor(() => expect(app.url()).toBe(docUrl(webUrl(`/tasks/${task}`), handoff)));
    expect(item(t("web.tree.handoff"))?.getAttribute("aria-current")).toBe("page");
  });
});
