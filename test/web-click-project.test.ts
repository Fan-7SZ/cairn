import "./utils/dom.ts";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { PLATFORM_CHOICES, platformName } from "../src/domain/platform.ts";
import { projectPlatform } from "../src/services/config.ts";
import { listFocusVersions } from "../src/services/focus.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCairnDir } from "../src/store/create.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { readGuideTemplate } from "../src/store/templates.ts";
import { t } from "../src/utils/i18n.ts";
import {
  closeWeb,
  disconnected,
  notDone,
  openWeb,
  seeNoDialog,
  seeToasts,
  toasts,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 打开、切换、新建项目: 系统的选文件夹窗口换成假的, 选了什么由测试给; 还有项目菜单里聚焦的版本

const OTHER_ID = "89abcdef";

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const button = (name: string) => screen.getByRole("button", { name });
const inDialog = () => within(screen.getByRole("dialog"));
const choose = (name: string) => inDialog().getByRole("button", { name });
const field = (name: string) => inDialog().getByRole<HTMLInputElement>("textbox", { name });
const dialog = (name: string) => screen.findByRole("dialog", { name });

/** 新建一个文件夹 */
function folder(name: string): string {
  const path = join(project.base, name);
  mkdirSync(path, { recursive: true });
  return path;
}

/** 再建一个项目 */
function otherProject(title = "另一个"): string {
  const root = folder("other");
  createCairnDir(root, { id: OTHER_ID, title, description: "另一个项目" });
  return root;
}

/** 系统窗口里选了这个文件夹 */
const answerFolder = (app: WebApp, path: string) =>
  app.answer("/choose-folder", () => ({ kind: "chosen", path }));
const noWindow = (app: WebApp) => app.answer("/choose-folder", () => ({ kind: "unavailable" }));

/** 打开侧栏顶上的项目菜单 */
async function openMenu(app: WebApp) {
  await app.user.click(screen.getByRole("button", { name: /^test/ }));
  await screen.findByRole("menu");
}

const menuItem = (name: string) => screen.findByRole("menuitem", { name });

describe("the page for opening a project", () => {
  const recent = () => screen.getAllByRole("listitem").map((item) => item.textContent);

  it("lists the recent ones and opens the clicked one", async () => {
    rememberProject(project.home, otherProject());
    const app = await openWeb("/");
    expect(recent()).toEqual([expect.stringContaining("另一个"), expect.stringContaining("test")]);
    await app.user.click(screen.getByRole("button", { name: /^test/ }));
    await waitFor(() => expect(app.url()).toBe(webUrl()));
  });

  it("marks the ones that are gone, which can only be removed from the list", async () => {
    const other = otherProject();
    rememberProject(project.home, other);
    renameSync(other, `${other}-moved`);
    const app = await openWeb("/");
    const gone = screen.getByRole("button", { name: /^另一个/ });
    expect(gone).toHaveProperty("disabled", true);
    expect(recent()[0]).toContain(t("web.openProject.folderNotFound"));
    await app.user.click(
      screen.getAllByRole("button", { name: t("web.openProject.remove") })[0] as HTMLElement,
    );
    await waitFor(() => expect(recent()).toEqual([expect.stringContaining("test")]));
    expect(existsSync(`${other}-moved`)).toBe(true);
  });

  it("has one button only, which opens a folder", async () => {
    await openWeb("/");
    expect(button(t("web.openProject.openFolder"))).not.toBeNull();
    expect(screen.queryByRole("button", { name: t("web.sidebar.newProject") })).toBeNull();
  });

  it("opens the project chosen in the system window", async () => {
    const other = otherProject();
    const app = await openWeb("/");
    answerFolder(app, other);
    await app.user.click(button(t("web.openProject.openFolder")));
    await waitFor(() => expect(app.url()).toBe(`/${OTHER_ID}`));
    await screen.findByRole("button", { name: /^另一个/ });
  });

  it("says so when the chosen folder is gone", async () => {
    const app = await openWeb("/");
    answerFolder(app, join(project.base, "nowhere"));
    await app.user.click(button(t("web.openProject.openFolder")));
    await seeToasts(notDone(t("web.openProject.folderNotFound")));
    expect(app.url()).toBe("/");
  });

  it("cannot ask for two windows at a time, and does nothing when canceled", async () => {
    const app = await openWeb("/");
    let cancel: (value: unknown) => void = () => {};
    app.answer("/choose-folder", () => new Promise((resolve) => (cancel = resolve)));
    await app.user.click(button(t("web.openProject.openFolder")));
    expect(button(t("web.openProject.openFolder"))).toHaveProperty("disabled", true);
    await waitFor(() => {
      cancel({ kind: "canceled" });
      expect(button(t("web.openProject.openFolder"))).toHaveProperty("disabled", false);
    });
    expect(app.url()).toBe("/");
    expect(toasts()).toEqual([]);
  });

  it("asks for the path when the window cannot be opened", async () => {
    const other = otherProject();
    const app = await openWeb("/");
    noWindow(app);
    await app.user.click(button(t("web.openProject.openFolder")));
    await dialog(t("web.page.openProject"));
    const path = () => field(t("web.dialog.folderPath.label"));
    expect(choose(t("web.dialog.folderPath.open"))).toHaveProperty("disabled", true);
    await app.user.type(path(), `${other}-typo`);
    await app.user.click(choose(t("web.dialog.folderPath.open")));
    await inDialog().findByText(t("web.openProject.folderNotFound"));
    expect(path().value).toBe(`${other}-typo`);
    await app.user.clear(path());
    await app.user.type(path(), `  ${other}  `);
    await app.user.click(choose(t("web.dialog.folderPath.open")));
    await waitFor(() => expect(app.url()).toBe(`/${OTHER_ID}`));
  });

  it("goes on to create a project when the folder is not one", async () => {
    const app = await openWeb("/");
    answerFolder(app, folder("shop"));
    await app.user.click(button(t("web.openProject.openFolder")));
    await dialog(t("web.dialog.newProject.title"));
    expect(field(t("web.dialog.newProject.name")).value).toBe("shop");
  });
});

describe("creating a project", () => {
  const description = () => field(t("web.dialog.newProject.description"));
  const create = () => choose(t("web.dialog.newProject.submit"));
  const readProject = (root: string) => JSON.parse(readFileSync(cairnPaths(root).project, "utf8"));
  /** 平台一项里的几个选项 */
  const platforms = () =>
    within(inDialog().getByRole("radiogroup", { name: t("web.dialog.newProject.platform") }))
      .getAllByRole("radio")
      .map((radio) => ({
        name: radio.closest("label")?.textContent,
        chosen: radio.getAttribute("aria-checked") === "true",
      }));
  const chosenPlatform = () => platforms().find(({ chosen }) => chosen)?.name;
  /** 从侧栏的项目菜单里新建 */
  const clickNew = async (app: WebApp) => {
    await openMenu(app);
    await app.user.click(await menuItem(t("web.sidebar.newProject")));
  };
  const openNew = async (path: string) => {
    const app = await openWeb(webUrl("/pool"));
    answerFolder(app, path);
    await clickNew(app);
    return app;
  };

  it("creates it as filled in, lists what was written, then goes to its inbox", async () => {
    const shop = folder("shop");
    writeFileSync(join(shop, "AGENTS.md"), "# 原来的\n");
    const app = await openNew(shop);
    await dialog(t("web.dialog.newProject.title"));
    await waitFor(() => expect(document.activeElement).toBe(description()));
    expect(create()).toHaveProperty("disabled", true);
    const writes = (skills: string, guide: string) =>
      inDialog().queryByText(t("web.dialog.newProject.writes", { skills, guide }));
    expect(writes(".claude/skills/", "CLAUDE.md")).not.toBeNull();
    expect(platforms().map(({ name }) => name)).toEqual(PLATFORM_CHOICES.map(platformName));
    expect(chosenPlatform()).toBe(platformName("claude"));
    await app.user.click(inDialog().getByRole("radio", { name: platformName("agents") }));
    expect(writes(".agents/skills/", "AGENTS.md")).not.toBeNull();
    await app.user.click(inDialog().getByRole("radio", { name: "简体中文" }));
    await app.user.type(field(t("web.dialog.newProject.name")), "网店", {
      initialSelectionStart: 0,
      initialSelectionEnd: 4,
    });
    await app.user.type(description(), "卖东西的");
    await app.user.click(create());
    const created = await dialog(t("web.dialog.newProject.created", { title: "网店" }));
    // 不是正在收起的那个
    expect(created.hasAttribute("data-open")).toBe(true);
    const { id, ...written } = readProject(shop);
    expect(written).toMatchObject({ title: "网店", description: "卖东西的" });
    const listed = inDialog()
      .getAllByRole("listitem")
      .map((item) => item.textContent);
    expect(listed).toContain(`AGENTS.md${t("web.dialog.newProject.placed.append")}`);
    expect(existsSync(join(shop, ".agents", "skills"))).toBe(true);
    const enter = choose(t("web.dialog.newProject.enter"));
    await waitFor(() => expect(document.activeElement).toBe(enter));
    await app.user.click(enter);
    await waitFor(() => expect(app.url()).toBe(`/${id}/inbox`));
    await seeNoDialog();
  });

  it.each([
    ["codex", ".agents/skills/"],
    ["dsh", ".dsh/skills/"],
    ["antigravity", ".agents/skills/"],
  ] as const)(
    "creates it for %s, with the files it said it would write",
    async (platform, skills) => {
      const shop = folder("shop");
      const app = await openNew(shop);
      await dialog(t("web.dialog.newProject.title"));
      await app.user.click(inDialog().getByRole("radio", { name: platformName(platform) }));
      expect(chosenPlatform()).toBe(platformName(platform));
      inDialog().getByText(t("web.dialog.newProject.writes", { skills, guide: "AGENTS.md" }));
      await app.user.type(description(), "卖东西的{Enter}");
      await dialog(t("web.dialog.newProject.created", { title: "shop" }));
      expect(projectPlatform({ root: shop, home: project.home })).toBe(platform);
      expect(readFileSync(join(shop, "AGENTS.md"), "utf8")).toBe(readGuideTemplate(platform, "en"));
      expect(existsSync(join(shop, skills, "cairn-guide", "SKILL.md"))).toBe(true);
      expect(existsSync(join(shop, ".claude"))).toBe(false);
    },
  );

  it("writes no skill files when none is chosen", async () => {
    const shop = folder("shop");
    const app = await openNew(shop);
    await dialog(t("web.dialog.newProject.title"));
    await app.user.click(inDialog().getByRole("radio", { name: platformName("none") }));
    // 「将写入 …」这一行没有了
    const [before] = t("web.dialog.newProject.writes", { skills: "|", guide: "" }).split("|");
    expect(inDialog().queryByText((text) => text.startsWith(before as string))).toBeNull();
    await app.user.type(description(), "卖东西的{Enter}");
    await dialog(t("web.dialog.newProject.created", { title: "shop" }));
    expect(existsSync(join(shop, ".claude"))).toBe(false);
    expect(existsSync(join(shop, ".agents"))).toBe(false);
  });

  it("keeps what was filled in and says why when it could not be created", async () => {
    const shop = folder("shop");
    const app = await openNew(shop);
    await dialog(t("web.dialog.newProject.title"));
    await app.user.type(description(), "卖东西的");
    // 要建的文件夹被一个同名文件占住
    writeFileSync(join(shop, ".claude"), "");
    await app.user.click(create());
    const alert = await inDialog().findByRole("alert");
    const [before] = t("web.dialog.newProject.failed", { reason: "|" }).split("|");
    expect(alert.textContent).toContain(before);
    expect(description().value).toBe("卖东西的");
  });

  it("goes to the project and says so when it already is one", async () => {
    const app = await openNew(otherProject());
    await waitFor(() => expect(app.url()).toBe(`/${OTHER_ID}`));
    await seeToasts({ title: t("web.toast.alreadyProject", { title: "另一个" }) });
  });

  it("goes to the project when it became one while filling in", async () => {
    const other = folder("other");
    const app = await openNew(other);
    await dialog(t("web.dialog.newProject.title"));
    await app.user.type(description(), "卖东西的");
    otherProject();
    await app.user.click(create());
    await waitFor(() => expect(app.url()).toBe(`/${OTHER_ID}`));
    await seeToasts({ title: t("web.toast.alreadyProject", { title: "另一个" }) });
    await seeNoDialog();
    expect(readProject(other).description).toBe("另一个项目");
  });

  it("asks for the path when the window cannot be opened, then goes on", async () => {
    const shop = folder("shop");
    const app = await openWeb(webUrl("/pool"));
    noWindow(app);
    await clickNew(app);
    await dialog(t("web.dialog.newProject.title"));
    await app.user.type(field(t("web.dialog.folderPath.label")), shop);
    await app.user.click(choose(t("web.dialog.newProject.next")));
    await waitFor(() => expect(field(t("web.dialog.newProject.name")).value).toBe("shop"));
  });

  it("says so when the chosen folder is gone", async () => {
    await openNew(join(project.base, "nowhere"));
    await seeToasts(notDone(t("web.openProject.folderNotFound")));
  });

  it("asks to use the main worktree when a linked one is chosen", async () => {
    const repo = folder("repo");
    const git = (...args: string[]) =>
      execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", ...args], {
        cwd: repo,
        stdio: "pipe",
      });
    git("init", "-q");
    git("commit", "-q", "--allow-empty", "-m", "init");
    const worktree = join(project.base, "repo-fix");
    git("worktree", "add", "-q", worktree);
    const app = await openNew(worktree);
    const title = t("web.dialog.mainWorktree.title");
    expect((await dialog(title)).textContent).toContain(
      t("web.dialog.mainWorktree.text", { path: worktree, main: repo }),
    );
    await app.user.click(choose(t("web.dialog.mainWorktree.submit")));
    await dialog(t("web.dialog.newProject.title"));
    expect(field(t("web.dialog.newProject.name")).value).toBe("repo");
    await app.user.type(description(), "仓库{Enter}");
    await dialog(t("web.dialog.newProject.created", { title: "repo" }));
    expect(existsSync(cairnPaths(repo).project)).toBe(true);
    expect(existsSync(cairnPaths(worktree).project)).toBe(false);
  });
});

