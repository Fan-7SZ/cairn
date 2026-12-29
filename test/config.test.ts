import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULTS } from "../src/domain/permissions.ts";
import {
  changeConfig,
  changeSettings,
  ensureConfigure,
  loadConfig,
  loadSettings,
  outputLanguage,
  projectLanguage,
  projectPlatform,
} from "../src/services/config.ts";
import type { Ctx } from "../src/services/context.ts";
import { openDb } from "../src/store/db/db.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// home 一律是临时目录, 不碰真实的 ~/.cairn_data
describe("config", () => {
  const id = "0123abcd";
  let home: string;
  let dir: string;
  let file: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "cairn-home-"));
    dir = join(home, ".cairn_data", id);
    file = join(dir, "configure.json");
  });

  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  function put(data: unknown): void {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, JSON.stringify(data));
  }

  describe("ensureConfigure", () => {
    it("creates .cairn_data/<id>/configure.json as {} when nothing is there", () => {
      expect(ensureConfigure(home, id)).toBe(file);
      expect(readFileSync(file, "utf8")).toBe("{}\n");
    });

    it("leaves an existing file untouched", () => {
      put({ commands: { "card pick": "ask" } });
      ensureConfigure(home, id);
      expect(readFileSync(file, "utf8")).toBe('{"commands":{"card pick":"ask"}}');
    });
  });

  describe("loadConfig", () => {
    it("creates the missing directory and file, then returns the defaults", () => {
      expect(existsSync(join(home, ".cairn_data"))).toBe(false);
      expect(loadConfig(home, id)).toEqual({ file, overrides: {}, current: DEFAULTS });
      expect(readFileSync(file, "utf8")).toBe("{}\n");
    });

    it("recreates the file when only the directory is there", () => {
      mkdirSync(dir, { recursive: true });
      expect(loadConfig(home, id)).toEqual({ file, overrides: {}, current: DEFAULTS });
      expect(readFileSync(file, "utf8")).toBe("{}\n");
    });

    it("lays the file's commands over DEFAULTS", () => {
      put({ commands: { "card pick": "ask", "task add": "ask" } });
      expect(loadConfig(home, id)).toEqual({
        file,
        overrides: { "card pick": "ask", "task add": "ask" },
        current: { ...DEFAULTS, "card pick": "ask", "task add": "ask" },
      });
    });

    it("reports a malformed file like any other JSON", () => {
      put({ commands: { "card show": "allow" } });
      expect(() => loadConfig(home, id)).toThrow(JsonFileError);
      expect(() => loadConfig(home, id)).toThrow(
        new JsonFileError(file, [
          { field: "commands", message: t("common.json.unknownField", { keys: "card show" }) },
        ]),
      );
    });
  });

  describe("changeConfig", () => {
    it("merges the changes into the file and keeps only non-default entries", () => {
      put({ commands: { "card pick": "ask", "epic rm": "deny" } });
      const result = changeConfig(home, id, { "task add": "ask", "epic rm": "ask" });
      expect(result).toEqual({
        file,
        overrides: { "card pick": "ask", "task add": "ask" },
        current: { ...DEFAULTS, "card pick": "ask", "task add": "ask" },
      });
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
        commands: { "card pick": "ask", "task add": "ask" },
      });
    });

    it("writes {} once every command is back to its default", () => {
      put({ commands: { "card pick": "ask" } });
      const result = changeConfig(home, id, { "card pick": "deny", "task add": "allow" });
      expect(result).toEqual({ file, overrides: {}, current: DEFAULTS });
      expect(readFileSync(file, "utf8")).toBe("{}\n");
    });

    it("creates the file first when it is missing", () => {
      changeConfig(home, id, { "version new": "ask" });
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({
        commands: { "version new": "ask" },
      });
    });

    it("keeps the project language when it changes the levels", () => {
      put({ language: "zh-CN", commands: { "card pick": "ask" } });
      changeConfig(home, id, { "task add": "ask" });
      expect(readFileSync(file, "utf8")).toBe(
        '{\n  "language": "zh-CN",\n  "commands": {\n    "card pick": "ask",\n    "task add": "ask"\n  }\n}\n',
      );
      changeConfig(home, id, { "card pick": "deny", "task add": "allow" });
      expect(readFileSync(file, "utf8")).toBe('{\n  "language": "zh-CN"\n}\n');
    });

    it("keeps the platform when it changes the levels, and the rest when it changes the platform", () => {
      put({ language: "zh-CN", platform: "agents" });
      changeConfig(home, id, { "task add": "ask" });
      expect(readFileSync(file, "utf8")).toBe(
        '{\n  "language": "zh-CN",\n  "platform": "agents",\n  "commands": {\n    "task add": "ask"\n  }\n}\n',
      );
      changeConfig(home, id, {}, { platform: "none" });
      expect(readFileSync(file, "utf8")).toBe(
        '{\n  "language": "zh-CN",\n  "platform": "none",\n  "commands": {\n    "task add": "ask"\n  }\n}\n',
      );
    });
  });
});

