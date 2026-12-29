import "./utils/dom.ts";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type CardState, cardStateName } from "../src/domain/card.ts";
import { taskFlagName } from "../src/domain/task.ts";
import { versionTypeName } from "../src/domain/version.ts";
import { assignVersion, listVersionCriteria, verifyVersion } from "../src/services/versions.ts";
import { addFlag } from "../src/store/db/flags.ts";
import { t } from "../src/utils/i18n.ts";
import {
  clickStep,
  closeWeb,
  inSection,
  openWeb,
  seeNoDialog,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 停上去、键盘移到才出现的提示, 整行能点的列表里点徽章照旧进那一行; 输入框里的灰字例子

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

/** 建一张在版本里的卡片 */
const cardIn = (state: CardState) => project.card(state, { version: project.version() });
/** 提示的框里现在写着什么 */
const hints = () =>
  [...document.querySelectorAll("[data-slot=tooltip-content]")].map((each) => each.textContent);
const seeHint = (...expected: string[]) => waitFor(() => expect(hints()).toEqual(expected));

/** 鼠标停上去出现, 移开就没了 */
async function hoverShows({ user }: WebApp, target: HTMLElement, hint: string) {
  expect(hints()).toEqual([]);
  await user.hover(target);
  await seeHint(hint);
  await user.unhover(target);
  await seeHint();
}

/** 一直按 Tab, 直到移到它上面 */
async function tabTo({ user }: WebApp, target: () => HTMLElement) {
  for (let count = 0; count < 60; count++) {
    if (document.activeElement === target()) return;
    await user.tab();
  }
  throw new Error("cannot reach it with Tab");
}

describe("the states an agent works in", () => {
  const hint = () => t("web.badge.inAgentHint");

  it.each(["discussing", "exploring"] as const)(
    "%s in the overview has a hint, and a click on it still opens the card",
    async (state) => {
      const id = cardIn(state);
      const app = await openWeb(webUrl());
      const badge = () => screen.getByRole("link", { name: cardStateName(state) });
      await hoverShows(app, badge(), hint());
      await tabTo(app, badge);
      await seeHint(hint());
      await app.user.click(badge());
      await waitFor(() => expect(app.url()).toBe(webUrl(`/cards/${id}`)));
    },
  );

  it("the card page has it too", async () => {
    const app = await openWeb(webUrl(`/cards/${project.card("refining")}`));
    const badge = () => screen.getByRole("button", { name: cardStateName("refining") });
    await hoverShows(app, badge(), hint());
    await tabTo(app, badge);
    await seeHint(hint());
  });

  it("the pool has none", async () => {
    project.card("refining");
    const app = await openWeb(webUrl("/pool"));
    await app.user.hover(within(screen.getByRole("table")).getByText(cardStateName("refining")));
    expect(hints()).toEqual([]);
    expect(screen.queryByRole("link", { name: cardStateName("refining") })).toBeNull();
  });
});

describe("a task that needs a review", () => {
  const hint = () => t("web.badge.reviewHint");
  /** 建一个待审查的 */
  const review = () => {
    const card = cardIn("discussing");
    const task = project.task(card, "todo");
    addFlag(project.db, task, "review");
    return { card, task };
  };

  it("has a hint on its own page", async () => {
    const app = await openWeb(webUrl(`/tasks/${review().task}`));
    const badge = () => screen.getByRole("button", { name: taskFlagName("review") });
    await hoverShows(app, badge(), hint());
    await tabTo(app, badge);
    await seeHint(hint());
  });

  it.each([
    ["the task list", () => "/tasks"],
    ["the card page", (card: string) => `/cards/${card}`],
  ])("has a hint in %s, and a click on it still opens the task", async (_, url) => {
    const { card, task } = review();
    const app = await openWeb(webUrl(url(card)));
    const badge = () => screen.getByRole("link", { name: taskFlagName("review") });
    await hoverShows(app, badge(), hint());
    await tabTo(app, badge);
    await seeHint(hint());
    await app.user.click(badge());
    await waitFor(() => expect(app.url()).toBe(webUrl(`/tasks/${task}`)));
  });
});

describe("what is left to do by hand", () => {
  const name = t("common.assignee.user");
  const byHand = { assignee: "user", result: null } as const;
  /** 建卡片、Task、版本各一个, 都标着需要人工操作 */
  const marked = () => {
    const version = project.version();
    const card = project.card("developing", { version });
    const task = project.task(card, "verifying");
    project.assign(task, byHand);
    const checked = project.card("validating", { version });
    project.assign(checked, byHand);
    const ended = project.version();
    project.card("done", { version: ended });
    assignVersion(project.ctx, ended, byHand);
    return { task, card: checked, version: ended };
  };
  /** 建一个已经确认、又标上的版本 */
  const confirmed = () => {
    const id = project.version();
    project.card("done", { version: id });
    verifyVersion(project.ctx, id);
    assignVersion(project.ctx, id, byHand);
    return id;
  };

  it.each([
    ["task", "tasks"],
    ["card", "cards"],
    ["version", "versions"],
  ] as const)("has a hint on the page of a %s", async (kind, path) => {
    const app = await openWeb(webUrl(`/${path}/${marked()[kind]}`));
    const badge = () => screen.getByRole("button", { name });
    await hoverShows(app, badge(), t("web.badge.manualHint"));
    await tabTo(app, badge);
    await seeHint(t("web.badge.manualHint"));
  });

  it.each([
    ["task", "tasks"],
    ["card", "cards"],
    ["version", "versions"],
  ] as const)(
    "has a hint in the overview for a %s, and a click on it still opens it",
    async (kind, path) => {
      const url = webUrl(`/${path}/${marked()[kind]}`);
      const app = await openWeb(webUrl());
      const badge = () => {
        const found = screen
          .getAllByRole("link", { name })
          .find((link) => link.getAttribute("href") === url);
        if (found === undefined) throw new Error(`no label for ${url}`);
        return found;
      };
      await hoverShows(app, badge(), t("web.badge.manualHint"));
      await tabTo(app, badge);
      await seeHint(t("web.badge.manualHint"));
      await app.user.click(badge());
      await waitFor(() => expect(app.url()).toBe(url));
    },
  );

  it("says to finish the checkpoints once the version is confirmed, on its page and in the overview", async () => {
    const id = confirmed();
    const app = await openWeb(webUrl(`/versions/${id}`));
    await hoverShows(app, screen.getByRole("button", { name }), t("web.badge.manualVerifiedHint"));
    app.goTo(webUrl());
    const badge = await screen.findByRole("link", { name });
    await hoverShows(app, badge, t("web.badge.manualVerifiedHint"));
    await app.user.click(badge);
    await waitFor(() => expect(app.url()).toBe(webUrl(`/versions/${id}`)));
  });

  it.each(["/pool", "/tasks", "/project"])("has none in the list on %s", async (path) => {
    marked();
    const app = await openWeb(webUrl(path));
    const badges = screen.getAllByText(name);
    for (const badge of badges) {
      await app.user.hover(badge);
      expect(hints()).toEqual([]);
      expect(badge.closest("[aria-description]")).toBeNull();
    }
  });
});

describe("a patch version that takes no story", () => {
  const hint = () => t("web.dialog.pick.storyNotInPatch");

  it("says why when creating a version for a story, with the mouse and the arrow keys", async () => {
    const app = await openWeb(webUrl(`/cards/${project.card("ready")}`));
    await clickStep(app, t("web.step.pickIntoVersion"));
    await app.user.click(
      await screen.findByRole("button", { name: t("web.dialog.newVersion.title") }),
    );
    const patch = await screen.findByRole("radio", { name: versionTypeName("z") });
    // 弹框打开时焦点就在第一项上, 先移开
    await app.user.click(screen.getByRole("radio", { name: versionTypeName("y") }));
    await seeHint();
    await hoverShows(app, patch.closest("label") as HTMLElement, hint());
    await app.user.keyboard("{ArrowUp}");
    expect(document.activeElement).toBe(patch);
    await seeHint(hint());
    expect(patch.getAttribute("aria-checked")).toBe("false");
  });

  it("says why in the menu of the type, and cannot be chosen", async () => {
    const version = project.version();
    project.card("developing", { version });
    const app = await openWeb(webUrl(`/versions/${version}`));
    await app.user.click(screen.getByRole("button", { name: t("web.dialog.record.type") }));
    const patch = await screen.findByRole("menuitemradio", { name: versionTypeName("z") });
    await hoverShows(app, patch, hint());
    for (let count = 0; count < 4 && document.activeElement !== patch; count++) {
      await app.user.keyboard("{ArrowDown}");
    }
    expect(document.activeElement).toBe(patch);
    await seeHint(hint());
    await app.user.click(patch);
    expect(screen.queryByRole("menu")).not.toBeNull();
    expect(patch.getAttribute("aria-checked")).toBe("false");
  });
});

describe("the example for a success criterion", () => {
  it("is only shown while nothing is typed, and never saved", async () => {
    const version = project.version();
    const app = await openWeb(webUrl(`/versions/${version}`));
    const add = async () => {
      await app.user.click(
        inSection(t("web.section.criteria")).getByRole("button", { name: t("web.dialog.add") }),
      );
      return within(await screen.findByRole("dialog"));
    };
    const dialog = await add();
    const text = dialog.getByRole("textbox", { name: t("web.dialog.item.text") });
    expect(text).toHaveProperty("placeholder", t("web.dialog.item.criteriaHint"));
    expect(text).toHaveProperty("value", "");
    const save = dialog.getByRole("button", { name: t("web.dialog.add") });
    expect(save).toHaveProperty("disabled", true);
    await app.user.type(text, "能登录");
    await app.user.click(save);
    await seeNoDialog();
    expect(listVersionCriteria(project.ctx, version).items).toEqual(["能登录"]);
  });

  it("is not there for an acceptance criterion", async () => {
    const app = await openWeb(webUrl(`/cards/${project.card("refining")}`));
    await app.user.click(
      inSection(t("web.section.acceptance")).getByRole("button", { name: t("web.dialog.add") }),
    );
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByRole("textbox", { name: t("web.dialog.item.text") })).toHaveProperty(
      "placeholder",
      "",
    );
  });
});
