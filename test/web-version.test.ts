import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { createElement, type ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, type LoaderFunctionArgs, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Assignment } from "../src/domain/assignee.ts";
import { openProjectAt, type ProjectContext } from "../src/services/context.ts";
import {
  assignVersion,
  checkVersionGate,
  commitRelease,
  mergeVersion,
  prepareRelease,
  setVersion,
  verifyVersion,
  versionDetail,
} from "../src/services/versions.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createVersion } from "../src/store/create.ts";
import { globalDataPaths, versionPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import VersionPage, { loader } from "../src/web/app/routes/version.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 版本页: 列出的内容和 version show 一样, 没发布、已确认、已发布各多什么、少什么

const VERSION = `/${FAKE_ID}/versions/V1`;

describe("the version page", () => {
  let fake: FakeProject;
  let project: ProjectContext;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    const home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    project = openProjectAt(fake.root, home);
    createVersion(project.db, fake.root, {
      type: "y",
      goal: "自己管理自己",
      gates: ["手动回归", "更新 README"],
    });
  });

  afterEach(() => {
    process.env.HOME = realHome;
    project[Symbol.dispose]();
    fake.cleanup();
  });

  const paths = (id: string) => versionPaths(fake.root, id);
  const load = () =>
    loader({ params: { project: FAKE_ID, version: "V1" } } as unknown as LoaderFunctionArgs);

  /** 往 V1 里放卡片, 每个状态一张 */
  const addCards = (...states: string[]) => {
    for (const state of states) {
      const id = createCard(project.db, fake.root, { type: "debt", title: `${state} 的卡` });
      project.db.prepare("UPDATE cards SET state = ?, version = 'V1' WHERE id = ?").run(state, id);
    }
  };

  const addRecord = (id: string, file: string) => {
    mkdirSync(paths(id).checks, { recursive: true });
    writeFileSync(join(paths(id).checks, file), "");
  };

  const verify = () => verifyVersion(project, "V1");
  const release = (record = {}) =>
    commitRelease(project, prepareRelease(project, "V1"), { message: "能登录了", ...record }).path;

  /** 画出整页, text 去掉标签 */
  const page = async () => {
    const loaderData = { version: await load() };
    const routes = [
      { id: "version", path: "/:project/versions/:version", loader, Component: VersionPage },
    ];
    const router = createMemoryRouter(routes, {
      initialEntries: [VERSION],
      hydrationData: { loaderData },
    });
    const element: ReactElement = createElement(RouterProvider, { router });
    const html = renderToStaticMarkup(element);
    return { html, text: textOf(html) };
  };

  const textOf = (html: string) => html.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|");

  /** 取一整节, title 是它的标题 */
  const section = async (title: string) => {
    const { html } = await page();
    const found = (html.match(/<section.*?<\/section>/gs) ?? []).find((part) =>
      textOf(part).startsWith(`|${title}|`),
    );
    return found === undefined ? undefined : { html: found, text: textOf(found) };
  };

  /** 取右侧一列 */
  const aside = async () => textOf((await page()).html.match(/<aside.*<\/aside>/)?.[0] ?? "");

  it("lists the same cards, check records and checkpoints as version show", async () => {
    addCards("developing", "done", "dropped");
    createVersion(project.db, fake.root, { type: "z", gates: [] });
    addRecord("V1", "2026-12-22-round-1.md");
    addRecord("V2", "2026-12-22-round-1.md");
    mergeVersion(project, "V2", "V1");
    checkVersionGate(project, "V1", 2, true);
    const shown = versionDetail(project, "V1");
    const { cards, checkRecords, gates } = await load();
    expect(cards).toEqual(shown.cards);
    expect(cards.map(({ id }) => id)).toEqual(["C1", "C2", "C3"]);
    expect(checkRecords.map(({ path }) => path)).toEqual(shown.checkRecords);
    expect(checkRecords.map(({ from }) => from)).toEqual([undefined, "V2"]);
    expect(gates).toEqual(shown.gates);
    expect(gates).toEqual([
      { item: "手动回归", check: false },
      { item: "更新 README", check: true },
    ]);
  });

  it("still lists the cards after the release", async () => {
    addCards("done", "dropped");
    const before = (await load()).cards;
    verify();
    release();
    expect((await load()).cards).toEqual(before);
    expect(before.map(({ id }) => id)).toEqual(["C1", "C2"]);
  });

  describe("properties", () => {
    const state = t("web.property.state");
    const number = t("web.property.versionNumber");
    const build = t("web.property.build");
    const tag = t("web.property.gitTag");
    const none = t("web.property.none");

    it("shows the type, the progress and no number before the release", async () => {
      const type = `|${t("web.property.type")}|${t("version.type.y")}`;
      const top = `|${state}|${t("web.badge.inProgress")}${type}|${number}|${t("web.property.numberOnRelease")}|${t("web.property.progress")}`;
      const empty = `|${build}|${none}|${tag}|${none}|`;
      expect(await aside()).toBe(`${top}|${t("web.project.noCards")}${empty}`);
      addCards("developing", "done", "dropped");
      const ended = t("web.project.ended", { ended: 2, total: 3 });
      expect(await aside()).toBe(`${top}|${ended}${empty}`);
    });

    it("shows the number and the date after the release, without the type and progress", async () => {
      addCards("done");
      verify();
      release({ build: "128", tag: "v0.1.0" });
      project.db.prepare("UPDATE versions SET released_at = '2026-10-19T12:00:00.000Z'").run();
      expect(await aside()).toBe(
        `|${state}|${t("web.badge.released")}|${number}|0.1.0|${t("web.property.releaseDate")}|2026-10-19|${build}|128|${tag}|v0.1.0|`,
      );
    });

    it("shows the check result under the state, only while it is marked, until the release", async () => {
      const check = t("web.property.check");
      /** 取出「核对」一行写的, 没有这一行就是 undefined */
      const shown = async () => {
        const [, name, , next, result] = (await aside()).split("|");
        expect(name).toBe(state);
        return next === check ? result : undefined;
      };
      const mark = (assignment: Assignment) => assignVersion(project, "V1", assignment);
      expect(await shown()).toBeUndefined();
      addCards("developing", "done");
      expect(await shown()).toBeUndefined();
      project.db.prepare("UPDATE cards SET state = 'done'").run();
      expect(await shown()).toBeUndefined();
      mark({ assignee: "subagent", result: null });
      expect(await shown()).toBe(t("common.assignee.subagent"));
      mark({ assignee: "user", result: "passed" });
      const passed = await shown();
      expect(passed).toBe(t("common.assignee.passed"));
      verify();
      expect(await shown()).toBe(passed);
      release();
      expect(await shown()).toBeUndefined();
    });

    it("writes a build in full, however long, and leaves cutting it to the width", async () => {
      const hash = "3d924257e47b0c1f5a86d9e2b7340c18f6ea5d92";
      setVersion(project, "V1", { build: hash, tag: "v1.2.3-beta.10" });
      expect(await aside()).toContain(`|${build}|${hash}|${tag}|v1.2.3-beta.10|`);
    });
  });

  describe("cards", () => {
    const cards = () => section(t("web.section.cards"));

    it("splits them into open and ended, the ended ones folded", async () => {
      expect((await cards())?.text).toBe(
        `|${t("web.section.cards")}|${t("web.list.none")}|${t("web.version.pickCards")}|`,
      );
      addCards("developing", "done", "done", "dropped");
      const counts = t("web.version.endedCounts", { done: 2, dropped: 1 });
      const shown = await cards();
      expect(shown?.text).toBe(
        `|${t("web.section.cards")}|4|${t("web.version.openCards")}|1|C1|developing 的卡|${t("card.state.developing")}|${t("web.version.endedCards")}|3|${counts}|`,
      );
      expect(shown?.html).toContain(`href="/${FAKE_ID}/cards/C1"`);
    });

    it("leaves out the group nothing is in", async () => {
      const groups = async () => {
        const text = (await cards())?.text ?? "";
        return [t("web.version.openCards"), t("web.version.endedCards")].filter((name) =>
          text.includes(`|${name}|`),
        );
      };
      addCards("developing");
      expect(await groups()).toEqual([t("web.version.openCards")]);
      project.db.prepare("UPDATE cards SET state = 'done'").run();
      expect(await groups()).toEqual([t("web.version.endedCards")]);
    });
  });

  it("links to each check record, telling apart the ones merged in, and to a new one", async () => {
    createVersion(project.db, fake.root, { type: "z", gates: [] });
    addRecord("V1", "2026-12-22-round-1.md");
    addRecord("V2", "2026-12-22-round-1.md");
    mergeVersion(project, "V2", "V1");
    const links = async () =>
      [...(await page()).html.matchAll(/href="([^"]*\/checks\/[^"]*)"/g)].map((match) => match[1]);
    const records = [
      `${VERSION}/checks/2026-12-22-round-1.md`,
      `${VERSION}/checks/2026-12-22-round-1.md?from=V2`,
    ];
    expect(await links()).toEqual([`${VERSION}/checks/new`, ...records]);
    verify();
    expect(await links()).toEqual([`${VERSION}/checks/new`, ...records]);
    release();
    expect(await links()).toEqual(records);
  });

  it("locks the check records and the checkpoints only after the release", async () => {
    const locks = async () => {
      const parts = [t("web.section.checkRecords"), t("web.section.checkpoints")].map(section);
      return (await Promise.all(parts)).map((part) =>
        part?.html.includes(`aria-label="${t("web.lock.released")}"`),
      );
    };
    checkVersionGate(project, "V1", 1, true);
    verify();
    expect(await locks()).toEqual([false, false]);
    release();
    expect(await locks()).toEqual([true, true]);
  });

  it("lets the checkpoints be checked and changed until the release", async () => {
    const add = t("web.dialog.add");
    /** 取出每个勾选框勾没勾、点不点得动, 每一行有没有把手和菜单 */
    const shown = async () => {
      const { html, text } = (await section(t("web.section.checkpoints"))) ?? {
        html: "",
        text: "",
      };
      const boxes = html.match(/<[^>]*role="checkbox"[^>]*>/g) ?? [];
      const count = (label: string) => html.split(`aria-label="${label}"`).length - 1;
      return {
        text,
        checked: boxes.map((box) => box.match(/aria-checked="(\w+)"/)?.[1]),
        fixed: boxes.map((box) => box.includes('aria-readonly="true"')),
        handles: count(t("web.sortable.handle")),
        menus: count(t("web.list.more")),
      };
    };
    checkVersionGate(project, "V1", 1, true);
    const open = {
      text: `|${t("web.section.checkpoints")}|2|${add}|手动回归|更新 README|`,
      checked: ["true", "false"],
      fixed: [false, false],
      handles: 2,
      menus: 2,
    };
    expect(await shown()).toEqual(open);
    checkVersionGate(project, "V1", 2, true);
    verify();
    expect(await shown()).toEqual({ ...open, checked: ["true", "true"] });
    release();
    expect(await shown()).toEqual({
      text: `|${t("web.section.checkpoints")}|2|手动回归|更新 README|`,
      checked: ["true", "true"],
      fixed: [true, true],
      handles: 0,
      menus: 0,
    });
  });

  it("puts the ID after the number only once released", async () => {
    const heading = async () => textOf((await page()).html.match(/<header.*<\/header>/)?.[0] ?? "");
    const steps = [t("web.gap.noCards"), t("web.step.startCheck"), t("web.step.verifyVersion")];
    expect(await heading()).toBe(
      `|${t("web.page.project")}|V1|${steps.join("|")}|V1|自己管理自己|`,
    );
    verify();
    release();
    expect(await heading()).toBe(`|${t("web.page.project")}|0.1.0|0.1.0|V1|\u2060|自己管理自己|`);
  });

  it("puts the release notes first once released, with their line breaks; a version released without them has no such section", async () => {
    const notes = () => section(t("web.section.releaseNotes"));
    const titles = async () => (await page()).html.match(/(?<=<h2[^>]*>)[^<]+/g);
    expect(await notes()).toBeUndefined();
    const before = (await titles()) ?? [];
    verify();
    release({ message: "能登录了\n\n已知问题: 不能退出" });
    expect((await notes())?.html).toContain(">能登录了\n\n已知问题: 不能退出</p>");
    const [notesTitle, changelogTitle] = [
      t("web.section.releaseNotes"),
      t("web.section.changelog"),
    ];
    expect(await titles()).toEqual([notesTitle, changelogTitle, ...before]);
    // 以前发布的, 状态历史里没有说明
    project.db.prepare("UPDATE history SET message = NULL WHERE to_state = 'released'").run();
    expect(await notes()).toBeUndefined();
    expect(await titles()).toEqual([changelogTitle, ...before]);
  });

  it("has the changelog only once released, and none when the file is gone", async () => {
    const changelog = () => section(t("web.section.changelog"));
    expect(await changelog()).toBeUndefined();
    verify();
    const file = release();
    expect(dirname(file)).toBe(paths("V1").dir);
    const shown = await changelog();
    expect(shown?.text).toBe(`|${t("web.section.changelog")}|release.md|`);
    expect(shown?.html).toContain(`href="${VERSION}/doc?${new URLSearchParams({ path: file })}"`);
    const text = readFileSync(file, "utf8");
    rmSync(file);
    expect((await changelog())?.text).toBe(`|${t("web.section.changelog")}|${t("web.list.none")}|`);
    writeFileSync(file, text);
    expect((await changelog())?.text).toBe(`|${t("web.section.changelog")}|release.md|`);
  });
});