// 输出语言: 全局 configure.json 没有 language 时按环境变量判断并写进去
describe("outputLanguage", () => {
  let home: string;
  let dir: string;
  let file: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "cairn-home-"));
    dir = join(home, ".cairn_data");
    file = join(dir, "configure.json");
    // test/setup.ts 已去掉 LC_ALL、LC_MESSAGES, 这里只换 LANG
    vi.stubEnv("LANG", "zh_CN.UTF-8");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(home, { recursive: true, force: true });
  });

  function put(content: string): void {
    mkdirSync(dir, { recursive: true });
    writeFileSync(file, content);
  }

  it("judges from the environment and writes it when .cairn_data is missing", () => {
    expect(outputLanguage(home)).toBe("zh-CN");
    expect(readFileSync(file, "utf8")).toBe('{\n  "language": "zh-CN"\n}\n');
  });

  it("judges en for a non-Chinese environment", () => {
    vi.stubEnv("LANG", "en_US.UTF-8");
    expect(outputLanguage(home)).toBe("en");
    expect(readFileSync(file, "utf8")).toBe('{\n  "language": "en"\n}\n');
  });

  it("fills in a file that has no language", () => {
    put("{}");
    expect(outputLanguage(home)).toBe("zh-CN");
    expect(readFileSync(file, "utf8")).toBe('{\n  "language": "zh-CN"\n}\n');
  });

  it("returns a saved language without looking at the environment or touching the file", () => {
    put('{"language":"en"}');
    expect(outputLanguage(home)).toBe("en");
    expect(readFileSync(file, "utf8")).toBe('{"language":"en"}');
  });

  it("reports a malformed file like any other JSON and leaves it alone", () => {
    put('{"language":"en","agent":true}');
    expect(() => outputLanguage(home)).toThrow(JsonFileError);
    expect(() => outputLanguage(home)).toThrow(
      new JsonFileError(file, [{ message: t("common.json.unknownField", { keys: "agent" }) }]),
    );
    put('{"language":"fr"}');
    expect(() => outputLanguage(home)).toThrow(
      new JsonFileError(file, [{ field: "language", message: t("common.json.invalidLanguage") }]),
    );
    expect(readFileSync(file, "utf8")).toBe('{"language":"fr"}');
  });
});

