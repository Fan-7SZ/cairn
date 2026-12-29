import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  type ActionFunctionArgs,
  createMemoryRouter,
  type LoaderFunctionArgs,
  RouterProvider,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FocusVersion } from "../src/services/focus.ts";
import type { CardTree } from "../src/services/tree.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { cairnPaths, cardPaths, globalDataPaths, versionPaths } from "../src/store/paths.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { AppSidebar, type SidebarData } from "../src/web/app/components/app-sidebar.tsx";
import { type FocusRequest, focusText } from "../src/web/app/focus.ts";
import { action } from "../src/web/app/routes/focus.tsx";
import { loader } from "../src/web/app/routes/project-layout.tsx";
import { SidebarProvider } from "../src/web/app/ui/sidebar.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 侧栏: 聚焦了哪些版本、怎么写, 各入口的数字, 读不出来时怎样

/** 造没发布的版本, 从新到旧, 名字后面带 - 的没聚焦 */
const versions = (...ids: string[]): FocusVersion[] =>
  ids.map((id) => ({
    id: id.replace("-", ""),
    type: "y",
    goal: `${id.replace("-", "")} 的目标`,
    focused: !id.endsWith("-"),
  }));

describe("the second line of the project card", () => {
  afterEach(() => initI18n("en"));

  it("says all when every version is focused, also when there is only one", () => {
    expect(focusText(versions("V4", "V3", "V2"))).toBe(t("web.sidebar.allOpenVersions"));
    expect(focusText(versions("V2"))).toBe(t("web.sidebar.allOpenVersions"));
  });

  it("lists the focused ones from the oldest, in either language", () => {
    expect(focusText(versions("V4-", "V3", "V2"))).toBe("V2, V3");
    initI18n("zh-CN");
    expect(focusText(versions("V4-", "V3", "V2"))).toBe("V2、V3");
  });

  it("adds the goal when only one is focused, and leaves out a missing one", () => {
    const [v3, v2] = versions("V3-", "V2") as [FocusVersion, FocusVersion];
    expect(focusText([v3, v2])).toBe("V2 · V2 的目标");
    expect(focusText([v3, { ...v2, goal: undefined }])).toBe("V2");
  });

  it("says there is none when nothing is unreleased", () => {
    expect(focusText([])).toBe(t("web.sidebar.noOpenVersions"));
  });
});

