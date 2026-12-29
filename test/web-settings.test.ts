/// <reference types="vite/client" />
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULTS } from "../src/domain/permissions.ts";
import { PLATFORM_CHOICES } from "../src/domain/platform.ts";
import {
  commitSkillSync,
  countSyncItems,
  planSkillSync,
  type SyncPlan,
} from "../src/services/skills.ts";
import { rememberProject } from "../src/services/web.ts";
import { cairnDataPaths, cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { writeGateTemplate } from "../src/store/schemas/gates.ts";
import { t } from "../src/utils/i18n.ts";
import { loader as rootLoader } from "../src/web/app/root.tsx";
import { action, loader } from "../src/web/app/routes/settings.tsx";
import type { SettingsRequest } from "../src/web/app/settings-request.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 设置页读出什么, 改一项写进哪里, 更新 skill 之前比什么

let fake: FakeProject;
let home: string;

beforeEach(() => {
  fake = fakeInit();
  home = join(fake.base, "home");
  vi.stubEnv("HOME", home);
  rememberProject(home, fake.root);
  mkdirSync(cairnDataPaths(home, FAKE_ID).dir, { recursive: true });
  writeFileSync(globalDataPaths(home).configure, '{"language":"en"}');
});

afterEach(() => {
  vi.unstubAllEnvs();
  fake.cleanup();
});

const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));
const configure = () => read(cairnDataPaths(home, FAKE_ID).configure);
const globalConfigure = () => read(globalDataPaths(home).configure);
const web = () => read(globalDataPaths(home).web);
const putConfigure = (content: unknown) =>
  writeFileSync(cairnDataPaths(home, FAKE_ID).configure, JSON.stringify(content));

const params = { project: FAKE_ID };
const load = () => loader({ params } as unknown as LoaderFunctionArgs);
const submit = (request: SettingsRequest) =>
  action({
    params,
    request: new Request("http://127.0.0.1/settings", {
      method: "POST",
      body: JSON.stringify(request),
    }),
  } as unknown as ActionFunctionArgs);

describe("the settings page", () => {
  it("starts with the defaults", async () => {
    expect(await load()).toEqual({
      id: FAKE_ID,
      levels: DEFAULTS,
      languages: { project: "en", output: "en" },
      platform: null,
      appearance: "system",
      editor: "system",
      checkpoints: [],
    });
  });

  it("reads what has been set", async () => {
    putConfigure({ language: "zh-CN", platform: "agents", commands: { "box add": "ask" } });
    await submit({ what: "appearance", appearance: "dark" });
    await submit({ what: "editor", editor: "vscode" });
    writeGateTemplate(cairnPaths(fake.root).gateTemplate, ["手动回归"]);
    expect(await load()).toEqual({
      id: FAKE_ID,
      levels: { ...DEFAULTS, "box add": "ask" },
      languages: { project: "zh-CN", output: "en" },
      platform: "agents",
      appearance: "dark",
      editor: "vscode",
      checkpoints: ["手动回归"],
    });
  });

  it("says which file is wrong when configure.json cannot be read", async () => {
    putConfigure({ language: "fr" });
    await expect(load()).rejects.toMatchObject({
      data: { kind: "invalidFile", file: cairnDataPaths(home, FAKE_ID).configure },
    });
  });
});

