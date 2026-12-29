import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { languageFromEnv } from "../src/domain/language.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { cairnInHome } from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { failed, ok } from "./utils/result.ts";

// 输出语言: 按环境变量判断的纯函数, 和真命令在没有全局 configure.json 时写进去的值

describe("languageFromEnv", () => {
  it("takes LC_ALL before LC_MESSAGES before LANG", () => {
    expect(
      languageFromEnv({ LC_ALL: "zh_CN.UTF-8", LC_MESSAGES: "en_US.UTF-8", LANG: "en_US.UTF-8" }),
    ).toBe("zh-CN");
    expect(languageFromEnv({ LC_ALL: "en_US.UTF-8", LC_MESSAGES: "zh_CN.UTF-8" })).toBe("en");
    expect(languageFromEnv({ LC_MESSAGES: "zh_CN.UTF-8", LANG: "en_US.UTF-8" })).toBe("zh-CN");
    expect(languageFromEnv({ LC_MESSAGES: "en_US.UTF-8", LANG: "zh_CN.UTF-8" })).toBe("en");
    expect(languageFromEnv({ LANG: "zh_CN.UTF-8" })).toBe("zh-CN");
  });

  it("reads every locale starting with zh as zh-CN", () => {
    expect(languageFromEnv({ LANG: "zh_CN.UTF-8" })).toBe("zh-CN");
    expect(languageFromEnv({ LANG: "zh_TW" })).toBe("zh-CN");
    expect(languageFromEnv({ LANG: "zh" })).toBe("zh-CN");
  });

  it("reads anything else, and nothing at all, as en", () => {
    expect(languageFromEnv({ LANG: "en_US" })).toBe("en");
    expect(languageFromEnv({ LANG: "C" })).toBe("en");
    expect(languageFromEnv({ LANG: "fr_FR.UTF-8" })).toBe("en");
    expect(languageFromEnv({})).toBe("en");
  });

  it("skips empty strings as if they were not set", () => {
    expect(languageFromEnv({ LC_ALL: "", LC_MESSAGES: "", LANG: "zh_CN.UTF-8" })).toBe("zh-CN");
    expect(languageFromEnv({ LC_ALL: "", LANG: "" })).toBe("en");
  });
});

describe("output language on a real command", () => {
  let fakeProject: FakeProject;
  let home: string;
  let file: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    home = join(fakeProject.base, "home");
    mkdirSync(home);
    file = join(home, ".cairn_data", "configure.json");
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  /** 跑一次 pool ls, 空待办池; 空待办池的提示按测试进程现在的语言比 */
  async function poolLs(env: NodeJS.ProcessEnv): Promise<void> {
    expect(await cairnInHome(home, env, fakeProject.root, "pool", "ls")).toEqual(
      ok(`${t("pool.empty")}\n`),
    );
  }

  /** configure.json 的 language 不认识时的报错 */
  const badLanguage = (path: string) =>
    failed(
      `${t("common.invalidFile", { file: path })}\nlanguage: ${t("common.json.invalidLanguage")}`,
    );

  it("writes the language judged from the environment when the global configure.json is missing", async () => {
    // test/setup.ts 把 LANG 设成 en_US.UTF-8, 去掉了 LC_ALL、LC_MESSAGES
    await poolLs({});
    expect(readFileSync(file, "utf8")).toBe('{\n  "language": "en"\n}\n');

    rmSync(file);
    initI18n("zh-CN");
    try {
      await poolLs({ LANG: "zh_CN.UTF-8" });
    } finally {
      initI18n("en");
    }
    expect(readFileSync(file, "utf8")).toBe('{\n  "language": "zh-CN"\n}\n');
  });

  it("keeps a saved language whatever LANG says", async () => {
    mkdirSync(join(home, ".cairn_data"));
    writeFileSync(file, '{"language":"en"}');
    await poolLs({ LANG: "zh_CN.UTF-8" });
    expect(readFileSync(file, "utf8")).toBe('{"language":"en"}');
  });

  it("refuses a global configure.json whose language is not en or zh-CN", async () => {
    mkdirSync(join(home, ".cairn_data"));
    writeFileSync(file, '{"language":"fr"}');
    expect(await cairnInHome(home, {}, fakeProject.root, "pool", "ls")).toEqual(badLanguage(file));
    expect(readFileSync(file, "utf8")).toBe('{"language":"fr"}');
  });

  it("words that refusal in the terminal language, as the output language cannot be read", async () => {
    mkdirSync(join(home, ".cairn_data"));
    writeFileSync(file, '{"language":"fr"}');
    initI18n("zh-CN");
    try {
      expect(
        await cairnInHome(home, { LANG: "zh_CN.UTF-8" }, fakeProject.root, "pool", "ls"),
      ).toEqual(badLanguage(file));
    } finally {
      initI18n("en");
    }
    expect(readFileSync(file, "utf8")).toBe('{"language":"fr"}');
  });

  it("refuses a project configure.json whose language is not en or zh-CN, in the output language", async () => {
    const projectFile = join(home, ".cairn_data", FAKE_ID, "configure.json");
    mkdirSync(join(home, ".cairn_data", FAKE_ID), { recursive: true });
    writeFileSync(file, '{"language":"zh-CN"}');
    writeFileSync(projectFile, '{"language":"fr"}');
    initI18n("zh-CN");
    try {
      expect(await cairnInHome(home, {}, fakeProject.root, "config", "ls")).toEqual(
        badLanguage(projectFile),
      );
    } finally {
      initI18n("en");
    }
    expect(readFileSync(projectFile, "utf8")).toBe('{"language":"fr"}');
  });
});
