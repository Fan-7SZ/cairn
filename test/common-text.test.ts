import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { settings } from "@clack/prompts";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildProgram } from "../src/cli/program.ts";
import { createCard } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { currentLanguage, fixedT, initI18n, type Language, t } from "../src/utils/i18n.ts";
import { parseError } from "./utils/captured.ts";
import { cairnInHome, cairnInSubprocess } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { failed, ok } from "./utils/result.ts";

// 几个业务共用的文字在两种输出语言下: 真命令跑在临时 HOME 里, 全局 configure.json 先写好语言, 整句比对
// 测试进程的输出语言跟着切, 同一份预期中文、英文各比一次

/** 建一个临时 HOME, 全局 configure.json 写成这种输出语言 */
function homeIn(language: Language): string {
  const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  mkdirSync(join(home, ".cairn_data"));
  writeFileSync(join(home, ".cairn_data", "configure.json"), JSON.stringify({ language }));
  return home;
}

describe.each([{ language: "zh-CN" as const }, { language: "en" as const }])(
  "shared text when the output language is $language",
  ({ language }) => {
    let fakeProject: FakeProject;
    let root: string;
    let home: string;

    beforeEach(() => {
      fakeProject = fakeInit();
      root = fakeProject.root;
      home = homeIn(language);
      initI18n(language);
    });

    afterEach(() => {
      initI18n("en");
      fakeProject.cleanup();
      rmSync(home, { recursive: true, force: true });
    });

    it("reports a bad JSON file: the Error badge, the file line, one line per problem", async () => {
      const file = cairnPaths(root).project;
      writeFileSync(
        file,
        JSON.stringify({ id: "0123abcd", description: "x", materials: [{ source: "a" }, 1] }),
      );
      expect(await cairnInHome(home, {}, root, "project", "show")).toEqual(
        failed(
          [
            t("common.invalidFile", { file }),
            `title: ${t("common.json.required")}`,
            `materials ${t("common.json.item", { number: 2 })}: ${t("common.json.invalidMaterial")}`,
          ].join("\n"),
        ),
      );
    });

    it("prints the empty hint of a list command", async () => {
      expect(await cairnInHome(home, {}, root, "project", "material", "ls")).toEqual(
        ok(`${t("common.material.empty", { command: "project material add" })}\n`),
      );
    });

    it("refuses with the sentence that names the next command", async () => {
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { type: "story", title: "x", state: "pool" });
      db.close();
      expect(await cairnInHome(home, {}, root, "card", "rm", "C1")).toEqual(
        failed(t("common.refusal.useCardDrop", { card: "C1", state: "pool" })),
      );
    });

    it("refuses an agent running a deny command", async () => {
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { type: "story", title: "x", state: "pool" });
      db.close();
      expect(
        await cairnInHome(home, { AI_AGENT: "test-agent" }, root, "card", "done", "C1", "-m", "x"),
      ).toEqual(failed(t("common.permission.denied", { command: "card done" })));
    });

    it("sets the messages clack prints on its own", () => {
      // buildProgram 自己切语言, 预期点明是哪种
      const text = fixedT(language);
      buildProgram(home);
      expect(settings.messages).toEqual({
        cancel: text("common.clack.cancel"),
        error: text("common.clack.error"),
      });
    });

    it("leaves the help text and the argument errors of commander in English", async () => {
      const help = await cairnInHome(home, { PAGER: "cat" }, root, "--help");
      expect(help.status).toBe(0);
      // 只比 commander 自带的几行和程序总描述, 各命令的说明归各业务的测试
      expect(help.stdout.split("\n").slice(0, 9)).toEqual([
        "Usage: cairn [options] [command]",
        "",
        t("common.program.description"),
        "",
        "Options:",
        "  -V, --version   output the version number",
        "  -h, --help      display help for command",
        "",
        "Commands:",
      ]);
      expect(help.stdout).toContain("\n  help [command]  display help for command\n");
      expect(await cairnInHome(home, {}, root, "card", "show")).toEqual({
        stdout: "",
        stderr: "error: missing required argument 'card'\n",
        status: 1,
      });
    });

    describe("prompt cancelled with Ctrl+C", () => {
      let term: PtyTerminal;

      beforeEach(() => {
        term = openPty(100, 24, { HOME: home });
      });

      afterEach(() => {
        term.dispose();
      });

      it("prints the cancel line and exits 1", async () => {
        term.run(root, "pool", "add");
        await term.waitFor(t("pool.titleQuestion"));
        await term.press("\x03");
        expect(await term.exited()).toBe(1);
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          "│",
          `■  ${t("pool.titleQuestion")}`,
          "│",
          `└  ${t("common.prompt.cancelled")}`,
        ]);
      });
    });
  },
);

describe("a command in another output language than the test", () => {
  let fakeProject: FakeProject;
  let home: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    home = homeIn("zh-CN");
  });

  afterEach(() => {
    initI18n("en");
    fakeProject.cleanup();
    rmSync(home, { recursive: true, force: true });
  });

  // cairnInHome 在测试进程里跑, 跑完要把翻译和 clack 的文字还原; 不还原时命令用错语言, 预期里的 t 跟着错, 测试照样绿
  it("leaves the language of the test process and the messages of clack as they were", async () => {
    const zh = fixedT("zh-CN");
    const en = fixedT("en");
    expect(await cairnInHome(home, {}, fakeProject.root, "pool", "ls")).toEqual(
      ok(`${zh("pool.empty")}\n`),
    );
    expect(currentLanguage()).toBe("en");
    expect(settings.messages).toEqual({
      cancel: en("common.clack.cancel"),
      error: en("common.clack.error"),
    });
  });
});

describe("output language that cannot be read", () => {
  let fakeProject: FakeProject;
  let home: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    home = homeIn("en");
  });

  afterEach(() => {
    fakeProject.cleanup();
    rmSync(home, { recursive: true, force: true });
  });

  /** 文件里只有一个 { 时的报错 */
  const brokenFile = (file: string) =>
    failed(
      `${t("common.invalidFile", { file })}\n${t("common.json.invalidJson", { message: parseError("{") })}`,
    );

  it("reports a bad global configure.json in the terminal language: Chinese when LANG is zh", () => {
    const file = join(home, ".cairn_data", "configure.json");
    writeFileSync(file, "{");
    const run = cairnInSubprocess(home, { LANG: "zh_CN.UTF-8" }, fakeProject.root, "pool", "ls");
    initI18n("zh-CN");
    try {
      expect(run).toEqual(brokenFile(file));
    } finally {
      initI18n("en");
    }
  });

  it("reports a bad global configure.json in English when there is no LANG", () => {
    const file = join(home, ".cairn_data", "configure.json");
    writeFileSync(file, "{");
    // test/setup.ts 去掉了 LC_ALL、LC_MESSAGES; 值是 undefined 的变量子进程里没有
    const run = cairnInSubprocess(home, { LANG: undefined }, fakeProject.root, "pool", "ls");
    expect(run).toEqual(brokenFile(file));
  });
});