describe("the sidebar", () => {
  const draw = (data: SidebarData | undefined, tree?: CardTree) => {
    const sidebar = createElement(AppSidebar, {
      project: { id: FAKE_ID, title: "test" },
      data,
      tree,
      onNewCard: () => {},
      onNewVersion: () => {},
      switcher: {
        projects: [],
        choosing: false,
        onOpen: () => {},
        onChooseFolder: () => {},
        onNewProject: () => {},
      },
    });
    const element = createElement(SidebarProvider, null, sidebar);
    const router = createMemoryRouter([{ path: "*", element }], {
      initialEntries: [`/${FAKE_ID}`],
    });
    return renderToStaticMarkup(createElement(RouterProvider, { router }));
  };

  /** 取各个入口的文字, 从上到下, 名字和数字中间是 | */
  const entries = (data: SidebarData | undefined) =>
    [...draw(data).matchAll(/<li [^>]*>(.*?)<\/li>|<a [^>]*>(.*?)<\/a>/gs)]
      .map((match) => (match[1] ?? match[2] ?? "").replace(/<svg.*<\/svg>/s, ""))
      .map((html) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"))
      .filter((text) => text !== "");

  it("writes the numbers that are not 0", () => {
    const counts = { attention: 7, inbox: 10, pool: 0, tasks: 9 };
    const data = { hasNewCards: true, counts, versions: versions("V2") };
    expect(entries(data)).toEqual([
      `|${t("web.page.overview")}|7|`,
      `|${t("web.page.inbox")}|10|`,
      `|${t("web.page.pool")}|`,
      `|${t("web.page.tasks")}|9|`,
      `|${t("web.page.guide")}|`,
    ]);
    const none = { ...data, counts: { ...counts, attention: 0 } };
    expect(entries(none)[0]).toBe(`|${t("web.page.overview")}|`);
  });

  it("has neither numbers nor a second line when the data cannot be read", () => {
    expect(entries(undefined)).toEqual(
      (["overview", "inbox", "pool", "tasks", "guide"] as const).map(
        (page) => `|${t(`web.page.${page}`)}|`,
      ),
    );
    expect(draw(undefined)).not.toContain(t("web.sidebar.noOpenVersions"));
  });

  it("ends with the user guide and the repository in new tabs, below the tree as well", () => {
    const tree: CardTree = {
      kind: "card",
      id: "C1",
      type: "story",
      title: "一",
      materials: [],
      tasks: [],
    };
    for (const html of [draw(undefined), draw(undefined, tree)]) {
      const [guide = "", repository = ""] = html
        .split("<a ")
        .slice(-2)
        .map((link) => link.slice(0, link.indexOf("</a>")));
      expect(guide).toMatch(/^[^>]*href="\/guide"/);
      expect(guide).toMatch(/^[^>]*target="_blank"/);
      expect(guide).toContain(t("web.page.guide"));
      expect(repository).toMatch(/^[^>]*href="https:\/\/github\.com\/Fan-7SZ\/cairn"/);
      expect(repository).toMatch(/^[^>]*target="_blank"/);
      expect(repository).toContain(`aria-label="${t("web.sidebar.repository")}"`);
      expect(repository).not.toContain("aria-current");
    }
  });

  it("has the group of tasks for every type of card but a spike, also when there are none", () => {
    /** 取树里各组的名字和数量 */
    const groups = (type: CardTree["type"]) => {
      const tree: CardTree = {
        kind: "card",
        id: "C1",
        type,
        title: "一",
        materials: [],
        tasks: [],
      };
      const html = draw(undefined, tree).split(`href="/${FAKE_ID}/cards/C1"`)[1] ?? "";
      return [...html.matchAll(/<button [^>]*aria-expanded[^>]*>(.*?)<\/button>/gs)].map((match) =>
        (match[1] ?? "")
          .replace(/<[^>]+>/g, " ")
          .trim()
          .replace(/\s+/g, " "),
      );
    };
    const materials = `${t("web.tree.materials")} 0`;
    expect(groups("spike")).toEqual([materials]);
    for (const type of ["story", "bug", "debt", null] as const) {
      expect(groups(type)).toEqual([materials, `${t("web.tree.tasks")} 0`]);
    }
  });
});

describe("the data of the sidebar", () => {
  let fake: FakeProject;
  let db: Db;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    const home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    db = openDb(cairnPaths(fake.root).db);
    for (const goal of ["目标一", "目标二"]) {
      createVersion(db, fake.root, { type: "y", goal, gates: [] });
    }
    // C1 在收件箱, C2 在待办池, C3、C4 分别挑进 V1、V2; T1 在 C4
    for (const title of ["一", "二", "三", "四"]) createCard(db, fake.root, { title });
    db.prepare("UPDATE cards SET state = 'pool' WHERE id = 'C2'").run();
    const pick = db.prepare("UPDATE cards SET state = 'discussing', version = ? WHERE id = ?");
    pick.run("V1", "C3");
    pick.run("V2", "C4");
    createTask(db, fake.root, { cardId: "C4", title: "一" }, "en");
    // V2 标着核对没通过, 和收件箱一起是需要留意的两行
    db.prepare(
      "UPDATE versions SET assignee = 'user', check_result = 'failed' WHERE id = 'V2'",
    ).run();
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const params = { project: FAKE_ID };
  const read = async () => (await loader({ params } as unknown as LoaderFunctionArgs)).sidebar;
  const submit = (request: FocusRequest) =>
    action({
      params,
      request: new Request(`http://127.0.0.1/${FAKE_ID}/focus`, {
        method: "POST",
        body: JSON.stringify(request),
      }),
    } as unknown as ActionFunctionArgs);

  const V1: FocusVersion = { id: "V1", type: "y", goal: "目标一", focused: true };
  const V2: FocusVersion = { id: "V2", type: "y", goal: "目标二", focused: true };

  it("changes the overview, the pool and tasks with the focus and leaves the inbox alone", async () => {
    expect(await read()).toEqual({
      hasNewCards: true,
      counts: { attention: 2, inbox: 1, pool: 3, tasks: 1 },
      versions: [V2, V1],
    });
    expect(await submit({ version: "V2", focused: false })).toEqual({ kind: "done" });
    expect(await read()).toEqual({
      hasNewCards: true,
      counts: { attention: 1, inbox: 1, pool: 2, tasks: 0 },
      versions: [{ ...V2, focused: false }, V1],
    });
    await submit({ version: "V2", focused: true });
    expect((await read())?.versions).toEqual([V2, V1]);
  });

  it("focuses all again after the last one is taken out", async () => {
    await submit({ version: "V2", focused: false });
    await submit({ version: "V1", focused: false });
    expect((await read())?.versions).toEqual([V2, V1]);
  });

  it("reads on when version.json or card.json is broken", async () => {
    writeFileSync(versionPaths(fake.root, "V1").json, "{");
    writeFileSync(cardPaths(fake.root, "C2").json, "{");
    expect(await read()).toEqual({
      hasNewCards: true,
      counts: { attention: 2, inbox: 1, pool: 3, tasks: 1 },
      versions: [V2, { ...V1, goal: undefined }],
    });
  });

  it("gives the reason instead of an error page when the database is broken", async () => {
    db.close();
    writeFileSync(cairnPaths(fake.root).db, "not a database\n".repeat(100));
    expect(await read()).toBeUndefined();
    expect(await submit({ version: "V1", focused: false })).toEqual({
      kind: "refused",
      reason: "file is not a database",
    });
  });
});
