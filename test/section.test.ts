import { renderToString, Text } from "ink";
import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Section,
  SectionContent,
  SectionDescription,
  SectionHeader,
  SectionTitle,
} from "../src/cli/render/views/shared/section.tsx";

// views/shared/section.tsx 的一段: 段头、虚线、说明、挂竖线的内容
// 测试文件是 .ts, 组件用 createElement 拼; 帧带颜色比完整字符串
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 shared-parts.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const dim = (s: string) => `\u001b[2m${s}\u001b[22m`;

/** 拼一段: 只有标题的段头加一行内容 */
const section = (props: object | null) =>
  h(
    Section,
    props,
    h(SectionHeader, null, h(SectionTitle, null, "materials")),
    h(SectionContent, null, h(Text, null, "x")),
  );

describe("Section", () => {
  it("puts the content right under the header, or gap empty lines below it", () => {
    expect(renderToString(section(null))).toBe("materials\nx");
    expect(renderToString(section({ gap: 1 }))).toBe("materials\n\nx");
  });
});

describe("SectionHeader", () => {
  it("draws a dashed line under itself when asked, at most 80 wide", () => {
    const header = h(SectionHeader, { divider: true }, h(SectionTitle, null, "product docs"));
    expect(renderToString(header, { columns: 100 })).toBe(`product docs\n${"-".repeat(80)}`);
    expect(renderToString(header, { columns: 30 })).toBe(`product docs\n${"-".repeat(30)}`);
    expect(renderToString(h(SectionHeader, { divider: true }), { columns: 30 })).toBe(
      "-".repeat(30),
    );
  });

  it("draws no line by default", () => {
    expect(renderToString(h(SectionHeader, null, h(SectionTitle, null, "t")))).toBe("t");
  });
});

describe("SectionDescription", () => {
  it("is dim and takes the padding it is given", () => {
    expect(renderToString(h(SectionDescription, { paddingLeft: 3 }, "about"))).toBe(
      `   ${dim("about")}`,
    );
  });
});

describe("SectionContent", () => {
  it("hangs the content under a dim bar when asked", () => {
    expect(renderToString(h(SectionContent, { bars: true }, h(Text, null, "x")))).toBe(
      `${dim("│")}  x`,
    );
    expect(renderToString(h(SectionContent, null, h(Text, null, "x")))).toBe("x");
  });

  it("draws the bar along its padding too", () => {
    const content = h(SectionContent, { bars: true, paddingTop: 1 }, h(Text, null, "x"));
    expect(renderToString(content)).toBe(`${dim("│")}\n${dim("│")}  x`);
  });
});
