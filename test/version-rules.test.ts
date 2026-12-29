import { afterEach, describe, expect, it } from "vitest";
import type { Assignee, CheckResult } from "../src/domain/assignee.ts";
import {
  compareNumber,
  fitsType,
  parseVersionType,
  pickOptions,
  releaseNumber,
  sortVersions,
  versionAccepts,
  versionAssigneeName,
  versionChecker,
  versionLabel,
  versionTypeName,
  versionTypeRank,
} from "../src/domain/version.ts";
import { initI18n, t } from "../src/utils/i18n.ts";

// 版本的规则: 类型、发布时定号、排序、谁在核的标记、card pick 的选项

describe("versionTypeRank", () => {
  it("puts Z first, then Y, then X, then what has no open version", () => {
    const types = [null, "x", "z", "y"] as const;
    expect(types.toSorted((a, b) => versionTypeRank(a) - versionTypeRank(b))).toEqual([
      "z",
      "y",
      "x",
      null,
    ]);
  });
});

describe("releaseNumber", () => {
  it.each([
    // 已发布的版本号, 类型, 基准, 给的版本号
    [[], "y", "0.0.0", "0.1.0"],
    [[], "x", "0.0.0", "1.0.0"],
    [[], "z", "0.0.0", "0.0.1"],
    [["0.1.0"], "z", "0.1.0", "0.1.1"],
    [["0.1.0"], "y", "0.1.0", "0.2.0"],
    [["0.1.0", "0.1.1"], "y", "0.1.1", "0.2.0"],
    [["0.2.0", "0.1.0"], "z", "0.2.0", "0.2.1"],
    [["0.5.3", "0.4.0"], "x", "0.5.3", "1.0.0"],
    // 基准是号码最大的, 和发布先后无关
    [["1.0.0", "0.9.0"], "z", "1.0.0", "1.0.1"],
    // 按三段数字比, 不按字符串: 0.10.0 比 0.9.0 大
    [["0.9.0", "0.10.0"], "y", "0.10.0", "0.11.0"],
  ] as const)("released %j, type %s: base %s, gives %s", (released, type, base, number) => {
    expect(releaseNumber(released, type)).toEqual({ base, number });
  });

  it("gives the numbers in the order they are released", () => {
    // 已发布 0.2.0, 进行中 V3 (Y)、V4 (Y)、V5 (Z): V4 先发, V5 接着, V3 最后
    const released = ["0.2.0"];
    for (const [type, number] of [
      ["y", "0.3.0"],
      ["z", "0.3.1"],
      ["y", "0.4.0"],
    ] as const) {
      expect(releaseNumber(released, type).number).toBe(number);
      released.push(number);
    }
  });
});

