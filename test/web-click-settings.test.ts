import "./utils/dom.ts";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUIDE_END } from "../src/domain/guide.ts";
import { DEFAULTS } from "../src/domain/permissions.ts";
import { PLATFORM_CHOICES, type Platform, platformName } from "../src/domain/platform.ts";
import { changeSettings, loadSettings } from "../src/services/config.ts";
import { addTemplateGate, listTemplateGates } from "../src/services/gate-template.ts";
import { commitSkillSync, countSyncItems, planSkillSync } from "../src/services/skills.ts";
import { loadAppearance, loadEditor } from "../src/services/web.ts";
import { readGuideTemplate } from "../src/store/templates.ts";
import { initI18n, type Language, t } from "../src/utils/i18n.ts";
import { FAKE_ID, recordPlatform } from "./utils/fake-init.ts";
import {
  closeWeb,
  disconnected,
  inSection,
  notDone,
  openWeb,
  rowsOf,
  seeNoDialog,
  seeToasts,
  toasts,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 设置页: 点了就存, 恢复默认和更新 skill 先列出来再问

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
  initI18n("en");
});

const openSettings = () => openWeb(webUrl("/settings"));
const settings = () => loadSettings(project.home, FAKE_ID);
const inDialog = () => within(screen.getByRole("dialog"));
const choose = (name: string) => inDialog().getByRole("button", { name });
const dialog = (name: string) => screen.findByRole("dialog", { name });
/** 一项设置里的一个选项 */
const option = (setting: string, name: string) =>
  within(screen.getByRole("radiogroup", { name: setting })).getByRole("radio", { name });
const isChosen = (setting: string, name: string) =>
  option(setting, name).getAttribute("aria-checked") === "true";

/** 在终端里改, 和网页无关 */
const setElsewhere = (change: Partial<Parameters<typeof changeSettings>[2]>) =>
  changeSettings(project.home, FAKE_ID, { levels: {}, languages: {}, ...change });

describe("settings that take effect when clicked", () => {
  it("turns the page dark, and back with the system", async () => {
    const app = await openSettings();
    const isDark = () => document.documentElement.classList.contains("dark");
    const theme = t("web.settings.theme");
    expect(isChosen(theme, t("web.settings.system"))).toBe(true);
    await app.user.click(option(theme, t("web.settings.dark")));
    await waitFor(() => expect(isDark()).toBe(true));
    expect(loadAppearance(project.home)).toBe("dark");
    expect(isChosen(theme, t("web.settings.dark"))).toBe(true);
    await app.user.click(option(theme, t("web.settings.system")));
    await waitFor(() => expect(isDark()).toBe(false));
    expect(loadAppearance(project.home)).toBe("system");
    expect(toasts()).toEqual([]);
  });

  it("follows the system when it turns dark or light", async () => {
    const app = await openSettings();
    const isDark = () => document.documentElement.classList.contains("dark");
    const system = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal("matchMedia", () => system);
    const theme = t("web.settings.theme");
    await app.user.click(option(theme, t("web.settings.dark")));
    await waitFor(() => expect(isDark()).toBe(true));
    system.matches = false;
    await app.user.click(option(theme, t("web.settings.system")));
    await waitFor(() => expect(isDark()).toBe(false));
    system.matches = true;
    system.dispatchEvent(new Event("change"));
    expect(isDark()).toBe(true);
  });

  it("changes the editor", async () => {
    const app = await openSettings();
    await app.user.click(option(t("web.settings.defaultEditor"), t("web.settings.vsCode")));
    await waitFor(() => expect(loadEditor(project.home)).toBe("vscode"));
  });

  it("shows the whole page in the new output language", async () => {
    setElsewhere({ languages: { project: "en" } });
    const app = await openSettings();
    await app.user.click(option(t("web.settings.outputLanguage"), "简体中文"));
    await screen.findByRole("heading", { name: "设置" });
    expect(document.documentElement.lang).toBe("zh-CN");
    expect(settings().languages).toEqual({ project: "en", output: "zh-CN" });
    screen.getByRole("button", { name: "新建卡片" });
  });

  it("goes back to what it was when it cannot connect", async () => {
    const app = await openSettings();
    app.disconnect();
    const editor = t("web.settings.defaultEditor");
    await app.user.click(option(editor, t("web.settings.vsCode")));
    await seeToasts(disconnected());
    await waitFor(() => expect(isChosen(editor, t("web.settings.systemEditor"))).toBe(true));
    expect(loadEditor(project.home)).toBe("system");
  });

  it("follows what was changed elsewhere", async () => {
    const app = await openSettings();
    setElsewhere({ languages: { project: "zh-CN" } });
    app.show();
    await waitFor(() => expect(isChosen(t("web.settings.projectLanguage"), "简体中文")).toBe(true));
  });
});

