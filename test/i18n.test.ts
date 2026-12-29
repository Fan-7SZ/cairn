import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildProgram } from "../src/cli/program.ts";
import en, { type Resource } from "../src/i18n/en/index.ts";
import zhCN from "../src/i18n/zh-CN/index.ts";
import { currentLanguage, fixedT, initI18n, t } from "../src/utils/i18n.ts";

// 翻译的底座: buildProgram 按 home 的输出语言初始化, t 按输出语言取, fixedT 按指定语言取
// 进程内共用一个 i18next 实例, 先后用两个 home 建命令树, 后一次的语言不能沿用前一次的

describe("buildProgram sets the output language of its home", () => {
  let zhHome: string;
  let enHome: string;

  beforeEach(() => {
    zhHome = mkdtempSync(join(tmpdir(), "cairn-home-"));
    enHome = mkdtempSync(join(tmpdir(), "cairn-home-"));
    mkdirSync(join(zhHome, ".cairn_data"));
    writeFileSync(join(zhHome, ".cairn_data", "configure.json"), '{"language":"zh-CN"}');
  });

  afterEach(() => {
    rmSync(zhHome, { recursive: true, force: true });
    rmSync(enHome, { recursive: true, force: true });
  });

  it("switches to Chinese for one home and back to English for the next", () => {
    buildProgram(zhHome);
    expect(currentLanguage()).toBe("zh-CN");
    expect(t("common.invalidFile", { file: "a.json" })).toBe("a.json 格式不对");

    // 没有全局 configure.json: 按 test/setup.ts 的 LANG=en_US.UTF-8 判断成英文并写进去
    buildProgram(enHome);
    expect(currentLanguage()).toBe("en");
    expect(t("common.invalidFile", { file: "a.json" })).toBe("Invalid file: a.json");
    expect(readFileSync(join(enHome, ".cairn_data", "configure.json"), "utf8")).toBe(
      '{\n  "language": "en"\n}\n',
    );
  });
});

describe("t and fixedT", () => {
  afterEach(() => {
    initI18n("en");
  });

  it("puts values in as they are, without escaping <, >, & or quotes", () => {
    expect(t("common.invalidFile", { file: `<title> & "x"` })).toBe(`Invalid file: <title> & "x"`);
    initI18n("zh-CN");
    expect(t("common.invalidFile", { file: "<title>" })).toBe("<title> 格式不对");
  });

  it("fixedT answers in the language asked for, whatever the output language is", () => {
    initI18n("en");
    expect(fixedT("zh-CN")("common.invalidFile", { file: "a" })).toBe("a 格式不对");
    initI18n("zh-CN");
    expect(fixedT("en")("common.invalidFile", { file: "a" })).toBe("Invalid file: a");
    expect(currentLanguage()).toBe("zh-CN");
  });
});

describe("placeholders", () => {
  /** 摊平一份译文, 返回每个键用到的占位名, 去重排好序 */
  function placeholders(node: object, prefix = ""): Record<string, string> {
    const found: Record<string, string> = {};
    for (const [key, value] of Object.entries(node)) {
      if (typeof value === "string") {
        const names = [...value.matchAll(/\{\{(.*?)\}\}/g)].map((match) => match[1]);
        found[`${prefix}${key}`] = [...new Set(names)].sort().join(" ");
      } else {
        Object.assign(found, placeholders(value, `${prefix}${key}.`));
      }
    }
    return found;
  }

  it("are the same in English and Chinese, except two messages that differ on purpose", () => {
    const english = placeholders(en);
    const chinese = placeholders(zhCN);
    const different = Object.keys(english).filter((key) => english[key] !== chinese[key]);
    // 英文写范围 {{range}}, 中文写总数 {{total}}, 代码两个都传
    expect(different).toEqual(["common.items.itemNotFound", "version.gate.notFound"]);
  });
});

describe("resource types (checked by npx tsc -p test only)", () => {
  it("a translation missing a key or carrying an extra one does not compile", () => {
    // @ts-expect-error 少了 invalidFile
    const missing = {} satisfies Resource["common"];
    const extra = {
      invalidFile: "x",
      // @ts-expect-error 英文原文里没有这个 key
      unknownKey: "y",
    } satisfies Resource["common"];
    expect([missing, extra]).toEqual([{}, { invalidFile: "x", unknownKey: "y" }]);
  });

  it("t refuses a key that is not in the English resource", () => {
    // @ts-expect-error 英文原文里没有这个 key, 运行时原样返回 key
    expect(t("common.noSuchKey")).toBe("common.noSuchKey");
  });
});