// 项目语言: 项目的 configure.json 没有 language 时用输出语言, 不写进去
describe("projectLanguage", () => {
  let fakeProject: FakeProject;
  let ctx: Ctx;
  let projectFile: string;
  let globalFile: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    const home = join(fakeProject.base, "home");
    mkdirSync(join(home, ".cairn_data", FAKE_ID), { recursive: true });
    ctx = { db: openDb(cairnPaths(fakeProject.root).db), root: fakeProject.root, home };
    projectFile = join(home, ".cairn_data", FAKE_ID, "configure.json");
    globalFile = join(home, ".cairn_data", "configure.json");
    writeFileSync(globalFile, '{"language":"zh-CN"}');
  });

  afterEach(() => {
    ctx.db.close();
    fakeProject.cleanup();
  });

  it("uses the project's own language", () => {
    writeFileSync(projectFile, '{"language":"en"}');
    expect(projectLanguage(ctx)).toBe("en");
  });

  it("falls back to the output language and does not write it into the project's file", () => {
    writeFileSync(projectFile, '{"commands":{"card pick":"ask"}}');
    expect(projectLanguage(ctx)).toBe("zh-CN");
    expect(readFileSync(projectFile, "utf8")).toBe('{"commands":{"card pick":"ask"}}');
  });

  it("falls back to the output language without creating a missing project file", () => {
    expect(projectLanguage(ctx)).toBe("zh-CN");
    expect(existsSync(projectFile)).toBe(false);
  });

  it("reports a project language that is not en or zh-CN", () => {
    writeFileSync(projectFile, '{"language":"fr"}');
    expect(() => projectLanguage(ctx)).toThrow(JsonFileError);
    expect(() => projectLanguage(ctx)).toThrow(
      new JsonFileError(projectFile, [
        { field: "language", message: t("common.json.invalidLanguage") },
      ]),
    );
  });
});

// 项目选的平台: 没有记录时是 null, 不看有哪个 skill 目录, 也不写进去
describe("projectPlatform", () => {
  let fakeProject: FakeProject;
  let project: { root: string; home: string };
  let file: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    const home = join(fakeProject.base, "home");
    mkdirSync(join(home, ".cairn_data", FAKE_ID), { recursive: true });
    project = { root: fakeProject.root, home };
    file = join(home, ".cairn_data", FAKE_ID, "configure.json");
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  it("reads what is recorded, none included", () => {
    for (const platform of ["claude", "codex", "dsh", "antigravity", "agents", "none"]) {
      writeFileSync(file, JSON.stringify({ platform }));
      expect(projectPlatform(project)).toBe(platform);
    }
  });

  it("is null without a record, writing nothing and guessing nothing from the folders", () => {
    mkdirSync(join(project.root, ".claude", "skills"), { recursive: true });
    expect(projectPlatform(project)).toBeNull();
    expect(existsSync(file)).toBe(false);
    writeFileSync(file, '{"language":"en"}');
    expect(projectPlatform(project)).toBeNull();
    expect(readFileSync(file, "utf8")).toBe('{"language":"en"}');
  });

  it("reports a platform that is not one of the choices", () => {
    writeFileSync(file, '{"platform":"cursor"}');
    expect(() => projectPlatform(project)).toThrow(
      new JsonFileError(file, [{ field: "platform", message: t("common.json.invalidPlatform") }]),
    );
  });
});

