import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { initI18n, type Language, t } from "../src/utils/i18n.ts";
import { cairnInHome, cairnInSubprocess } from "./utils/cli.ts";
import { type FakeProject, fakeInit, recordPlatform } from "./utils/fake-init.ts";
import { errorLine, successLine } from "./utils/result.ts";

// project、config、skill、lint 的文字在两种输出语言下: 真命令跑在临时 HOME 里, 全局 configure.json 先写好语言, 整句比对
// 测试进程的输出语言跟着切, 同一份预期中文、英文各比一次
// init 的提问和结果在 init.test.ts 的伪终端用例里, config 看板在 config-board.test.ts

/** 建一个临时 HOME, 全局 configure.json 写成这种输出语言 */
function homeIn(language: Language): string {
  const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  mkdirSync(join(home, ".cairn_data"));
  writeFileSync(join(home, ".cairn_data", "configure.json"), JSON.stringify({ language }));
  return home;
}

describe.each([{ language: "zh-CN" as const }, { language: "en" as const }])(
  "project, config, skill and lint text when the output language is $language",
  ({ language }) => {
    let fakeProject: FakeProject;
    let root: string;
    let home: string;

    beforeEach(() => {
      fakeProject = fakeInit({ title: "shop", description: "卖陶器的小网店" });
      root = fakeProject.root;
      home = homeIn(language);
      initI18n(language);
    });

    afterEach(() => {
      initI18n("en");
      fakeProject.cleanup();
      rmSync(home, { recursive: true, force: true });
    });

    const run = (...args: string[]) => cairnInHome(home, {}, root, ...args);

    it("project show: the section name and the empty hint", async () => {
      // 没有终端时段名下的横线是 80 个 -
      expect((await run("project", "show")).stdout).toBe(
        [
          "shop",
          "卖陶器的小网店",
          "",
          t("project.show.productDocs"),
          "-".repeat(80),
          t("project.show.noMaterials"),
          "",
        ].join("\n"),
      );
    });

    it("project set: the result line and the three refusals", async () => {
      expect((await run("project", "set", "-n", "陶器店")).stdout).toBe(
        `${successLine(t("common.updated", { subject: t("project.subject"), changes: "title → 陶器店" }))}\n`,
      );
      expect([
        (await run("project", "set")).stderr,
        (await run("project", "set", "-n", " ")).stderr,
        (await run("project", "set", "-d", "")).stderr,
      ]).toEqual([
        `${errorLine(t("project.setNeedsChange"))}\n`,
        `${errorLine(t("project.emptyTitle"))}\n`,
        `${errorLine(t("project.emptyDescription"))}\n`,
      ]);
    });

    it("lint: the heading and the three results", async () => {
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { type: "story", title: "过期提醒" });
      createCard(db, root, { type: "story", title: "扫码" });
      db.close();
      const file = join(root, ".cairn", "cards", "C2", "card.json");
      writeFileSync(file, '{"title":1}');
      const r = await run("lint", "C1", "C2", "C9");
      expect(r.status).toBe(1);
      expect(r.stdout).toBe(
        [
          t("common.resultHeading"),
          "",
          `| C1 (${t("common.lint.result.ok")})`,
          `| C2 (${t("common.lint.result.failed")})`,
          `│   ${file}`,
          `│   title: ${t("common.json.shouldBe", { type: t("common.json.type.string") })}`,
          `| C9 (${t("common.lint.result.notFound")})`,
          "",
        ].join("\n"),
      );
    });

    it("skill sync: no platform, and already up to date", async () => {
      expect((await run("skill", "sync")).stdout).toBe(`${t("skill.noPlatform")}\n`);
      recordPlatform(home, "claude");
      // 项目没设项目语言: 和输出语言的模板比
      const templates = fileURLToPath(
        new URL(`../src/templates/${language}/claude/`, import.meta.url),
      );
      cpSync(join(templates, "skills"), join(root, ".claude", "skills"), { recursive: true });
      writeFileSync(join(root, "CLAUDE.md"), readFileSync(join(templates, "guide.md"), "utf8"));
      expect((await run("skill", "sync")).stdout).toBe(`${t("skill.upToDate", { root })}\n`);
    });

    it("skill sync: the tree and the question", () => {
      recordPlatform(home, "agents");
      const lines = cairnInSubprocess(home, {}, root, "skill", "sync").stdout.split("\n");
      const add = t("skill.action.add");
      expect(lines.slice(0, 31)).toEqual([
        root,
        "├─ .agents/skills/",
        "│  ├─ cairn-guide",
        `│  │  ├─ SKILL.md (${add})`,
        `│  │  ├─ references/acceptance.md (${add})`,
        `│  │  ├─ references/checking.md (${add})`,
        `│  │  ├─ references/define-version.md (${add})`,
        `│  │  ├─ references/edit-commands.md (${add})`,
        `│  │  ├─ references/grilling.md (${add})`,
        `│  │  ├─ references/merge-version.md (${add})`,
        `│  │  ├─ references/revert.md (${add})`,
        `│  │  └─ references/small-deviation.md (${add})`,
        "│  ├─ cairn-refine",
        `│  │  └─ SKILL.md (${add})`,
        "│  ├─ cairn-spike",
        `│  │  └─ SKILL.md (${add})`,
        "│  ├─ cairn-plan",
        `│  │  ├─ SKILL.md (${add})`,
        `│  │  ├─ references/dispatch.md (${add})`,
        `│  │  └─ references/reuse-check.md (${add})`,
        "│  ├─ cairn-dispatch",
        `│  │  └─ SKILL.md (${add})`,
        "│  ├─ cairn-implement",
        `│  │  ├─ SKILL.md (${add})`,
        `│  │  └─ references/peer-constant.md (${add})`,
        "│  ├─ cairn-verify",
        `│  │  └─ SKILL.md (${add})`,
        "│  └─ cairn-version-check",
        `│     └─ SKILL.md (${add})`,
        "└─ AGENTS.md",
        `   └─ ## cairn (${add})`,
      ]);
      // 没有终端: 打出提问就退出
      expect(lines.slice(-4)).toEqual([
        `◆  ${t("skill.question")}`,
        `│  ● ${t("common.yes")} / ○ ${t("common.no")}`,
        "└",
        "",
      ]);
    });

    it("config: the help and the refusals before the board", async () => {
      expect((await run("config", "--help")).stdout.split("\n")[2]).toBe(
        t("config.help.description"),
      );
      // 没有终端时拒绝; agent 跑时拒绝
      expect((await run("config")).stderr).toBe(`${errorLine(t("config.needsTerminal"))}\n`);
      expect((await cairnInHome(home, { AI_AGENT: "test-agent" }, root, "config")).stderr).toBe(
        `${errorLine(t("config.forAgents"))}\n`,
      );
    });

    it("init: the help and the refusal before asking", async () => {
      // commander 按 80 列折行, 折行处换回空格再整句比
      expect((await run("init", "--help")).stdout.split("\n\n")[1].replaceAll("\n", " ")).toBe(
        t("init.help.description"),
      );
      expect((await run("init")).stderr).toBe(`${errorLine(t("init.needsTerminal"))}\n`);
    });
  },
);
