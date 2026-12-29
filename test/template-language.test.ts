import * as fs from "node:fs";
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/cli/program.ts";
import type { Platform } from "../src/domain/platform.ts";
import { initProject } from "../src/services/init.ts";
import { commitSkillSync, countSyncItems, planSkillSync } from "../src/services/skills.ts";
import { fixedT, type Language } from "../src/utils/i18n.ts";
import { FAKE_ID, fakeInit } from "./utils/fake-init.ts";

// 写进项目的 skill 和 cairn 一节取自哪种语言的模板
// 两种看法: 读、复制的是哪个目录 (node:fs 的 cpSync、readFileSync 换成原样转调的 spy, 记下传进来的路径;
// 只 mock Node, 不 mock cairn 自己的代码); 写出来的内容和哪种语言的模板一样

vi.mock("node:fs", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:fs")>();
  return { ...real, cpSync: vi.fn(real.cpSync), readFileSync: vi.fn(real.readFileSync) };
});

const TEMPLATES = fileURLToPath(new URL("../src/templates/", import.meta.url));

/** 这次读、复制过的模板路径, 相对 src/templates/, 去重排序 */
function templatesTouched(): string[] {
  const paths = [
    ...vi.mocked(fs.cpSync).mock.calls.map(([from]) => from),
    ...vi.mocked(fs.readFileSync).mock.calls.map(([from]) => from),
  ].map((from) => (from instanceof URL ? fileURLToPath(from) : String(from)));
  return [
    ...new Set(paths.filter((p) => p.startsWith(TEMPLATES)).map((p) => p.slice(TEMPLATES.length))),
  ].sort();
}

/** 每个模板路径的前两段: <语言>/<平台> */
function roots(paths: string[]): string[] {
  return [...new Set(paths.map((p) => p.split("/").slice(0, 2).join("/")))].sort();
}

const SKILLS = [
  "cairn-guide",
  "cairn-refine",
  "cairn-spike",
  "cairn-plan",
  "cairn-dispatch",
  "cairn-implement",
  "cairn-verify",
  "cairn-version-check",
];

/** 每个平台在项目里的 skill 目录和说明文件, 写死 */
const LAYOUT = {
  claude: { skills: ".claude/skills", guide: "CLAUDE.md" },
  codex: { skills: ".agents/skills", guide: "AGENTS.md" },
  dsh: { skills: ".dsh/skills", guide: "AGENTS.md" },
  antigravity: { skills: ".agents/skills", guide: "AGENTS.md" },
  agents: { skills: ".agents/skills", guide: "AGENTS.md" },
} as const;

const PLATFORMS = ["claude", "codex", "dsh", "antigravity", "agents"] as const;

/** 读出目录下每个文件的相对路径和内容 */
function tree(root: string): Record<string, string> {
  const paths = readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((path) => statSync(join(root, path)).isFile())
    .sort();
  return Object.fromEntries(paths.map((path) => [path, readFileSync(join(root, path), "utf8")]));
}

/** 读出一种语言、一个平台的八个 skill 模板, 按 skill 名分开 */
function skillTemplates(language: Language, platform: Platform) {
  return Object.fromEntries(
    SKILLS.map((name) => [name, tree(join(TEMPLATES, language, platform, "skills", name))]),
  );
}

/** 读出项目里一个平台的八个 skill, 按 skill 名分开 */
function installedSkills(root: string, platform: Platform) {
  return Object.fromEntries(
    SKILLS.map((name) => [name, tree(join(root, LAYOUT[platform].skills, name))]),
  );
}

/** 读出一种语言、一个平台的说明文件模板 */
function guideTemplate(language: Language, platform: Platform): string {
  return readFileSync(join(TEMPLATES, language, platform, "guide.md"), "utf8");
}

/** 返回另一种语言 */
function other(language: Language): Language {
  return language === "en" ? "zh-CN" : "en";
}