describe("changing one setting", () => {
  it("writes the project language next to the levels", async () => {
    putConfigure({ commands: { "box add": "ask" } });
    expect(await submit({ what: "projectLanguage", language: "zh-CN" })).toMatchObject({
      kind: "done",
    });
    expect(configure()).toEqual({ language: "zh-CN", commands: { "box add": "ask" } });
    expect(globalConfigure()).toEqual({ language: "en" });
  });

  it("writes the output language for all projects", async () => {
    putConfigure({ language: "en" });
    expect(await submit({ what: "outputLanguage", language: "zh-CN" })).toMatchObject({
      kind: "done",
    });
    expect(globalConfigure()).toEqual({ language: "zh-CN" });
    expect(configure()).toEqual({ language: "en" });
  });

  it("writes the platform next to the language and the levels, and changes no files", async () => {
    const commands = { "box add": "ask" };
    putConfigure({ language: "zh-CN", commands });
    for (const platform of PLATFORM_CHOICES) {
      expect(await submit({ what: "platform", platform })).toMatchObject({ kind: "done" });
      expect(configure()).toEqual({ language: "zh-CN", platform, commands });
      expect(await load()).toMatchObject({ platform });
    }
    expect(readdirSync(fake.root)).toEqual([".cairn"]);
  });

  it("gives every page the new output language and appearance", async () => {
    expect(await rootLoader()).toEqual({ appearance: "system", language: "en" });
    await submit({ what: "outputLanguage", language: "zh-CN" });
    await submit({ what: "appearance", appearance: "dark" });
    expect(await rootLoader()).toEqual({ appearance: "dark", language: "zh-CN" });
  });

  it("writes the appearance and the editor, keeping the recent projects", async () => {
    const { recent } = web();
    expect(recent).toHaveLength(1);
    await submit({ what: "appearance", appearance: "light" });
    await submit({ what: "editor", editor: "vscode" });
    expect(web()).toEqual({ recent, appearance: "light", editor: "vscode" });
  });

  it("writes one level and leaves the others alone", async () => {
    putConfigure({ language: "zh-CN", commands: { "card pick": "ask" } });
    expect(await submit({ what: "level", command: "box add", level: "ask" })).toMatchObject({
      kind: "done",
    });
    expect(configure()).toEqual({
      language: "zh-CN",
      commands: { "card pick": "ask", "box add": "ask" },
    });
    await submit({ what: "level", command: "card pick", level: "deny" });
    expect(configure()).toEqual({ language: "zh-CN", commands: { "box add": "ask" } });
  });

  it("refuses a level the command cannot have", async () => {
    putConfigure({});
    expect(await submit({ what: "level", command: "card pick", level: "allow" })).toEqual({
      kind: "refused",
      reason: expect.stringContaining(t("common.json.invalidLevel")),
    });
    expect(configure()).toEqual({});
  });
});

describe("restoring the default levels", () => {
  it("removes the levels and nothing else", async () => {
    putConfigure({ language: "zh-CN", commands: { "box add": "ask", "card pick": "ask" } });
    // 顺序和文件里的不一样也算对得上
    const seen = { "card pick": "ask", "box add": "ask" } as const;
    expect(await submit({ what: "resetLevels", seen })).toMatchObject({ kind: "done" });
    expect(configure()).toEqual({ language: "zh-CN" });
  });

  it("writes nothing when the levels are no longer the ones shown", async () => {
    const commands = { "box add": "ask", "card pick": "ask" } as const;
    putConfigure({ language: "zh-CN", commands });
    expect(await submit({ what: "resetLevels", seen: { "box add": "ask" } })).toEqual({
      kind: "changed",
      now: commands,
    });
    expect(configure()).toEqual({ language: "zh-CN", commands });
    expect(await submit({ what: "resetLevels", seen: commands })).toMatchObject({ kind: "done" });
    expect(configure()).toEqual({ language: "zh-CN" });
  });
});