describe("agent permissions", () => {
  const reset = () => screen.getByRole("button", { name: t("web.settings.resetPermissions") });
  const changed = (command: string, level: string) => ({
    title: t("web.toast.permissionChanged", { command, level }),
  });
  /** 展开一组命令 */
  const openGroup = ({ user }: WebApp, name: string) =>
    user.click(
      inSection(t("web.settings.permissions")).getByRole("button", {
        name: new RegExp(`^${name}`),
      }),
    );
  async function setLevel({ user }: WebApp, command: string, level: string) {
    await user.click(screen.getByRole("combobox", { name: command }));
    await user.click(await screen.findByRole("option", { name: level }));
  }

  it("changes several one after another and says so each time", async () => {
    const app = await openSettings();
    expect(reset()).toHaveProperty("disabled", true);
    await openGroup(app, t("web.settings.group.boxAndPool"));
    await setLevel(app, "box add", "deny");
    await seeToasts(changed("box add", "deny"));
    await setLevel(app, "project set", "deny");
    await waitFor(() => expect(toasts()[0]).toEqual(changed("project set", "deny")));
    expect(settings().levels).toEqual({ ...DEFAULTS, "box add": "deny", "project set": "deny" });
    await waitFor(() => expect(reset()).toHaveProperty("disabled", false));
  });

  it("does nothing when the same level is chosen again", async () => {
    const app = await openSettings();
    await setLevel(app, "project set", DEFAULTS["project set"]);
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    // 提交了的话会出改好的提示
    await new Promise((done) => setTimeout(done, 200));
    expect(toasts()).toEqual([]);
  });

  it("lists what will change before restoring the defaults", async () => {
    setElsewhere({ levels: { "box add": "deny", "box accept": "deny" } });
    const app = await openSettings();
    await app.user.click(reset());
    await dialog(t("web.dialog.resetPermissions.title"));
    const rows = inDialog().getAllByRole("listitem");
    expect(rows.map((row) => row.textContent)).toEqual([
      expect.stringMatching(new RegExp(`^box add.*deny.*${DEFAULTS["box add"]}`)),
      expect.stringMatching(new RegExp(`^box accept.*deny.*${DEFAULTS["box accept"]}`)),
    ]);
    await app.user.click(choose(t("web.dialog.resetPermissions.submit")));
    await seeNoDialog();
    expect(settings().levels).toEqual(DEFAULTS);
    await waitFor(() => expect(reset()).toHaveProperty("disabled", true));
  });

  it("lists them again and asks once more when they were changed elsewhere", async () => {
    setElsewhere({ levels: { "box add": "deny" } });
    const app = await openSettings();
    await app.user.click(reset());
    await dialog(t("web.dialog.resetPermissions.title"));
    setElsewhere({ levels: { "box accept": "deny" } });
    await app.user.click(choose(t("web.dialog.resetPermissions.submit")));
    await inDialog().findByText(t("web.text.changed"));
    expect(inDialog().getAllByRole("listitem")).toHaveLength(2);
    expect(settings().levels["box accept"]).toBe("deny");
    await app.user.click(choose(t("web.dialog.resetPermissions.submit")));
    await seeNoDialog();
    expect(settings().levels).toEqual(DEFAULTS);
  });

  it("closes and says so when they were restored elsewhere", async () => {
    setElsewhere({ levels: { "box add": "deny" } });
    const app = await openSettings();
    await app.user.click(reset());
    await dialog(t("web.dialog.resetPermissions.title"));
    setElsewhere({ levels: { "box add": DEFAULTS["box add"] } });
    await app.user.click(choose(t("web.dialog.resetPermissions.submit")));
    await seeToasts(notDone(t("web.toast.changed")));
    await seeNoDialog();
  });
});

