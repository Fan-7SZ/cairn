import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeSettings } from "../src/services/config.ts";
import { commitRelease, createNewVersion } from "../src/services/versions.ts";
import { createCard } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { fixedT, initI18n, type Language, t } from "../src/utils/i18n.ts";
import { cairnInHome, cairnInSubprocess } from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit, recordPlatform } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { successLine } from "./utils/result.ts";

// 项目语言: 写进项目的文件按项目语言, 和输出语言分开; 没设时按输出语言, 读时不写进去
// 交接单用真命令 task add 跑在临时 HOME 里; release.md 的 version release 要交互终端, 在进程内调 commitRelease;
// config 看板接 skill sync 的流程用伪终端跑真的 cairn config
// 终端上的话用 t, 测试进程的输出语言跟着 languages 切; 写进项目的文件用 fixedT 点明语言

const en = fixedT("en");
const zh = fixedT("zh-CN");

/** 拼出交接单模板的四个段标题 */
const handoff = (text: typeof en) =>
  [
    `## ${text("task.handoff.scope")}`,
    "",
    `## ${text("task.handoff.whatToDo")}`,
    "",
    `## ${text("task.handoff.verification")}`,
    "",
    `## ${text("task.handoff.constraints")}`,
    "",
  ].join("\n");
const HANDOFF_EN = handoff(en);
const HANDOFF_ZH = handoff(zh);