describe("switching projects in the sidebar", () => {
  it("lists the others that are still there and opens the clicked one", async () => {
    rememberProject(project.home, otherProject());
    const app = await openWeb(webUrl("/pool"));
    await openMenu(app);
    expect(screen.queryByRole("menuitem", { name: "test" })).toBeNull();
    await app.user.click(await menuItem("另一个"));
    await waitFor(() => expect(app.url()).toBe(`/${OTHER_ID}`));
    await screen.findByRole("button", { name: /^另一个/ });
  });

  it("closes the folder window when the page is changed", async () => {
    const app = await openWeb(webUrl("/pool"));
    let signal: AbortSignal | undefined;
    app.answer("/choose-folder", (request) => {
      signal = request.signal;
      return new Promise(() => {});
    });
    await openMenu(app);
    await app.user.click(await menuItem(t("web.sidebar.openOtherProject")));
    await waitFor(() => expect(signal?.aborted).toBe(false));
    app.goTo(webUrl("/settings"));
    await waitFor(() => expect(signal?.aborted).toBe(true));
    expect(toasts()).toEqual([]);
  });

  it("goes to the project page", async () => {
    const app = await openWeb(webUrl("/pool"));
    await openMenu(app);
    await app.user.click(await menuItem(t("web.sidebar.projectDetail")));
    await waitFor(() => expect(app.url()).toBe(webUrl("/project")));
  });
});

