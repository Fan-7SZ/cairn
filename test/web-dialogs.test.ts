import { afterEach, describe, expect, it } from "vitest";
import type { Assignment } from "../src/domain/assignee.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { workingText } from "../src/web/app/components/action-dialog.tsx";
import { materialTexts } from "../src/web/app/components/content-dialogs.tsx";
import { type PickableObject, searchObjects } from "../src/web/app/components/object-picker.tsx";

// 弹框里算出来的部分: 有没有人正在做, 删资料写哪一句, 搜到哪几个

describe("workingText", () => {
  const by = (assignee: Assignment["assignee"]): Assignment => ({ assignee, result: null });

  it("says what may still be running when marked as an agent or a subagent", () => {
    expect(workingText(by("agent"), "implement")).toBe(
      t("web.dialog.working.implement", { who: t("common.assignee.agent") }),
    );
    expect(workingText(by("subagent"), "verify")).toBe(
      t("web.dialog.working.verify", { who: t("common.assignee.subagent") }),
    );
    expect(workingText(by("subagent"), "check")).toBe(
      t("web.dialog.working.check", { who: t("common.assignee.subagent") }),
    );
  });

  it("says nothing when unmarked or marked as a person", () => {
    expect(workingText(null, "implement")).toBeUndefined();
    expect(workingText(by("user"), "check")).toBeUndefined();
    expect(workingText({ assignee: "user", result: "passed" }, "check")).toBeUndefined();
  });
});

describe("materialTexts", () => {
  afterEach(() => initI18n("en"));

  it("says removing keeps the file, worded for each list", () => {
    // 英文两句一样, 用中文才看得出有没有写反
    initI18n("zh-CN");
    expect(materialTexts("materials").removeHint).toBe(t("web.dialog.material.removeHint"));
    expect(materialTexts("productDocs").removeHint).toBe(t("web.dialog.productDoc.removeHint"));
  });
});

describe("searchObjects", () => {
  const objects: PickableObject[] = [
    { kind: "card", id: "C118", title: "设计系统补齐语义组件", state: "done" },
    { kind: "task", id: "T11", title: "登录表单", state: "dropped" },
    { kind: "card", id: "C113", title: "交接单怎么写", state: "exploring" },
    { kind: "task", id: "T110", title: "看板 Header", state: "doing" },
    { kind: "card", id: "C11", title: "怎样算成功", state: "done" },
  ];
  const found = (query: string) => searchObjects(objects, query).map(({ id }) => id);

  it("puts the exact ID first, then the unfinished ones, keeping the order otherwise", () => {
    expect(found("C11")).toEqual(["C11", "C113", "C118"]);
    expect(found("11")).toEqual(["C113", "T110", "C118", "T11", "C11"]);
  });

  it("matches titles and IDs without caring about case and outer spaces", () => {
    expect(found(" header ")).toEqual(["T110"]);
    expect(found("c118")).toEqual(["C118"]);
    expect(found("怎")).toEqual(["C113", "C11"]);
    expect(found("C999")).toEqual([]);
  });
});