describe("the checkpoint template", () => {
  const title = () => t("web.settings.checkpointTemplate");
  const names = () => listTemplateGates(project.ctx);
  const name = () => inDialog().getByRole<HTMLInputElement>("textbox");

  it("adds, edits and removes one", async () => {
    const app = await openSettings();
    expect(rowsOf(title())).toEqual([t("web.settings.noCheckpoints")]);
    await app.user.click(inSection(title()).getByRole("button", { name: t("web.dialog.add") }));
    await screen.findByRole("dialog");
    await app.user.type(name(), "手动回归");
    await app.user.click(choose(t("web.dialog.add")));
    await seeNoDialog();
    expect(names()).toEqual(["手动回归"]);
    await app.user.click(inSection(title()).getByRole("button", { name: t("web.list.more") }));
    await app.user.click(await screen.findByRole("menuitem", { name: t("web.list.edit") }));
    await screen.findByRole("dialog");
    await app.user.type(name(), "一遍");
    await app.user.click(choose(t("web.dialog.save")));
    await seeNoDialog();
    expect(names()).toEqual(["手动回归一遍"]);
    await app.user.click(inSection(title()).getByRole("button", { name: t("web.list.more") }));
    await app.user.click(await screen.findByRole("menuitem", { name: t("web.list.remove") }));
    await screen.findByRole("dialog");
    await app.user.click(choose(t("web.dialog.remove.submit")));
    await seeNoDialog();
    expect(names()).toEqual([]);
  });

  it("adds after the ones added elsewhere, without asking again", async () => {
    const app = await openSettings();
    await app.user.click(inSection(title()).getByRole("button", { name: t("web.dialog.add") }));
    await screen.findByRole("dialog");
    await app.user.type(name(), "手动回归");
    addTemplateGate(project.ctx, "写版本说明");
    await app.user.click(choose(t("web.dialog.add")));
    await seeNoDialog();
    expect(names()).toEqual(["写版本说明", "手动回归"]);
  });

  it("asks again when the template was changed elsewhere, then edits the same one", async () => {
    addTemplateGate(project.ctx, "手动回归");
    const app = await openSettings();
    await app.user.click(inSection(title()).getByRole("button", { name: t("web.list.more") }));
    await app.user.click(await screen.findByRole("menuitem", { name: t("web.list.edit") }));
    await screen.findByRole("dialog");
    await app.user.type(name(), "一遍");
    addTemplateGate(project.ctx, "写版本说明");
    await app.user.click(choose(t("web.dialog.save")));
    await inDialog().findByText(t("web.text.changed"));
    expect(name().value).toBe("手动回归一遍");
    expect(names()).toEqual(["手动回归", "写版本说明"]);
    await app.user.click(choose(t("web.dialog.save")));
    await seeNoDialog();
    expect(names()).toEqual(["手动回归一遍", "写版本说明"]);
  });
});