describe("choosing the focused versions", () => {
  const focused = () =>
    listFocusVersions(project.ctx)
      .filter((version) => version.focused)
      .map(({ id }) => id);
  const box = (id: string) => screen.findByRole("menuitemcheckbox", { name: new RegExp(`^${id}`) });
  const card = () => screen.getByRole("button", { name: /^test/, hidden: true }).textContent;

  it("unchecks one, stays open, and the lists and the text follow", async () => {
    const first = project.version("y", "登录好用");
    const second = project.version("x", "大改");
    project.card("developing", { version: first, title: "第一个版本的" });
    project.card("developing", { version: second, title: "第二个版本的" });
    const app = await openWeb(webUrl("/pool"));
    expect(card()).toContain(t("web.sidebar.allOpenVersions"));
    await openMenu(app);
    await app.user.click(await box(second));
    await waitFor(() => expect(focused()).toEqual([first]));
    expect((await box(second)).getAttribute("aria-checked")).toBe("false");
    await waitFor(() => expect(card()).toContain(`${first} · 登录好用`));
    expect(screen.queryByText("第一个版本的")).not.toBeNull();
    expect(screen.queryByText("第二个版本的")).toBeNull();
    // 接着勾回来
    await app.user.click(await box(second));
    await waitFor(() => expect(focused().toSorted()).toEqual([first, second]));
    await screen.findByText("第二个版本的");
  });

  it("goes back to all of them when the last one is unchecked", async () => {
    const first = project.version();
    const second = project.version("x");
    const app = await openWeb(webUrl("/pool"));
    await openMenu(app);
    await app.user.click(await box(second));
    await waitFor(() => expect(card()).toContain(first));
    await app.user.click(await box(first));
    await waitFor(() => expect(focused().toSorted()).toEqual([first, second]));
    await waitFor(() => expect(card()).toContain(t("web.sidebar.allOpenVersions")));
  });

  it("goes back to what it was when it cannot connect", async () => {
    const id = project.version();
    project.version("x");
    const app = await openWeb(webUrl("/pool"));
    await openMenu(app);
    app.disconnect();
    await app.user.click(await box(id));
    await seeToasts(disconnected());
    await waitFor(async () => expect((await box(id)).getAttribute("aria-checked")).toBe("true"));
    expect(focused()).toHaveLength(2);
  });

  it("goes to a version from its view link", async () => {
    const id = project.version();
    const app = await openWeb(webUrl("/pool"));
    await openMenu(app);
    await app.user.click(await menuItem(t("web.sidebar.viewVersion", { id })));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/versions/${id}`)));
  });
});