describe("templates by project language", () => {
  let dir: string;
  let home: string;

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "cairn-lang-")));
    home = mkdtempSync(join(tmpdir(), "cairn-home-"));
    vi.mocked(fs.cpSync).mockClear();
    vi.mocked(fs.readFileSync).mockClear();
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  });

  for (const language of ["en", "zh-CN"] as const) {
    for (const platform of PLATFORMS) {
      it(`init copies the eight ${platform} skills and the guide from templates/${language}/`, () => {
        initProject(dir, { title: "t", description: "d", platform, language }, home);
        const touched = templatesTouched();
        expect(roots(touched)).toEqual([`${language}/${platform}`]);
        expect(touched).toEqual(
          expect.arrayContaining([
            `${language}/${platform}/guide.md`,
            `${language}/${platform}/skills/cairn-guide/`,
            `${language}/${platform}/skills/cairn-implement/`,
          ]),
        );
      });
    }

    for (const platform of PLATFORMS) {
      it(`skill sync compares with and writes from templates/${language}/${platform}/`, () => {
        commitSkillSync(planSkillSync(dir, language, platform));
        expect(roots(templatesTouched())).toEqual([`${language}/${platform}`]);
        // 写完再比一次: 和同一种语言的模板一样
        vi.mocked(fs.readFileSync).mockClear();
        expect(countSyncItems(planSkillSync(dir, language, platform).platforms)).toBe(0);
        expect(roots(templatesTouched())).toEqual([`${language}/${platform}`]);
      });
    }
  }

  // 命令层: skill sync 按项目语言选模板; 装好那种语言的模板, 已是最新, 不提问, 只看比的是哪个目录
  for (const language of ["en", "zh-CN"] as const) {
    it(`cairn skill sync compares with templates/${language}/ when the project language is ${language}`, async () => {
      const project = fakeInit();
      const cwd = process.cwd();
      try {
        const projectHome = join(project.base, "home");
        mkdirSync(join(projectHome, ".cairn_data", FAKE_ID), { recursive: true });
        // 输出语言取另一种, 看得出用的是项目语言
        writeFileSync(
          join(projectHome, ".cairn_data", "configure.json"),
          JSON.stringify({ language: language === "en" ? "zh-CN" : "en" }),
        );
        writeFileSync(
          join(projectHome, ".cairn_data", FAKE_ID, "configure.json"),
          JSON.stringify({ language, platform: "claude" }),
        );
        const templates = join(TEMPLATES, language, "claude");
        cpSync(join(templates, "skills"), join(project.root, ".claude", "skills"), {
          recursive: true,
        });
        cpSync(join(templates, "guide.md"), join(project.root, "CLAUDE.md"));
        const log = vi.spyOn(console, "log").mockImplementation(() => {});
        process.chdir(project.root);
        vi.mocked(fs.readFileSync).mockClear();
        await buildProgram(projectHome).parseAsync(["skill", "sync"], { from: "user" });
        // 进程内的输出语言由 buildProgram 切, 这里点明是哪种, 不跟着它走
        expect(log.mock.calls.map(([line]) => line)).toEqual([
          fixedT(other(language))("skill.upToDate", { root: project.root }),
        ]);
        expect(roots(templatesTouched())).toEqual([`${language}/claude`]);
      } finally {
        process.chdir(cwd);
        vi.mocked(console.log).mockRestore();
        project.cleanup();
      }
    });
  }
});

describe("template content by project language", () => {
  let dir: string;
  let home: string;

  beforeEach(() => {
    dir = realpathSync(mkdtempSync(join(tmpdir(), "cairn-lang-")));
    home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  });

  for (const language of ["en", "zh-CN"] as const) {
    for (const platform of PLATFORMS) {
      it(`init writes the ${language} content of the ${platform} skills and guide`, () => {
        initProject(dir, { title: "t", description: "d", platform, language }, home);
        const skills = installedSkills(dir, platform);
        const guide = readFileSync(join(dir, LAYOUT[platform].guide), "utf8");
        expect(skills).toEqual(skillTemplates(language, platform));
        expect(guide).toBe(guideTemplate(language, platform));
        // 另一种语言的模板内容不同, 上面两条才分得出语言
        for (const name of SKILLS) {
          expect(skills[name]?.["SKILL.md"]).not.toBe(
            skillTemplates(other(language), platform)[name]?.["SKILL.md"],
          );
        }
        expect(guide).not.toBe(guideTemplate(other(language), platform));
      });
    }

    for (const platform of PLATFORMS) {
      it(`skill sync compares by hash with the ${language} ${platform} templates and replaces the other language`, () => {
        // 项目里装的是另一种语言的模板
        const from = join(TEMPLATES, other(language), platform);
        cpSync(join(from, "skills"), join(dir, LAYOUT[platform].skills), { recursive: true });
        cpSync(join(from, "guide.md"), join(dir, LAYOUT[platform].guide));
        // grilling.md 两种语言内容一样, 不列
        const update = Object.entries(skillTemplates(language, platform)).map(([name, files]) => ({
          name,
          files: Object.keys(files)
            .filter((path) => path !== "references/grilling.md")
            .map((path) => ({ path, action: "update" })),
        }));
        expect(update.flatMap(({ files }) => files)).toHaveLength(18);
        const plan = planSkillSync(dir, language, platform);
        expect(plan.platforms[0]).toEqual({ platform, skills: update, guide: "update" });
        commitSkillSync(plan);
        expect(installedSkills(dir, platform)).toEqual(skillTemplates(language, platform));
        expect(readFileSync(join(dir, LAYOUT[platform].guide), "utf8")).toBe(
          guideTemplate(language, platform),
        );
        expect(countSyncItems(planSkillSync(dir, language, platform).platforms)).toBe(0);
      });
    }
  }
});
