import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SKILLS, templateDir } from "../src/store/templates.ts";
import { fixedT, type Language } from "../src/utils/i18n.ts";

// skill 模板按语言分两套, 每套几份完整副本: claude/ 是 Claude Code 版, codex/ 是 Codex 版, dsh/ 是 DeepSeek Harness 版, antigravity/ 是 Antigravity 版, agents/ 是通用版
// 改 skill 要几份都改; 这里只兜住文件列表、几版相同的 references、几个关键词和英文版里没有中文, 别的同步靠人

const LANGUAGES = ["en", "zh-CN"] as const;

const AGENTS = ["agents", "antigravity", "claude", "codex", "dsh"] as const;

type Agent = (typeof AGENTS)[number];

/** 一种语言、一个 agent 的模板目录 */
function dir(language: Language, agent: Agent): string {
  return fileURLToPath(new URL(`../src/templates/${language}/${agent}/`, import.meta.url));
}

/** 模板目录下所有文件的相对路径, 排好序 */
function files(root: string): string[] {
  return readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((path) => statSync(join(root, path)).isFile())
    .sort();
}

/** dir 下含有 words 里某个词的文件, 每处记成 "<相对路径>: <词>" */
function hits(root: string, words: string[]): string[] {
  return files(root).flatMap((path) => {
    const text = readFileSync(join(root, path), "utf8");
    return words.filter((word) => text.includes(word)).map((word) => `${path}: ${word}`);
  });
}

/** 读出一个模板文件的全文 */
function read(language: Language, agent: Agent, path: string): string {
  return readFileSync(join(dir(language, agent), path), "utf8");
}

/** 数 text 里 word 出现了几次 */
function count(text: string, word: string): number {
  return text.split(word).length - 1;
}

/** 匹配中文字符和全角标点 (CJK 统一汉字、CJK 标点、全角符号) */
const CHINESE = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/;

/** 列出通用版里不该出现的 Claude Code 说法, 按模板的语言取 */
function claudeCodeWords(language: Language): string[] {
  switch (language) {
    case "en":
      return ["/cairn-", "Skill tool", "sub-session", ".claude"];
    case "zh-CN":
      return ["/cairn-", "Skill 工具", "子 session", ".claude"];
  }
}

/** Codex 版里不该出现的 Claude Code 说法 */
const NOT_IN_CODEX = [
  "/cairn-",
  "AskUserQuestion",
  "Skill 工具",
  "Skill tool",
  "子 session",
  "sub-session",
  ".claude",
  "Claude Code",
];

/** dsh 版里不该出现的 Claude Code 说法 */
const NOT_IN_DSH = [
  "AskUserQuestion",
  "Skill 工具",
  "Skill tool",
  "子 session",
  "sub-session",
  ".claude",
  "Claude Code",
];

/** dsh 给 agent 看的 description 最多这么多个字符, 超了会截断 */
const DSH_DESCRIPTION_MAX = 500;

/** Antigravity 版里不该出现的 Claude Code 说法和 dsh 工具名 */
const NOT_IN_ANTIGRAVITY = [
  "AskUserQuestion",
  "Skill 工具",
  "Skill tool",
  "子 session",
  "sub-session",
  ".claude",
  "Claude Code",
  "ask_user_question",
  "subagent_fork",
  "enter_worktree",
];

/** Antigravity 读 skill 时一次最多读这么多字节, 超过的要再读一次, 容易漏 */
const ANTIGRAVITY_SKILL_MAX_BYTES = 46_080;

/** Antigravity 读 skill 时一次最多读这么多行 */
const ANTIGRAVITY_SKILL_MAX_LINES = 800;

/** Antigravity 建议 description 不超过这么多个字符 */
const ANTIGRAVITY_DESCRIPTION_MAX = 1024;

/** 列出删掉了的"用户点了卡片"说法, 按模板的语言取 */
function clickedCardWords(language: Language): string[] {
  switch (language) {
    case "en":
      return ["user clicked the card"];
    case "zh-CN":
      return ["用户点了卡片"];
  }
}

