import { afterEach, describe, expect, it } from "vitest";
import { ASSIGNEES, assigneeName } from "../src/domain/assignee.ts";
import { initI18n, t } from "../src/utils/i18n.ts";

// Task、卡片共用的 "谁在做": 取值和标签名, 按输出语言取

describe("assignees", () => {
  afterEach(() => {
    initI18n("en");
  });

  /** 现在的输出语言下每个取值的标签名, 顺序照 ASSIGNEES */
  const names = () => [
    t("common.assignee.agent"),
    t("common.assignee.subagent"),
    t("common.assignee.user"),
  ];

  it("are agent, subagent and user, each with its own name", () => {
    expect(ASSIGNEES).toEqual(["agent", "subagent", "user"]);
    expect(ASSIGNEES.map((assignee) => assigneeName({ assignee, result: null }))).toEqual(names());
    expect(new Set(names()).size).toBe(3);
  });

  it.each(["en", "zh-CN"] as const)(
    "user is named after the check result, the others are not (%s)",
    (language) => {
      initI18n(language);
      const results = ["passed", "failed", null] as const;
      expect(results.map((result) => assigneeName({ assignee: "user", result }))).toEqual([
        t("common.assignee.passed"),
        t("common.assignee.failed"),
        t("common.assignee.user"),
      ]);
      for (const result of results) {
        expect(assigneeName({ assignee: "agent", result })).toBe(t("common.assignee.agent"));
        expect(assigneeName({ assignee: "subagent", result })).toBe(t("common.assignee.subagent"));
      }
    },
  );

  it("are named in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    expect(ASSIGNEES.map((assignee) => assigneeName({ assignee, result: null }))).toEqual(names());
  });
});
