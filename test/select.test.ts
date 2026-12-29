import { renderToString } from "ink";
import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  SelectBar,
  SelectBarItem,
  SelectBarLabel,
} from "../src/cli/render/views/shared/select.tsx";

// views/shared/select.tsx 的选择条: 问句后面空几格、选项之间一格、当前项反色、危险色
// 测试文件是 .ts, 组件用 createElement 拼; 帧带颜色比完整字符串
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 shared-parts.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const inverse = (s: string) => `\u001b[7m${s}\u001b[27m`;
const red = (s: string) => `\u001b[31m${s}\u001b[39m`;
const whiteOnRed = (s: string) => `\u001b[41m\u001b[37m${s}\u001b[39m\u001b[49m`;

/** 拼一条 Yes / No 的选择条 */
const yesNo = (value: string, gap?: number) =>
  h(
    SelectBar,
    { value, gap },
    h(SelectBarLabel, null, "Apply 2 changes?"),
    h(SelectBarItem, { value: "Yes" }, "Yes"),
    h(SelectBarItem, { value: "No" }, "No"),
  );

describe("SelectBar", () => {
  it("puts two spaces after the question, one between the options, and inverts the current one", () => {
    expect(renderToString(yesNo("Yes"))).toBe(`Apply 2 changes?  ${inverse(" Yes ")}  No`);
    expect(renderToString(yesNo("No"))).toBe(`Apply 2 changes?   Yes  ${inverse(" No ")}`);
  });

  it("puts as many spaces after the question as gap says", () => {
    expect(renderToString(yesNo("No", 1))).toBe(`Apply 2 changes?  Yes  ${inverse(" No ")}`);
    expect(renderToString(yesNo("No", 4))).toBe(`Apply 2 changes?     Yes  ${inverse(" No ")}`);
  });

  it("draws a danger option red, and white on red when it is the current one", () => {
    const bar = (value: string) =>
      h(
        SelectBar,
        { value, gap: 1 },
        h(SelectBarLabel, null, "Select a type:"),
        h(SelectBarItem, { value: "Bug" }, "Bug"),
        h(SelectBarItem, { value: "Dismiss", danger: true }, "Dismiss"),
      );
    expect(renderToString(bar("Bug"))).toBe(
      `Select a type: ${inverse(" Bug ")} ${red(" Dismiss ")}`,
    );
    expect(renderToString(bar("Dismiss"))).toBe(`Select a type:  Bug  ${whiteOnRed(" Dismiss ")}`);
  });

  it("wraps like one line of text: at a space, also the one inside an option", () => {
    // 宽 20: 断在 Yes 前面那格反色空格之后, 和改前整条写成一段 Text 时一样
    expect(renderToString(yesNo("Yes"), { columns: 20 })).toBe(
      `Apply 2 changes?  ${inverse(" ")}\n${inverse("Yes ")}  No`,
    );
  });

  it("refuses an option outside a select bar", () => {
    expect(() => renderToString(h(SelectBarItem, { value: "Yes" }, "Yes"))).toThrow(
      "useSelectBar must be used within a <SelectBar />",
    );
  });
});