describe("updating the skills", () => {
  const skill = (path: string) => join(fake.root, ".claude", "skills", path);
  const guide = () => join(fake.root, "CLAUDE.md");
  const text = (file: string) => readFileSync(file, "utf8");

  beforeEach(() => {
    putConfigure({ language: "en", platform: "claude" });
    commitSkillSync(planSkillSync(fake.root, "en", "claude"));
  });

  /** 改掉一份, 删掉一份, 再改说明文件里的 cairn 一节 */
  function breakThree() {
    writeFileSync(skill("cairn-plan/SKILL.md"), "old");
    rmSync(skill("cairn-spike/SKILL.md"));
    writeFileSync(guide(), `before\n${text(guide()).replace("## cairn", "## old")}after\n`);
  }

  const broken = (): SyncPlan => ({
    root: fake.root,
    language: "en",
    platform: "claude",
    platforms: [
      {
        platform: "claude",
        skills: [
          { name: "cairn-spike", files: [{ path: "SKILL.md", action: "add" }] },
          { name: "cairn-plan", files: [{ path: "SKILL.md", action: "update" }] },
        ],
        guide: "update",
      },
      { platform: "codex", skills: [], guide: null },
      { platform: "dsh", skills: [], guide: null },
      { platform: "antigravity", skills: [], guide: null },
      { platform: "agents", skills: [], guide: null },
    ],
  });

  it("plans in the project language and writes nothing", async () => {
    expect(await submit({ what: "planSkills" })).toMatchObject({
      kind: "done",
      value: { count: 0 },
    });
    breakThree();
    expect(await submit({ what: "planSkills" })).toEqual({
      kind: "done",
      value: { plan: broken(), count: 3 },
    });
    expect(text(skill("cairn-plan/SKILL.md"))).toBe("old");
    await submit({ what: "projectLanguage", language: "zh-CN" });
    expect(await submit({ what: "planSkills" })).toMatchObject({
      value: { plan: { language: "zh-CN" } },
    });
  });

  it("writes the listed files, keeping the rest of the guide file", async () => {
    const template = text(guide());
    breakThree();
    // 方案从页面回来时经过一趟 JSON
    expect(await submit({ what: "updateSkills", seen: broken() })).toEqual({
      kind: "done",
      value: 3,
    });
    expect(countSyncItems(planSkillSync(fake.root, "en", "claude").platforms)).toBe(0);
    expect(text(guide())).toBe(`before\n${template}after\n`);
  });

  it("writes nothing and gives the new plan when the files are no longer the ones listed", async () => {
    breakThree();
    const seen = broken();
    writeFileSync(skill("cairn-refine/SKILL.md"), "old");
    const result = await submit({ what: "updateSkills", seen });
    const now = planSkillSync(fake.root, "en", "claude");
    expect(result).toEqual({ kind: "changed", now });
    expect(now).not.toEqual(seen);
    expect(text(skill("cairn-plan/SKILL.md"))).toBe("old");
    expect(await submit({ what: "updateSkills", seen: now })).toEqual({ kind: "done", value: 4 });
  });

  it("writes nothing when the project language was changed elsewhere", async () => {
    breakThree();
    putConfigure({ language: "zh-CN", platform: "claude" });
    expect(await submit({ what: "updateSkills", seen: broken() })).toEqual({
      kind: "changed",
      now: planSkillSync(fake.root, "zh-CN", "claude"),
    });
    expect(text(skill("cairn-plan/SKILL.md"))).toBe("old");
  });

  it("writes nothing when the platform was changed elsewhere", async () => {
    breakThree();
    putConfigure({ language: "en", platform: "none" });
    expect(await submit({ what: "updateSkills", seen: broken() })).toEqual({
      kind: "changed",
      now: planSkillSync(fake.root, "en", "none"),
    });
    expect(text(skill("cairn-plan/SKILL.md"))).toBe("old");
  });

  it("plans nothing when no platform is chosen, even after the project language is changed", async () => {
    putConfigure({ language: "en" });
    await submit({ what: "projectLanguage", language: "zh-CN" });
    expect(await submit({ what: "planSkills" })).toMatchObject({
      kind: "done",
      value: { count: 0 },
    });
  });

  it("is done with nothing written when they were updated elsewhere", async () => {
    breakThree();
    const seen = broken();
    commitSkillSync(planSkillSync(fake.root, "en", "claude"));
    expect(await submit({ what: "updateSkills", seen })).toEqual({ kind: "done", value: 0 });
  });

  it("changes the project language even when the guide file cannot be written", async () => {
    const unclosed = "<!-- cairn:start -->\nunclosed\n";
    writeFileSync(guide(), unclosed);
    writeFileSync(skill("cairn-plan/SKILL.md"), "old");
    const refused = {
      kind: "refused",
      reason: t("skill.missingEnd", { marker: "<!-- cairn:end -->", path: guide() }),
    };
    expect(await submit({ what: "projectLanguage", language: "zh-CN" })).toMatchObject({
      kind: "done",
    });
    expect(configure()).toEqual({ language: "zh-CN", platform: "claude" });
    expect(await submit({ what: "planSkills" })).toEqual(refused);
    expect(await submit({ what: "updateSkills", seen: broken() })).toEqual(refused);
    expect(text(guide())).toBe(unclosed);
    expect(text(skill("cairn-plan/SKILL.md"))).toBe("old");
  });
});
