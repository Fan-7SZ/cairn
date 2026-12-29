import { describe, expect, it } from "vitest";
import { backToSelect } from "../src/cli/prompts/back.ts";
import { t } from "../src/utils/i18n.ts";

// card back / task back 问退到哪时交给 select 的选项和光标: 规则层给的选项照列,
// 不允许的置灰, 后面都是 use card delay, 光标停在第一个能选的

describe("backToSelect", () => {
  const hint = t("common.back.useCardDelay");

  it("greys out the forbidden stages with their hint and puts the cursor on the first allowed one", () => {
    expect(
      backToSelect([
        { state: "discussing", allowed: true },
        { state: "ready", allowed: false },
        { state: "refining", allowed: false },
        { state: "pool", allowed: false },
      ]),
    ).toStrictEqual({
      options: [
        { value: "discussing", label: "discussing" },
        { value: "ready", label: "ready", disabled: true, hint },
        { value: "refining", label: "refining", disabled: true, hint },
        { value: "pool", label: "pool", disabled: true, hint },
      ],
      initialValue: "discussing",
    });
  });

  it("skips a greyed-out first item for the cursor", () => {
    expect(
      backToSelect([
        { state: "ready", allowed: false },
        { state: "refining", allowed: true },
      ]),
    ).toStrictEqual({
      options: [
        { value: "ready", label: "ready", disabled: true, hint },
        { value: "refining", label: "refining" },
      ],
      initialValue: "refining",
    });
  });

  it("lists task states the same way when all are allowed", () => {
    expect(
      backToSelect([
        { state: "doing", allowed: true },
        { state: "todo", allowed: true },
      ]),
    ).toStrictEqual({
      options: [
        { value: "doing", label: "doing" },
        { value: "todo", label: "todo" },
      ],
      initialValue: "doing",
    });
  });
});
