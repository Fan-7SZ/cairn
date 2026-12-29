import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  changeWeb,
  findRecentProject,
  forgetProject,
  loadAppearance,
  loadEditor,
  loadInboxWidth,
  loadPreviewWidth,
  loadSidebarCollapsed,
  rememberProject,
  saveInboxWidth,
  savePreviewWidth,
  saveSidebarCollapsed,
} from "../src/services/web.ts";
import { createCairnDir } from "../src/store/create.ts";
import { JsonFileError } from "../src/store/json.ts";
import { globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";

// 网页记在 ~/.cairn_data/web.json 里的: 最近打开的项目、外观、编辑器, 侧栏收没收起, 预览和收件箱右边一栏的宽度

describe("web.json", () => {
  let base: string;
  let home: string;
  let file: string;

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "cairn-web-"));
    home = join(base, "home");
    file = globalDataPaths(home).web;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    rmSync(base, { recursive: true, force: true });
  });

  const project = (folder: string, id: string, title: string) => {
    const root = join(base, folder);
    mkdirSync(root);
    createCairnDir(root, { id, title, description: "x" });
    return root;
  };

  const rememberAt = (time: string, root: string) => {
    vi.setSystemTime(time);
    return rememberProject(home, root);
  };

  const put = (content: unknown) => {
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    writeFileSync(file, JSON.stringify(content));
  };

  const saved = () => JSON.parse(readFileSync(file, "utf8"));

  it("keeps one entry per project, the latest opened first", () => {
    const a = project("a", "aaaaaaaa", "甲");
    const b = project("b", "bbbbbbbb", "乙");
    rememberAt("2026-12-24T01:00:00.000Z", a);
    rememberAt("2026-12-24T02:00:00.000Z", b);
    const again = rememberAt("2026-12-24T03:00:00.000Z", a);

    const first = { id: "aaaaaaaa", title: "甲", path: a, openedAt: "2026-12-24T03:00:00.000Z" };
    expect(again).toEqual(first);
    expect(saved()).toEqual({
      recent: [
        first,
        { id: "bbbbbbbb", title: "乙", path: b, openedAt: "2026-12-24T02:00:00.000Z" },
      ],
    });
  });

  it("takes the new folder when a project has moved", () => {
    rememberAt("2026-12-24T01:00:00.000Z", project("old", "aaaaaaaa", "甲"));
    const moved = project("new", "aaaaaaaa", "甲");
    rememberAt("2026-12-24T02:00:00.000Z", moved);

    expect(saved().recent).toHaveLength(1);
    expect(findRecentProject(home, "aaaaaaaa")?.path).toBe(moved);
  });

  it("finds a project by id and leaves the settings alone when remembering", () => {
    put({ appearance: "dark", editor: "vscode" });
    const a = project("a", "aaaaaaaa", "甲");
    const entry = rememberAt("2026-12-24T01:00:00.000Z", a);

    expect(findRecentProject(home, "aaaaaaaa")).toEqual(entry);
    expect(findRecentProject(home, "00000000")).toBeUndefined();
    expect(saved()).toEqual({ appearance: "dark", editor: "vscode", recent: [entry] });
    forgetProject(home, "aaaaaaaa");
    expect(saved()).toEqual({ appearance: "dark", editor: "vscode", recent: [] });
  });

  it("changes one setting and leaves the rest alone", () => {
    const recent = [rememberAt("2026-12-24T01:00:00.000Z", project("a", "aaaaaaaa", "甲"))];
    changeWeb(home, { appearance: "dark" });
    expect(saved()).toEqual({ recent, appearance: "dark" });
    changeWeb(home, { editor: "vscode" });
    expect(saved()).toEqual({ recent, appearance: "dark", editor: "vscode" });
    changeWeb(home, { appearance: "light" });
    expect(saved()).toEqual({ recent, appearance: "light", editor: "vscode" });
    expect(loadAppearance(home)).toBe("light");
    expect(loadEditor(home)).toBe("vscode");
  });

  it("writes the sidebar only while it is collapsed, and keeps the rest", () => {
    put({ appearance: "dark", editor: "vscode" });
    expect(loadSidebarCollapsed(home)).toBe(false);
    saveSidebarCollapsed(home, true);
    expect(saved()).toEqual({ appearance: "dark", editor: "vscode", sidebarCollapsed: true });
    expect(loadSidebarCollapsed(home)).toBe(true);
    saveSidebarCollapsed(home, false);
    expect(saved()).toEqual({ appearance: "dark", editor: "vscode" });
    expect(loadSidebarCollapsed(home)).toBe(false);
  });

  it("writes the width of the inbox only while it is not half, and keeps the rest", () => {
    put({ appearance: "dark", sidebarCollapsed: true });
    expect(loadInboxWidth(home)).toBe(50);
    saveInboxWidth(home, 39.992);
    expect(saved()).toEqual({ appearance: "dark", sidebarCollapsed: true, inboxWidth: 39.992 });
    expect(loadInboxWidth(home)).toBe(39.992);
    saveInboxWidth(home, 50);
    expect(saved()).toEqual({ appearance: "dark", sidebarCollapsed: true });
    expect(loadInboxWidth(home)).toBe(50);
  });

  it("writes the width of the previews only while it is not half, next to that of the inbox", () => {
    put({ inboxWidth: 40 });
    expect(loadPreviewWidth(home)).toBe(50);
    savePreviewWidth(home, 55.5);
    expect(saved()).toEqual({ inboxWidth: 40, previewWidth: 55.5 });
    expect([loadPreviewWidth(home), loadInboxWidth(home)]).toEqual([55.5, 40]);
    savePreviewWidth(home, 50);
    expect(saved()).toEqual({ inboxWidth: 40 });
    expect(loadPreviewWidth(home)).toBe(50);
  });

  it("creates web.json when a setting is changed first", () => {
    changeWeb(home, { editor: "vscode" });
    expect(saved()).toEqual({ editor: "vscode" });
  });

  it("follows the system and knows no project when there is no web.json", () => {
    expect(loadAppearance(home)).toBe("system");
    expect(loadEditor(home)).toBe("system");
    expect(findRecentProject(home, "aaaaaaaa")).toBeUndefined();
  });

  it("reports an unknown appearance, an unknown editor and unknown fields", () => {
    put({ appearance: "blue", editor: "vim", focus: [] });
    let problems: string[] = [];
    try {
      loadAppearance(home);
    } catch (error) {
      if (error instanceof JsonFileError) problems = error.problems;
    }
    expect(problems).toEqual([
      `appearance: ${t("common.json.invalidAppearance")}`,
      `editor: ${t("common.json.invalidEditor")}`,
      t("common.json.unknownField", { keys: "focus" }),
    ]);
  });
});