describe("updating the skills", () => {
  const skill = (name: string) => join(project.root, ".claude", "skills", name, "SKILL.md");
  const text = (file: string) => readFileSync(file, "utf8");
  const update = () => screen.getByRole("button", { name: t("web.settings.update") });
  const confirm = () => choose(t("web.dialog.updateSkills.submit"));
  const upToDate = () => ({ title: t("web.toast.upToDate") });
  const updated = (count: number) => ({ title: t("web.toast.skillsUpdated", { count }) });
  const install = (language: Language = "en") => {
    recordPlatform(project.home, "claude");
    commitSkillSync(planSkillSync(project.root, language, "claude"));
  };
  const listed = () =>
    inDialog()
      .getAllByRole("listitem")
      .map((item) => item.textContent);

  it("says so when there is nothing to update", async () => {
    install();
    const app = await openSettings();
    await app.user.click(update());
    await seeToasts(upToDate());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("lists the files first, and writes them once confirmed", async () => {
    install();
    const good = text(skill("cairn-plan"));
    writeFileSync(skill("cairn-plan"), "old");
    const app = await openSettings();
    await app.user.click(update());
    await dialog(t("web.settings.updateSkills"));
    expect(listed()).toEqual([`cairn-plan/SKILL.md${t("web.dialog.updateSkills.update")}`]);
    expect(text(skill("cairn-plan"))).toBe("old");
    await app.user.click(confirm());
    await seeToasts(updated(1));
    await seeNoDialog();
    expect(text(skill("cairn-plan"))).toBe(good);
  });

  it("lists them again when the files were changed elsewhere", async () => {
    install();
    writeFileSync(skill("cairn-plan"), "old");
    const app = await openSettings();
    await app.user.click(update());
    await dialog(t("web.settings.updateSkills"));
    writeFileSync(skill("cairn-refine"), "old");
    await app.user.click(confirm());
    await inDialog().findByText(t("web.text.changed"));
    expect(listed()).toHaveLength(2);
    expect(text(skill("cairn-plan"))).toBe("old");
    await app.user.click(confirm());
    await seeToasts(updated(2));
  });

  it("closes and says so when they were updated elsewhere", async () => {
    install();
    writeFileSync(skill("cairn-plan"), "old");
    const app = await openSettings();
    await app.user.click(update());
    await dialog(t("web.settings.updateSkills"));
    install();
    await app.user.click(confirm());
    await seeToasts(upToDate());
    await seeNoDialog();
  });

  it("asks about them after the project language is changed, and keeps the language when canceled", async () => {
    install();
    const english = text(skill("cairn-plan"));
    const app = await openSettings();
    await app.user.click(option(t("web.settings.projectLanguage"), "简体中文"));
    await dialog(t("web.dialog.updateSkills.languageChanged", { language: "简体中文" }));
    inDialog().getByText(t("web.dialog.updateSkills.languageHint", { language: "简体中文" }));
    await app.user.click(choose(t("web.dialog.cancel")));
    await seeNoDialog();
    expect(settings().languages.project).toBe("zh-CN");
    expect(text(skill("cairn-plan"))).toBe(english);
  });

  it("only says the language was changed when no platform is chosen", async () => {
    commitSkillSync(planSkillSync(project.root, "en", "claude"));
    const english = text(skill("cairn-plan"));
    const app = await openSettings();
    await app.user.click(option(t("web.settings.projectLanguage"), "简体中文"));
    await seeToasts({ title: t("web.toast.projectLanguageChanged", { language: "简体中文" }) });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(settings().languages.project).toBe("zh-CN");
    expect(text(skill("cairn-plan"))).toBe(english);
  });

  it("says why when the guide file cannot be written", async () => {
    install();
    const guide = join(project.root, "CLAUDE.md");
    writeFileSync(guide, "<!-- cairn:start -->\n没写完\n");
    const app = await openSettings();
    await app.user.click(update());
    await seeToasts(notDone(t("skill.missingEnd", { marker: "<!-- cairn:end -->", path: guide })));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("the platform", () => {
  const name = () => t("web.settings.platform");
  const pick = ({ user }: WebApp, platform: (typeof PLATFORM_CHOICES)[number]) =>
    user.click(option(name(), platformName(platform)));
  const chosen = () => PLATFORM_CHOICES.filter((each) => isChosen(name(), platformName(each)));
  const update = () => screen.getByRole("button", { name: t("web.settings.update") });
  const changedTo = (platform: Platform | "none") =>
    t("web.dialog.updateSkills.platformChanged", { platform: platformName(platform) });
  const toastOf = (platform: Platform | "none") => ({
    title: t("web.toast.platformChanged", { platform: platformName(platform) }),
  });
  const updated = (count: number) => ({ title: t("web.toast.skillsUpdated", { count }) });
  const count = (key: "addCount" | "updateCount" | "deleteCount", count: number) =>
    t(`web.dialog.updateSkills.${key}`, { count });
  const add = () => t("web.dialog.updateSkills.add");
  const change = () => t("web.dialog.updateSkills.update");
  const remove = () => t("web.dialog.updateSkills.delete");
  /** 弹框里每一行要做的事 */
  const actions = () =>
    inDialog()
      .getAllByRole("listitem")
      .map((item) =>
        [add(), change(), remove()].find((action) => item.textContent?.endsWith(action)),
      );
  const times = (action: string, length: number) => Array.from({ length }, () => action);
  const path = (...names: string[]) => join(project.root, ...names);
  const claudeSkill = () => path(".claude", "skills", "cairn-plan", "SKILL.md");
  const agentsSkill = () => path(".agents", "skills", "cairn-plan", "SKILL.md");
  /** 放好一个平台的文件, 记下选的是它, 返回有几项 */
  const install = (platform: Platform) => {
    recordPlatform(project.home, platform);
    const plan = planSkillSync(project.root, "en", platform);
    commitSkillSync(plan);
    return countSyncItems(plan.platforms);
  };

  it("has none chosen and nothing to update with until one is, even when there are skills", async () => {
    commitSkillSync(planSkillSync(project.root, "en", "claude"));
    const app = await openSettings();
    expect(chosen()).toEqual([]);
    inSection(t("web.settings.skills")).getByText(t("web.settings.choosePlatformFirst"));
    expect(screen.queryByRole("button", { name: t("web.settings.update") })).toBeNull();
    await pick(app, "claude");
    await seeToasts(toastOf("claude"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(chosen()).toEqual(["claude"]);
    expect(settings().platform).toBe("claude");
    update();
    expect(screen.queryByText(t("web.settings.choosePlatformFirst"))).toBeNull();
  });

  it("lists the files to add when one is chosen for the first time", async () => {
    const app = await openSettings();
    await pick(app, "agents");
    await dialog(changedTo("agents"));
    const total = actions().length;
    expect(actions()).toEqual(times(add(), total));
    inDialog().getByText(count("addCount", total));
    await app.user.click(choose(t("web.dialog.updateSkills.submit")));
    await seeToasts(updated(total));
    expect(existsSync(agentsSkill())).toBe(true);
  });

  it("is saved first, keeps when canceled, and the same files are listed by the update button", async () => {
    const total = install("claude");
    const app = await openSettings();
    await pick(app, "agents");
    await dialog(changedTo("agents"));
    expect(settings().platform).toBe("agents");
    const listed = [...times(add(), total), ...times(remove(), total)];
    expect(actions()).toEqual(listed);
    const separator = t("web.dialog.updateSkills.countSeparator");
    const counts = [count("addCount", total), count("deleteCount", total)].join(separator);
    inDialog().getByText(counts);
    await app.user.click(choose(t("web.dialog.cancel")));
    await seeNoDialog();
    expect(settings().platform).toBe("agents");
    expect(chosen()).toEqual(["agents"]);
    expect(existsSync(claudeSkill())).toBe(true);
    expect(existsSync(path(".agents"))).toBe(false);

    await app.user.click(update());
    await dialog(t("web.settings.updateSkills"));
    expect(actions()).toEqual(listed);
    expect(inDialog().queryByText(counts)).toBeNull();
    await app.user.click(choose(t("web.dialog.updateSkills.submit")));
    await seeToasts(updated(total * 2));
    await seeNoDialog();
    expect(existsSync(agentsSkill())).toBe(true);
    expect(existsSync(path(".claude"))).toBe(false);
    expect(existsSync(path("CLAUDE.md"))).toBe(false);
  });

  it.each(["codex", "dsh", "antigravity"] as const)(
    "swaps the files of Claude Code for those of %s",
    async (to) => {
      const total = install("claude");
      const app = await openSettings();
      await pick(app, to);
      await dialog(changedTo(to));
      expect(settings().platform).toBe(to);
      expect(actions()).toEqual([...times(add(), total), ...times(remove(), total)]);
      await app.user.click(choose(t("web.dialog.updateSkills.submit")));
      await seeToasts(updated(total * 2));
      expect(readFileSync(path("AGENTS.md"), "utf8")).toBe(readGuideTemplate(to, "en"));
      expect(existsSync(path(".claude"))).toBe(false);
    },
  );

  it.each([
    ["dsh", "codex", ".dsh"],
    ["codex", "dsh", ".agents"],
    ["antigravity", "dsh", ".agents"],
    ["dsh", "antigravity", ".dsh"],
  ] as const)(
    "swaps the skill folders and updates AGENTS.md from %s to %s",
    async (from, to, old) => {
      const skills = install(from) - 1;
      const app = await openSettings();
      await pick(app, to);
      await dialog(changedTo(to));
      expect(actions()).toEqual([...times(add(), skills), change(), ...times(remove(), skills)]);
      await app.user.click(choose(t("web.dialog.updateSkills.submit")));
      await seeToasts(updated(skills * 2 + 1));
      expect(readFileSync(path("AGENTS.md"), "utf8")).toBe(readGuideTemplate(to, "en"));
      expect(existsSync(path(old))).toBe(false);
    },
  );

  it.each([
    ["codex", "agents"],
    ["agents", "codex"],
    ["codex", "antigravity"],
    ["antigravity", "agents"],
  ] as const)("only updates the shared files from %s to %s", async (from, to) => {
    install(from);
    const app = await openSettings();
    await pick(app, to);
    await dialog(changedTo(to));
    // 八个 SKILL.md、dispatch.md 和 AGENTS.md
    expect(actions()).toEqual(times(change(), 10));
    inDialog().getByText(count("updateCount", 10));
    await app.user.click(choose(t("web.dialog.updateSkills.submit")));
    await seeToasts(updated(10));
    expect(readFileSync(path("AGENTS.md"), "utf8")).toBe(readGuideTemplate(to, "en"));
  });

  it("only removes what cairn wrote when none is used, and can still be updated", async () => {
    const total = install("claude");
    const own = path(".claude", "skills", "own", "SKILL.md");
    mkdirSync(path(".claude", "skills", "own"));
    writeFileSync(own, "mine");
    const guide = readFileSync(path("CLAUDE.md"), "utf8");
    writeFileSync(path("CLAUDE.md"), `# Mine\n${guide}`);
    const app = await openSettings();
    await pick(app, "none");
    await dialog(changedTo("none"));
    expect(actions()).toEqual(times(remove(), total));
    inDialog().getByText(count("deleteCount", total));
    expect(
      inDialog().queryByRole("button", { name: t("web.dialog.updateSkills.submit") }),
    ).toBeNull();
    await app.user.click(choose(remove()));
    await seeToasts(updated(total));
    await seeNoDialog();
    expect(existsSync(claudeSkill())).toBe(false);
    expect(readFileSync(own, "utf8")).toBe("mine");
    expect(readFileSync(path("CLAUDE.md"), "utf8")).toBe("# Mine\n");
    await app.user.click(update());
    await waitFor(() => expect(toasts()[0]).toEqual({ title: t("web.toast.upToDate") }));
  });

  it("asks with the delete button from the update button too, without the number of items", async () => {
    const total = install("claude");
    recordPlatform(project.home, "none");
    const app = await openSettings();
    await app.user.click(update());
    await dialog(t("web.settings.updateSkills"));
    expect(actions()).toEqual(times(remove(), total));
    expect(inDialog().queryByText(count("deleteCount", total))).toBeNull();
    choose(remove());
  });

  it("does not offer another language version when the language is changed with none used", async () => {
    install("claude");
    recordPlatform(project.home, "none");
    const app = await openSettings();
    await app.user.click(option(t("web.settings.projectLanguage"), "简体中文"));
    await dialog(t("web.dialog.updateSkills.languageChanged", { language: "简体中文" }));
    expect(
      inDialog().queryByText(t("web.dialog.updateSkills.languageHint", { language: "简体中文" })),
    ).toBeNull();
    choose(remove());
  });

  it("only says it was changed when there is nothing to update", async () => {
    install("agents");
    recordPlatform(project.home, "none");
    const app = await openSettings();
    await pick(app, "agents");
    await seeToasts(toastOf("agents"));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(settings().platform).toBe("agents");
  });

  it("lists the files again when one was removed elsewhere", async () => {
    const total = install("claude");
    const app = await openSettings();
    await pick(app, "agents");
    await dialog(changedTo("agents"));
    rmSync(claudeSkill());
    await app.user.click(choose(t("web.dialog.updateSkills.submit")));
    await inDialog().findByText(t("web.text.changed"));
    expect(actions()).toEqual([...times(add(), total), ...times(remove(), total - 1)]);
    expect(existsSync(path(".agents"))).toBe(false);
    await app.user.click(choose(t("web.dialog.updateSkills.submit")));
    await seeToasts(updated(total * 2 - 1));
    expect(existsSync(path(".claude"))).toBe(false);
  });

  it("lists the files of the new platform when it was changed elsewhere, and writes nothing", async () => {
    const total = install("claude");
    const app = await openSettings();
    await pick(app, "agents");
    await dialog(changedTo("agents"));
    recordPlatform(project.home, "none");
    await app.user.click(choose(t("web.dialog.updateSkills.submit")));
    await dialog(changedTo("none"));
    inDialog().getByText(t("web.text.changed"));
    inDialog().getByText(count("deleteCount", total));
    expect(actions()).toEqual(times(remove(), total));
    expect(existsSync(claudeSkill())).toBe(true);
    expect(existsSync(path(".agents"))).toBe(false);
    await app.user.click(choose(remove()));
    await seeToasts(updated(total));
    expect(existsSync(path(".claude"))).toBe(false);
  });

  it("is changed, and says why the files cannot be, when a guide file has no end", async () => {
    install("claude");
    const guide = path("CLAUDE.md");
    writeFileSync(guide, readFileSync(guide, "utf8").replace(GUIDE_END, ""));
    const app = await openSettings();
    await pick(app, "agents");
    await seeToasts(notDone(t("skill.missingEnd", { marker: GUIDE_END, path: guide })));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(settings().platform).toBe("agents");
    expect(chosen()).toEqual(["agents"]);
    expect(existsSync(claudeSkill())).toBe(true);
    expect(existsSync(path(".agents"))).toBe(false);
  });

  it("follows what was changed elsewhere", async () => {
    const app = await openSettings();
    recordPlatform(project.home, "none");
    app.show();
    await waitFor(() => expect(chosen()).toEqual(["none"]));
    update();
  });
});