describe("project language", () => {
  let fakeProject: FakeProject;
  let root: string;
  let home: string;
  let projectFile: string;
  let globalFile: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    home = join(fakeProject.base, "home");
    mkdirSync(join(home, ".cairn_data", FAKE_ID), { recursive: true });
    projectFile = join(home, ".cairn_data", FAKE_ID, "configure.json");
    globalFile = join(home, ".cairn_data", "configure.json");
  });

  afterEach(() => {
    initI18n("en");
    fakeProject.cleanup();
  });

  /** 写好输出语言 (测试进程跟着切) 和项目语言; 项目语言给 undefined 是老项目 (项目的 configure.json 没有 language) */
  function languages(output: Language, project: Language | undefined): void {
    initI18n(output);
    writeFileSync(globalFile, JSON.stringify({ language: output }));
    writeFileSync(projectFile, JSON.stringify(project === undefined ? {} : { language: project }));
  }

  describe("handoff.md", () => {
    beforeEach(() => {
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { type: "story", title: "过期提醒" });
      db.prepare("UPDATE cards SET state = 'discussing' WHERE id = 'C1'").run();
      db.close();
    });

    /** task add 一个 Task, 返回它的 handoff.md */
    async function add(title: string, id: string): Promise<string> {
      const r = await cairnInHome(home, {}, root, "task", "add", "C1", title);
      expect(r.status).toBe(0);
      return readFileSync(taskPaths(root, "C1", id).handoff, "utf8");
    }

    it("writes the four headings in the project language, not the output language", async () => {
      languages("zh-CN", "en");
      const r = await cairnInHome(home, {}, root, "task", "add", "C1", "推送时间");
      // 终端上是输出语言
      expect(r.stdout.split("\n")[0]).toBe(successLine(t("task.added", { id: "T1", card: "C1" })));
      expect(readFileSync(taskPaths(root, "C1", "T1").handoff, "utf8")).toBe(
        `# T1 推送时间\n\n${HANDOFF_EN}`,
      );
      languages("en", "zh-CN");
      expect(await add("点开跳转", "T2")).toBe(`# T2 点开跳转\n\n${HANDOFF_ZH}`);
    });

    it("follows the output language in an old project and leaves its configure.json without a language", async () => {
      languages("zh-CN", undefined);
      expect(await add("推送时间", "T1")).toBe(`# T1 推送时间\n\n${HANDOFF_ZH}`);
      expect(readFileSync(projectFile, "utf8")).toBe("{}");
      languages("en", undefined);
      expect(await add("点开跳转", "T2")).toBe(`# T2 点开跳转\n\n${HANDOFF_EN}`);
      expect(readFileSync(projectFile, "utf8")).toBe("{}");
    });

    it("leaves an existing handoff.md as it was after the project language changes", async () => {
      languages("en", "zh-CN");
      const first = await add("推送时间", "T1");
      changeSettings(home, FAKE_ID, { levels: {}, languages: { project: "en" } });
      expect(await add("点开跳转", "T2")).toBe(`# T2 点开跳转\n\n${HANDOFF_EN}`);
      expect(readFileSync(taskPaths(root, "C1", "T1").handoff, "utf8")).toBe(first);
      expect(first).toBe(`# T1 推送时间\n\n${HANDOFF_ZH}`);
    });
  });

  describe("release.md", () => {
    /** 建好 V1、V2, 每个版本一张完成的技术债 */
    beforeEach(() => {
      const db = openDb(cairnPaths(root).db);
      createNewVersion({ db, root, home }, "y", "首版");
      createNewVersion({ db, root, home }, "y", "第二版");
      createCard(db, root, { type: "debt", title: "滚动卡顿" });
      createCard(db, root, { type: "debt", title: "列表虚拟化" });
      db.prepare("UPDATE cards SET version = 'V1', state = 'done' WHERE id = 'C1'").run();
      db.prepare("UPDATE cards SET version = 'V2', state = 'done' WHERE id = 'C2'").run();
      db.close();
    });

    /** 输出语言设成 output (进程内的翻译和全局文件都设), 把版本发布成 number, 返回它的 release.md */
    function release(id: string, number: string, output: Language): string {
      initI18n(output);
      const db = openDb(cairnPaths(root).db);
      try {
        const prep = { id, type: "y" as const, base: "0.0.0", number, first: false };
        commitRelease({ db, root, home }, prep, { message: "滚动更顺了" });
      } finally {
        db.close();
      }
      return readFileSync(versionPaths(root, id).release, "utf8");
    }

    it("names the sections in the project language, whatever the output language", () => {
      languages("zh-CN", "en");
      expect(release("V1", "0.1.0", "zh-CN")).toBe(
        `# 0.1.0\n\n首版\n\n## ${en("card.type.debt")}\n\n- C1 滚动卡顿\n`,
      );
      languages("en", "zh-CN");
      expect(release("V2", "0.2.0", "en")).toBe(
        `# 0.2.0\n\n第二版\n\n## ${zh("card.type.debt")}\n\n- C2 列表虚拟化\n`,
      );
    });

    it("follows the output language in an old project", () => {
      languages("zh-CN", undefined);
      expect(release("V1", "0.1.0", "zh-CN")).toBe(
        `# 0.1.0\n\n首版\n\n## ${zh("card.type.debt")}\n\n- C1 滚动卡顿\n`,
      );
      expect(readFileSync(projectFile, "utf8")).toBe("{}");
    });

    it("leaves an existing release.md as it was after the project language changes", () => {
      languages("en", "zh-CN");
      const first = release("V1", "0.1.0", "en");
      changeSettings(home, FAKE_ID, { levels: {}, languages: { project: "en" } });
      expect(release("V2", "0.2.0", "en")).toBe(
        `# 0.2.0\n\n第二版\n\n## ${en("card.type.debt")}\n\n- C2 列表虚拟化\n`,
      );
      expect(readFileSync(versionPaths(root, "V1").release, "utf8")).toBe(first);
      expect(first).toBe(`# 0.1.0\n\n首版\n\n## ${zh("card.type.debt")}\n\n- C1 滚动卡顿\n`);
    });
  });

  describe("cairn config in a real terminal", () => {
    let term: PtyTerminal;

    const LEFT = "\x1b[D";
    const DOWN = "\x1b[B";
    const ENTER = "\r";

    /** 中文 skill 模板目录下的一个路径 */
    const zhTemplate = (path: string) =>
      fileURLToPath(new URL(`../src/templates/zh-CN/claude/${path}`, import.meta.url));

    beforeEach(() => {
      term = openPty(100, 40, { HOME: home });
    });

    afterEach(() => {
      term.dispose();
    });

    /** 普通屏上去掉空行剩下的 (看板画在备用屏, 退出后只剩打出来的) */
    const printed = () => term.buffer().filter((line) => line !== "");

    /** 开看板, 按一串键 (一个空格改一处), 停在 Apply 那一问时再按 Enter 选 Yes */
    async function apply(...keys: string[]): Promise<void> {
      term.run(root, "config");
      await term.waitFor(t("config.board.title"));
      for (const key of keys) await term.press(key);
      await term.press(ENTER);
      const count = keys.filter((key) => key === " ").length;
      await term.waitFor(t("config.board.apply", { count }));
      await term.press(ENTER);
    }

    it("changing only the output language writes the global file, prints in the new language, no skill sync", async () => {
      languages("en", undefined);
      // general 组是最后一组, ← 一下就到; 三行依次是平台、项目语言、输出语言
      await apply(LEFT, DOWN, DOWN, " ");
      expect(await term.exited()).toBe(0);
      // 写盘之后按新的输出语言打
      initI18n("zh-CN");
      expect(printed()).toEqual([
        `${t("config.language.output")}: English → 简体中文`,
        successLine(t("config.saved", { file: globalFile })),
      ]);
      expect(readFileSync(globalFile, "utf8")).toBe('{\n  "language": "zh-CN"\n}\n');
      expect(readFileSync(projectFile, "utf8")).toBe("{}");
      expect(existsSync(join(root, "CLAUDE.md"))).toBe(false);
    });

    it("an old project opened and closed with Enter gets no language", async () => {
      languages("en", undefined);
      term.run(root, "config");
      await term.waitFor(t("config.board.title"));
      await term.press(LEFT);
      // 输出语言那一行, 只有它带这段说明
      await term.waitFor(`English  ${t("config.board.global")}`);
      await term.press(ENTER);
      expect(await term.exited()).toBe(0);
      expect(printed()).toEqual([]);
      expect(readFileSync(projectFile, "utf8")).toBe("{}");
      expect(readFileSync(globalFile, "utf8")).toBe('{"language":"en"}');
    });

    it("levels and languages go in one confirmation and one write", async () => {
      languages("en", undefined);
      // project 组第一条 project set: allow → ask; 再改项目语言
      await apply(" ", LEFT, DOWN, " ");
      // 没选过平台: 照 skill sync 只提示一行
      expect(await term.exited()).toBe(0);
      expect(printed()).toEqual([
        "project set: allow → ask",
        `${t("config.language.project")}: English → 简体中文`,
        successLine(t("config.saved", { file: projectFile })),
        t("skill.noPlatform"),
      ]);
      expect(readFileSync(projectFile, "utf8")).toBe(
        '{\n  "language": "zh-CN",\n  "commands": {\n    "project set": "ask"\n  }\n}\n',
      );
      expect(readFileSync(globalFile, "utf8")).toBe('{"language":"en"}');
    });

    describe("changing the project language goes on to skill sync", () => {
      /** 装好中文的 skill 和 CLAUDE.md, 再把 cairn-plan 和 cairn 一节改旧 */
      beforeEach(() => {
        languages("en", "en");
        recordPlatform(home, "claude");
        cpSync(zhTemplate("skills"), join(root, ".claude", "skills"), { recursive: true });
        writeFileSync(join(root, ".claude", "skills", "cairn-plan", "SKILL.md"), "old\n");
        writeFileSync(
          join(root, "CLAUDE.md"),
          "# mine\n\n<!-- cairn:start -->\n## cairn\n\nold\n<!-- cairn:end -->\n",
        );
      });

      /** 改项目语言、Apply 之后打出的: 改动、Saved, 接着是 skill sync 的树和提问 */
      async function changeProjectLanguage(): Promise<void> {
        await apply(LEFT, DOWN, " ");
        await term.waitFor(t("skill.question"));
        expect(printed().slice(0, 8)).toEqual([
          `${t("config.language.project")}: English → 简体中文`,
          successLine(t("config.saved", { file: projectFile })),
          root,
          "├─ .claude/skills/",
          "│  └─ cairn-plan",
          `│     └─ SKILL.md (${t("skill.action.update")})`,
          "└─ CLAUDE.md",
          `   └─ ## cairn (${t("skill.action.update")})`,
        ]);
      }

      it("Yes writes the templates of the new language", async () => {
        await changeProjectLanguage();
        await term.press(ENTER);
        expect(await term.exited()).toBe(0);
        expect(printed().at(-1)).toBe(successLine(t("skill.synced", { count: 2 })));
        expect(
          readFileSync(join(root, ".claude", "skills", "cairn-plan", "SKILL.md"), "utf8"),
        ).toBe(readFileSync(zhTemplate("skills/cairn-plan/SKILL.md"), "utf8"));
        expect(readFileSync(join(root, "CLAUDE.md"), "utf8")).toBe(
          `# mine\n\n${readFileSync(zhTemplate("guide.md"), "utf8")}`,
        );
        expect(JSON.parse(readFileSync(projectFile, "utf8"))).toEqual({
          language: "zh-CN",
          platform: "claude",
        });
      });

      it("No changes nothing but the project language; skill sync lists the same again later", async () => {
        await changeProjectLanguage();
        await term.press("n");
        expect(await term.exited()).toBe(0);
        expect(
          readFileSync(join(root, ".claude", "skills", "cairn-plan", "SKILL.md"), "utf8"),
        ).toBe("old\n");
        expect(readFileSync(join(root, "CLAUDE.md"), "utf8")).toBe(
          "# mine\n\n<!-- cairn:start -->\n## cairn\n\nold\n<!-- cairn:end -->\n",
        );
        expect(JSON.parse(readFileSync(projectFile, "utf8"))).toEqual({
          language: "zh-CN",
          platform: "claude",
        });
        // 没有终端: 打出树和提问就退出, 什么都不写
        const again = cairnInSubprocess(home, {}, root, "skill", "sync");
        expect(again.stdout.split("\n").slice(0, 6)).toEqual([
          root,
          "├─ .claude/skills/",
          "│  └─ cairn-plan",
          `│     └─ SKILL.md (${t("skill.action.update")})`,
          "└─ CLAUDE.md",
          `   └─ ## cairn (${t("skill.action.update")})`,
        ]);
        expect(
          readFileSync(join(root, ".claude", "skills", "cairn-plan", "SKILL.md"), "utf8"),
        ).toBe("old\n");
      });

      it("prints the rest in the new output language when both languages change", async () => {
        await apply(LEFT, DOWN, " ", DOWN, " ");
        // 写盘之后按新的输出语言打
        initI18n("zh-CN");
        await term.waitFor(t("skill.question"));
        expect(printed()).toEqual([
          `${t("config.language.project")}: English → 简体中文`,
          `${t("config.language.output")}: English → 简体中文`,
          successLine(t("config.saved", { file: projectFile })),
          successLine(t("config.saved", { file: globalFile })),
          root,
          "├─ .claude/skills/",
          "│  └─ cairn-plan",
          `│     └─ SKILL.md (${t("skill.action.update")})`,
          "└─ CLAUDE.md",
          `   └─ ## cairn (${t("skill.action.update")})`,
          "│",
          `◆  ${t("skill.question")}`,
          `│  ● ${t("common.yes")} / ○ ${t("common.no")}`,
          "└",
        ]);
        await term.press(ENTER);
        expect(await term.exited()).toBe(0);
        expect(printed().at(-1)).toBe(successLine(t("skill.synced", { count: 2 })));
      });
    });
  });
});
