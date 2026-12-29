import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { pickVersionOptions, versionTypeOptions } from "../src/cli/prompts/version.ts";
import type { PickOption } from "../src/domain/version.ts";
import { initI18n, t } from "../src/utils/i18n.ts";

// 版本相关的提问交给 select 的东西: 新版本的类型、card pick 选去处
// 选项、提示整个比, 文字按键取

/** 拼出一项类型选项的文字: 名称和说明 */
const typeLabel = (type: "x" | "y" | "z") =>
  `${t(`version.type.${type}`)}  ${t(`version.typeHint.${type}`)}`;

const options: PickOption[] = [
  {
    choice: { kind: "existing", id: "V3" },
    version: {
      id: "V3",
      type: "y",
      goal: "分享",
      verified: false,
      checking: false,
      checked: false,
    },
    allowed: true,
  },
  {
    choice: { kind: "existing", id: "V2" },
    version: { id: "V2", type: "z", verified: false, checking: false, checked: false },
    allowed: false,
    reason: "storyNotInPatch",
  },
  {
    choice: { kind: "existing", id: "V1" },
    version: { id: "V1", type: "y", goal: "导出", verified: true, checking: false, checked: false },
    allowed: false,
    reason: "verified",
  },
  {
    choice: { kind: "existing", id: "V0" },
    version: { id: "V0", type: "y", verified: false, checking: true, checked: false },
    allowed: false,
    reason: "checking",
  },
  { choice: { kind: "new" }, allowed: true },
  { choice: { kind: "product" }, allowed: true },
];

/** 照当前输出语言拼出上面 options 该给 select 的选项 */
function expectedPickOptions() {
  return [
    { value: { kind: "existing", id: "V3" }, label: `V3  ${t("version.type.y")}  分享` },
    {
      value: { kind: "existing", id: "V2" },
      label: `V2  ${t("version.type.z")}`,
      hint: t("version.prompt.storyNotInPatch"),
      disabled: true,
    },
    {
      value: { kind: "existing", id: "V1" },
      label: `V1  ${t("version.type.y")}  导出`,
      hint: t("version.prompt.verifiedUnverifyFirst"),
      disabled: true,
    },
    {
      value: { kind: "existing", id: "V0" },
      label: `V0  ${t("version.type.y")}`,
      hint: t("version.prompt.checkingReviewerFirst"),
      disabled: true,
    },
    { value: { kind: "new" }, label: t("version.prompt.newVersion") },
    { value: { kind: "product" }, label: t("version.prompt.productLayer") },
  ];
}

describe("versionTypeOptions", () => {
  it("lists X, Y and Z with what each means, all allowed without a card", () => {
    expect(versionTypeOptions(null)).toStrictEqual([
      { value: "x", label: typeLabel("x") },
      { value: "y", label: typeLabel("y") },
      { value: "z", label: typeLabel("z") },
    ]);
  });

  it("greys out Z for a story, but not for a bug", () => {
    expect(versionTypeOptions("story")).toStrictEqual([
      { value: "x", label: typeLabel("x") },
      { value: "y", label: typeLabel("y") },
      {
        value: "z",
        label: typeLabel("z"),
        hint: t("version.prompt.storyNotInPatch"),
        disabled: true,
      },
    ]);
    expect(versionTypeOptions("bug")).toStrictEqual(versionTypeOptions(null));
  });
});

describe("pickVersionOptions", () => {
  it("writes ID, type and goal (no goal, no third part), greys out by reason, then New version… and the product layer", () => {
    expect(pickVersionOptions(options)).toStrictEqual(expectedPickOptions());
  });
});

// 输出语言是中文时: 类型名、说明、置灰的原因、新建、产品层

describe("version prompts in Chinese", () => {
  beforeEach(() => {
    initI18n("zh-CN");
  });

  afterEach(() => {
    initI18n("en");
  });

  it("the type options in Chinese", () => {
    expect(versionTypeOptions("story")).toStrictEqual([
      { value: "x", label: typeLabel("x") },
      { value: "y", label: typeLabel("y") },
      {
        value: "z",
        label: typeLabel("z"),
        hint: t("version.prompt.storyNotInPatch"),
        disabled: true,
      },
    ]);
  });

  it("card pick: type names, 新建版本…, 产品层 and the reasons of the greyed-out ones", () => {
    expect(pickVersionOptions(options)).toStrictEqual(expectedPickOptions());
  });
});