/** 列出 cairn-guide 引用的 cairn 输出原文, 取自同一种语言的翻译资源 */
function quotedOutputs(language: Language): string[] {
  const tr = fixedT(language);
  const needsTerminal = tr("card.editNeedsTerminal").replace("card edit", "...");
  const pick = tr("card.pickNeedsTarget");
  switch (language) {
    case "en":
      return [
        needsTerminal,
        tr("common.permission.denied", { command: "<command>" }),
        tr("config.forAgents"),
        `... ${pick.slice(pick.indexOf("without a terminal"))}`,
      ];
    case "zh-CN":
      return [
        needsTerminal,
        tr("common.permission.denied", { command: "<命令>" }),
        tr("config.forAgents"),
        `${pick.slice(0, pick.indexOf(" card pick"))} ...`,
      ];
  }
}

/** 几版一字不差的 references */
const SHARED = [
  "skills/cairn-guide/references/acceptance.md",
  "skills/cairn-guide/references/checking.md",
  "skills/cairn-guide/references/define-version.md",
  "skills/cairn-guide/references/edit-commands.md",
  "skills/cairn-guide/references/grilling.md",
  "skills/cairn-guide/references/merge-version.md",
  "skills/cairn-guide/references/revert.md",
  "skills/cairn-guide/references/small-deviation.md",
  "skills/cairn-implement/references/peer-constant.md",
  "skills/cairn-plan/references/reuse-check.md",
];

