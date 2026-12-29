import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ensureConfigure } from "../src/services/config.ts";
import { changeProjectWeb, loadProjectWeb } from "../src/services/web.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";

// 网页记在 ~/.cairn_data/<项目编号>/web.json 里的: 取消聚焦的版本和上次打开收件箱的时间

const ID = "0123abcd";
const TIME = "2026-12-24T01:00:00.000Z";

describe("the web.json of a project", () => {
  let home: string;
  let file: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "cairn-web-"));
    file = cairnDataPaths(home, ID).web;
  });

  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  const saved = () => JSON.parse(readFileSync(file, "utf8"));

  it("has neither the hidden versions nor the inbox time when there is no file", () => {
    expect(loadProjectWeb(home, ID)).toEqual({});
  });

  it("keeps the other one when writing one of them", () => {
    changeProjectWeb(home, ID, { hiddenVersions: ["V2", "V3"] });
    expect(saved()).toEqual({ hiddenVersions: ["V2", "V3"] });
    changeProjectWeb(home, ID, { inboxOpenedAt: TIME });
    expect(saved()).toEqual({ hiddenVersions: ["V2", "V3"], inboxOpenedAt: TIME });
    changeProjectWeb(home, ID, { hiddenVersions: ["V9"] });
    expect(loadProjectWeb(home, ID)).toEqual({ hiddenVersions: ["V9"], inboxOpenedAt: TIME });
  });

  it("removes one when it is set to undefined", () => {
    changeProjectWeb(home, ID, { hiddenVersions: ["V2"], inboxOpenedAt: TIME });
    changeProjectWeb(home, ID, { hiddenVersions: undefined });
    expect(saved()).toEqual({ inboxOpenedAt: TIME });
  });

  it("is kept apart for each project, and leaves configure.json alone", () => {
    const configure = ensureConfigure(home, ID);
    const before = readFileSync(configure, "utf8");
    changeProjectWeb(home, ID, { hiddenVersions: ["V2"] });
    expect(loadProjectWeb(home, "ffffffff")).toEqual({});
    expect(readFileSync(configure, "utf8")).toBe(before);
  });

  it("names the wrong field", () => {
    mkdirSync(cairnDataPaths(home, ID).dir, { recursive: true });
    const problemsOf = (content: unknown) => {
      writeFileSync(file, JSON.stringify(content));
      try {
        loadProjectWeb(home, ID);
      } catch (error) {
        if (error instanceof JsonFileError) return error.problems;
      }
    };
    const string = t("common.json.shouldBe", { type: t("common.json.type.string") });
    expect(problemsOf({ hiddenVersions: ["V2", 3], inboxOpenedAt: 1 })).toEqual([
      `hiddenVersions ${t("common.json.item", { number: 2 })}: ${string}`,
      `inboxOpenedAt: ${string}`,
    ]);
    expect(problemsOf({ appearance: "dark" })).toEqual([
      t("common.json.unknownField", { keys: "appearance" }),
    ]);
  });
});