// config 看板的两项语言: 读出看板要显示的, 写进改了的; 项目语言、档位写项目的文件, 输出语言写全局的
describe("settings", () => {
  const id = "0123abcd";
  let home: string;
  let projectFile: string;
  let globalFile: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "cairn-home-"));
    projectFile = join(home, ".cairn_data", id, "configure.json");
    globalFile = join(home, ".cairn_data", "configure.json");
    mkdirSync(join(home, ".cairn_data", id), { recursive: true });
    writeFileSync(globalFile, '{"language":"en"}');
  });

  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  describe("loadSettings", () => {
    it("shows the output language as the project language of an old project, writing nothing", () => {
      writeFileSync(projectFile, '{"commands":{"card pick":"ask"}}');
      expect(loadSettings(home, id)).toEqual({
        levels: { ...DEFAULTS, "card pick": "ask" },
        languages: { project: "en", output: "en" },
        platform: null,
      });
      expect(readFileSync(projectFile, "utf8")).toBe('{"commands":{"card pick":"ask"}}');
      expect(readFileSync(globalFile, "utf8")).toBe('{"language":"en"}');
    });

    it("gives the recorded platform", () => {
      writeFileSync(projectFile, '{"platform":"none"}');
      expect(loadSettings(home, id).platform).toBe("none");
    });

    it("shows the project's own language", () => {
      writeFileSync(projectFile, '{"language":"zh-CN"}');
      expect(loadSettings(home, id).languages).toEqual({ project: "zh-CN", output: "en" });
    });
  });

  describe("changeSettings", () => {
    it("writes only the global file when only the output language changed", () => {
      writeFileSync(projectFile, '{"commands":{"card pick":"ask"}}');
      expect(changeSettings(home, id, { levels: {}, languages: { output: "zh-CN" } })).toEqual([
        globalFile,
      ]);
      expect(readFileSync(globalFile, "utf8")).toBe('{\n  "language": "zh-CN"\n}\n');
      expect(readFileSync(projectFile, "utf8")).toBe('{"commands":{"card pick":"ask"}}');
    });

    it("writes the project language into the project's file and leaves the global one alone", () => {
      writeFileSync(projectFile, '{"commands":{"card pick":"ask"}}');
      expect(changeSettings(home, id, { levels: {}, languages: { project: "zh-CN" } })).toEqual([
        projectFile,
      ]);
      expect(readFileSync(projectFile, "utf8")).toBe(
        '{\n  "language": "zh-CN",\n  "commands": {\n    "card pick": "ask"\n  }\n}\n',
      );
      expect(readFileSync(globalFile, "utf8")).toBe('{"language":"en"}');
    });

    it("writes the levels and the project language in one go, then the output language", () => {
      writeFileSync(projectFile, "{}");
      expect(
        changeSettings(home, id, {
          levels: { "task done": "ask" },
          languages: { project: "zh-CN", output: "zh-CN" },
        }),
      ).toEqual([projectFile, globalFile]);
      expect(readFileSync(projectFile, "utf8")).toBe(
        '{\n  "language": "zh-CN",\n  "commands": {\n    "task done": "ask"\n  }\n}\n',
      );
      expect(readFileSync(globalFile, "utf8")).toBe('{\n  "language": "zh-CN"\n}\n');
    });

    it("writes the platform into the project's file, next to what else changed", () => {
      writeFileSync(projectFile, '{"commands":{"card pick":"ask"}}');
      expect(
        changeSettings(home, id, {
          levels: { "task done": "ask" },
          languages: { project: "zh-CN" },
          platform: "agents",
        }),
      ).toEqual([projectFile]);
      expect(readFileSync(projectFile, "utf8")).toBe(
        '{\n  "language": "zh-CN",\n  "platform": "agents",\n  "commands": {\n    "card pick": "ask",\n    "task done": "ask"\n  }\n}\n',
      );
    });

    it("writes only the platform when nothing else changed", () => {
      writeFileSync(projectFile, '{"language":"en"}');
      expect(changeSettings(home, id, { levels: {}, languages: {}, platform: "claude" })).toEqual([
        projectFile,
      ]);
      expect(readFileSync(projectFile, "utf8")).toBe(
        '{\n  "language": "en",\n  "platform": "claude"\n}\n',
      );
    });

    it("keeps an old project without a language when only the levels changed", () => {
      writeFileSync(projectFile, "{}");
      expect(changeSettings(home, id, { levels: { "task done": "ask" }, languages: {} })).toEqual([
        projectFile,
      ]);
      expect(JSON.parse(readFileSync(projectFile, "utf8"))).toEqual({
        commands: { "task done": "ask" },
      });
    });

    it("writes nothing when nothing changed", () => {
      writeFileSync(projectFile, "{}");
      expect(changeSettings(home, id, { levels: {}, languages: {} })).toEqual([]);
      expect(readFileSync(projectFile, "utf8")).toBe("{}");
      expect(readFileSync(globalFile, "utf8")).toBe('{"language":"en"}');
    });
  });
});