describe("skill templates", () => {
  it("has only the en and zh-CN sets, each with every agent", () => {
    const root = fileURLToPath(new URL("../src/templates/", import.meta.url));
    expect(readdirSync(root).sort()).toEqual(["en", "zh-CN"]);
    for (const language of LANGUAGES) {
      expect(readdirSync(join(root, language)).sort()).toEqual(AGENTS);
    }
  });

  it("has the same files in both languages", () => {
    for (const agent of AGENTS) {
      expect(files(dir("en", agent))).toEqual(files(dir("zh-CN", agent)));
    }
  });

  it("points templateDir at the language and agent asked for", () => {
    for (const language of LANGUAGES) {
      for (const agent of ["claude", "agents"] as const) {
        expect(fileURLToPath(templateDir(agent, language))).toBe(dir(language, agent));
      }
    }
  });

  for (const language of LANGUAGES) {
    it(`${language}: has the same files for every agent`, () => {
      for (const agent of AGENTS) {
        expect(files(dir(language, agent)), agent).toEqual(files(dir(language, "claude")));
      }
      expect(files(dir(language, "claude"))).toEqual(
        expect.arrayContaining(["guide.md", ...SKILLS.map((name) => `skills/${name}/SKILL.md`)]),
      );
    });

    it(`${language}: keeps the shared references identical for every agent`, () => {
      for (const agent of AGENTS) {
        for (const path of SHARED) {
          expect(read(language, agent, path), `${agent}/${path}`).toBe(
            read(language, "claude", path),
          );
        }
      }
    });

    it(`${language}: has no Claude Code wording in agents/`, () => {
      expect(hits(dir(language, "agents"), claudeCodeWords(language))).toEqual([]);
    });

    it(`${language}: has no "user clicked the card" wording for any agent`, () => {
      const words = clickedCardWords(language);
      for (const agent of AGENTS) {
        expect(hits(dir(language, agent), words), agent).toEqual([]);
      }
    });

    it(`${language}: writes every skill description as a plain YAML value`, () => {
      // 没加引号的值里有 ": " 或 " #", 按 YAML 读会报错或被截断
      for (const agent of AGENTS) {
        for (const name of SKILLS) {
          const path = `skills/${name}/SKILL.md`;
          const line = read(language, agent, path).split("\n")[2] ?? "";
          expect(line, `${agent}/${path}`).toMatch(/^description: \S/);
          const value = line.slice("description: ".length);
          expect(value, `${agent}/${path}`).not.toMatch(/: | #/);
        }
      }
    });

    it(`${language}: quotes cairn output in its own language in cairn-guide`, () => {
      for (const agent of AGENTS) {
        const text = read(language, agent, "skills/cairn-guide/SKILL.md");
        // 一条一行: "- `<输出原文>`" 后面接冒号和怎么办
        const lines = text.split("\n").filter((line) => line.startsWith("- `"));
        for (const quote of quotedOutputs(language)) {
          expect(lines.map((line) => line.slice(3, line.indexOf("`", 3)))).toContain(quote);
        }
      }
    });
  }

  for (const language of LANGUAGES) {
    it(`${language}: has no Claude Code wording in codex/`, () => {
      expect(hits(dir(language, "codex"), NOT_IN_CODEX)).toEqual([]);
    });

    it(`${language}: lists every skill in the codex guide as $<name>`, () => {
      const lines = read(language, "codex", "guide.md").split("\n");
      for (const name of SKILLS.filter((item) => item !== "cairn-guide")) {
        expect(
          lines.filter((line) => line.startsWith(`- \`$${name} <`)),
          name,
        ).toHaveLength(1);
      }
    });

    it(`${language}: starts the codex verifier without the parent history`, () => {
      const lines = read(language, "codex", "skills/cairn-plan/references/dispatch.md").split("\n");
      expect(
        lines.filter(
          (line) => line.includes("`cairn-verify`") && line.includes('`fork_turns: "none"`'),
        ),
      ).toHaveLength(1);
    });
  }

  for (const language of LANGUAGES) {
    it(`${language}: has no Claude Code wording in dsh/`, () => {
      expect(hits(dir(language, "dsh"), NOT_IN_DSH)).toEqual([]);
    });

    it(`${language}: keeps every dsh skill description within ${DSH_DESCRIPTION_MAX} characters`, () => {
      for (const name of SKILLS) {
        const line = read(language, "dsh", `skills/${name}/SKILL.md`).split("\n")[2] ?? "";
        const { length } = line.slice("description: ".length);
        expect(length, name).toBeLessThanOrEqual(DSH_DESCRIPTION_MAX);
      }
    });
  }

  for (const language of LANGUAGES) {
    it(`${language}: has no Claude Code or dsh wording in antigravity/`, () => {
      expect(hits(dir(language, "antigravity"), NOT_IN_ANTIGRAVITY)).toEqual([]);
    });

    it(`${language}: keeps every antigravity SKILL.md within one read`, () => {
      for (const name of SKILLS) {
        const text = read(language, "antigravity", `skills/${name}/SKILL.md`);
        expect(Buffer.byteLength(text), name).toBeLessThanOrEqual(ANTIGRAVITY_SKILL_MAX_BYTES);
        expect(count(text, "\n"), name).toBeLessThanOrEqual(ANTIGRAVITY_SKILL_MAX_LINES);
      }
    });

    it(`${language}: keeps every antigravity skill description within ${ANTIGRAVITY_DESCRIPTION_MAX} characters`, () => {
      for (const name of SKILLS) {
        const line = read(language, "antigravity", `skills/${name}/SKILL.md`).split("\n")[2] ?? "";
        const { length } = line.slice("description: ".length);
        expect(length, name).toBeLessThanOrEqual(ANTIGRAVITY_DESCRIPTION_MAX);
      }
    });
  }

  for (const agent of ["antigravity", "codex", "dsh"] as const) {
    it(`zh-CN: has no session in ${agent}/`, () => {
      // grilling.md 是几版共用的英文原文
      expect(hits(dir("zh-CN", agent), ["session"])).toEqual([
        "skills/cairn-guide/references/grilling.md: session",
      ]);
    });
  }

  for (const agent of AGENTS) {
    it(`en: has no Chinese characters in ${agent}/`, () => {
      const found = files(dir("en", agent)).flatMap((path) =>
        read("en", agent, path)
          .split("\n")
          .map((line, index) => `${path}:${index + 1}: ${line}`)
          .filter((line) => CHINESE.test(line)),
      );
      expect(found).toEqual([]);
    });

    it(`en: writes discussion.md wherever zh-CN writes 讨论.md in ${agent}/`, () => {
      const counts = (language: Language, word: string) =>
        Object.fromEntries(
          files(dir(language, agent)).map((path) => [
            path,
            count(read(language, agent, path), word),
          ]),
        );
      expect(counts("en", "discussion.md")).toEqual(counts("zh-CN", "讨论.md"));
    });
  }
});