describe("compareNumber", () => {
  it("compares by the three numbers", () => {
    expect(compareNumber("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareNumber("1.0.0", "0.99.99")).toBeGreaterThan(0);
    expect(compareNumber("0.1.2", "0.1.10")).toBeLessThan(0);
    expect(compareNumber("0.2.0", "0.2.0")).toBe(0);
  });
});

describe("sortVersions", () => {
  it("puts unreleased ones first by the number in the ID, newest first, then released ones by number, largest first", () => {
    const v = (id: string, number: string | null = null) => ({ id, number });
    expect(
      sortVersions([v("V1", "0.1.0"), v("V9"), v("V2", "0.10.0"), v("V10"), v("V3", "0.9.0")]),
    ).toEqual([v("V10"), v("V9"), v("V2", "0.10.0"), v("V3", "0.9.0"), v("V1", "0.1.0")]);
  });
});

describe("versionLabel", () => {
  it("writes the number of a released version and the ID of an unreleased one", () => {
    expect(versionLabel({ id: "V2", number: "0.2.0" })).toBe("0.2.0");
    expect(versionLabel({ id: "V3", number: null })).toBe("V3");
  });
});

describe("version types", () => {
  afterEach(() => {
    initI18n("en");
  });

  it("parses x, y and z in either case, refusing anything else", () => {
    expect(["x", "Y", "z"].map(parseVersionType)).toEqual(["x", "y", "z"]);
    expect(() => parseVersionType("w")).toThrow(new Error(t("version.invalidType", { type: "w" })));
    expect(() => parseVersionType("xy")).toThrow(
      new Error(t("version.invalidType", { type: "xy" })),
    );
  });

  it("names the types in the output language", () => {
    expect(["x", "y", "z"].map((type) => versionTypeName(parseVersionType(type)))).toEqual([
      t("version.type.x"),
      t("version.type.y"),
      t("version.type.z"),
    ]);
    initI18n("zh-CN");
    expect(versionTypeName("y")).toBe(t("version.type.y"));
  });

  it("keeps stories out of patch (Z) versions only", () => {
    expect(fitsType("story", "z")).toBe(false);
    expect(fitsType("story", "y")).toBe(true);
    expect(fitsType("story", "x")).toBe(true);
    expect(fitsType("bug", "z")).toBe(true);
    expect(fitsType("debt", "z")).toBe(true);
    expect(fitsType("spike", "z")).toBe(true);
  });
});

describe("who is checking a version", () => {
  afterEach(() => {
    initI18n("en");
  });

  it("counts agents and subagents as checking, a version left to the user or never marked as not", () => {
    expect((["agent", "subagent", "user", null] as const).map(versionChecker)).toEqual([
      "agent",
      "subagent",
      null,
      null,
    ]);
  });

  it.each(["en", "zh-CN"] as const)(
    "names an agent and a subagent in the version's own words, the user's three as on cards: %s",
    (language) => {
      initI18n(language);
      const name = (assignee: Assignee, result: CheckResult | null = null) =>
        versionAssigneeName({ assignee, result });
      expect([
        name("agent"),
        name("subagent"),
        name("user", "passed"),
        name("user", "failed"),
        name("user"),
      ]).toEqual([
        t("version.checking.agent"),
        t("version.checking.subagent"),
        t("common.assignee.passed"),
        t("common.assignee.failed"),
        t("common.assignee.user"),
      ]);
    },
  );
});

describe("versionAccepts", () => {
  const open = { id: "V3", type: "y" as const, verified: false, checking: false, checked: false };

  it.each([
    // 版本, 要放的里面有没有 Story, 收不收
    [open, true, { allowed: true }],
    [{ ...open, type: "z" }, false, { allowed: true }],
    [{ ...open, type: "z" }, true, { allowed: false, reason: "storyNotInPatch" }],
    [{ ...open, verified: true }, false, { allowed: false, reason: "verified" }],
    [{ ...open, checking: true }, false, { allowed: false, reason: "checking" }],
    // 几条都中时取排在前面的
    [
      { ...open, type: "z", verified: true, checking: true },
      true,
      { allowed: false, reason: "storyNotInPatch" },
    ],
    [
      { ...open, type: "z", verified: true, checking: true },
      false,
      { allowed: false, reason: "verified" },
    ],
  ] as const)("%j, with a story %j: %j", (version, hasStory, expected) => {
    expect(versionAccepts(version, hasStory)).toStrictEqual(expected);
  });
});

// card pick 不给 -i 时的选项: 进行中的版本照给的顺序, 最后新建; Spike 再加产品层
// 不能选的带原因种类: Story 不进 Z (storyNotInPatch)、已确认 (verified)、正在核 (checking), 几条都中取排在前面的
describe("pickOptions", () => {
  const v3 = {
    id: "V3",
    type: "y" as const,
    goal: "分享",
    verified: false,
    checking: false,
    checked: false,
  };
  const v2 = { id: "V2", type: "z" as const, verified: false, checking: false, checked: false };
  const v1 = {
    id: "V1",
    type: "y" as const,
    goal: "导出",
    verified: true,
    checking: false,
    checked: false,
  };

  it("greys out a patch version for a story and a verified one for anything, then offers a new version", () => {
    expect(pickOptions([v3, v2, v1], "story")).toStrictEqual([
      { choice: { kind: "existing", id: "V3" }, version: v3, allowed: true },
      {
        choice: { kind: "existing", id: "V2" },
        version: v2,
        allowed: false,
        reason: "storyNotInPatch",
      },
      { choice: { kind: "existing", id: "V1" }, version: v1, allowed: false, reason: "verified" },
      { choice: { kind: "new" }, allowed: true },
    ]);
    expect(pickOptions([v3, v2, v1], "bug")).toStrictEqual([
      { choice: { kind: "existing", id: "V3" }, version: v3, allowed: true },
      { choice: { kind: "existing", id: "V2" }, version: v2, allowed: true },
      { choice: { kind: "existing", id: "V1" }, version: v1, allowed: false, reason: "verified" },
      { choice: { kind: "new" }, allowed: true },
    ]);
  });

  it("gives storyNotInPatch when a story meets a verified patch version", () => {
    const verifiedPatch = { ...v2, verified: true };
    expect(pickOptions([verifiedPatch], "story")).toStrictEqual([
      {
        choice: { kind: "existing", id: "V2" },
        version: verifiedPatch,
        allowed: false,
        reason: "storyNotInPatch",
      },
      { choice: { kind: "new" }, allowed: true },
    ]);
  });

  it("greys out a version being checked for anything, behind the other two reasons", () => {
    const checking = { ...v3, checking: true };
    const verifiedToo = { ...v1, checking: true };
    const patch = { ...v2, checking: true };
    expect(pickOptions([checking, verifiedToo, patch], "story")).toStrictEqual([
      {
        choice: { kind: "existing", id: "V3" },
        version: checking,
        allowed: false,
        reason: "checking",
      },
      {
        choice: { kind: "existing", id: "V1" },
        version: verifiedToo,
        allowed: false,
        reason: "verified",
      },
      {
        choice: { kind: "existing", id: "V2" },
        version: patch,
        allowed: false,
        reason: "storyNotInPatch",
      },
      { choice: { kind: "new" }, allowed: true },
    ]);
  });

  it("adds the product layer at the end for a spike only; with no version in progress only the new one is left", () => {
    expect(pickOptions([v3], "spike")).toStrictEqual([
      { choice: { kind: "existing", id: "V3" }, version: v3, allowed: true },
      { choice: { kind: "new" }, allowed: true },
      { choice: { kind: "product" }, allowed: true },
    ]);
    expect(pickOptions([], "debt")).toStrictEqual([{ choice: { kind: "new" }, allowed: true }]);
  });
});
