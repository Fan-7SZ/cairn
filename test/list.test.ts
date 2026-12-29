import { renderToString, Text } from "ink";
import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  List,
  ListItem,
  ListItemContent,
  ListItemTitle,
} from "../src/cli/render/views/shared/list.tsx";

// views/shared/list.tsx 的列表一族: 项怎么排、内容折行对齐哪里、列表的竖线、间距和分隔线
// 测试文件是 .ts, 组件用 createElement 拼; 帧带颜色比完整字符串
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 shared-parts.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const dim = (s: string) => `\u001b[2m${s}\u001b[22m`;

/** 拼一项: 前面的东西 (可以没有) 加一行内容 */
const item = (front: string | null, title: string, gap?: number) =>
  h(
    ListItem,
    { gap },
    front === null ? null : h(Text, null, front),
    h(ListItemContent, null, h(ListItemTitle, null, title)),
  );

describe("ListItem", () => {
  it("puts one space between the blocks, or as many as gap says", () => {
    expect(renderToString(item("1.", "aaaa"))).toBe("1. aaaa");
    expect(renderToString(item("1.", "aaaa", 2))).toBe("1.  aaaa");
  });

  it("lines up the wrapped lines of the content under the content's start", () => {
    expect(renderToString(item("T1", "aaaa bbbb cccc"), { columns: 10 })).toBe(
      "T1 aaaa\n   bbbb\n   cccc",
    );
    expect(renderToString(item("T1", "aaaa bbbb cccc", 2), { columns: 11 })).toBe(
      "T1  aaaa\n    bbbb\n    cccc",
    );
  });

  it("gives the content all of the width when nothing is in front", () => {
    expect(renderToString(item(null, "aaaa bbbb cccc"), { columns: 9 })).toBe("aaaa bbbb\ncccc");
  });

  it("stacks a block under the first line of the content, at the content's start", () => {
    const group = h(
      ListItem,
      null,
      h(Text, null, "1."),
      h(
        ListItemContent,
        null,
        h(ListItemTitle, null, "card"),
        h(List, null, item(null, "task a"), item(null, "task b")),
      ),
    );
    expect(renderToString(group)).toBe("1. card\n   task a\n   task b");
  });
});

describe("ListItemTitle", () => {
  it("drops the spaces a wrap leaves at the start of a line", () => {
    expect(renderToString(h(ListItemTitle, null, "aaaa   bbbb"), { columns: 6 })).toBe(
      "aaaa\nbbbb",
    );
  });
});

describe("List", () => {
  it("stacks the items, with gap empty lines between them", () => {
    expect(renderToString(h(List, null, item(null, "a"), item(null, "b")))).toBe("a\nb");
    expect(renderToString(h(List, { gap: 1 }, item(null, "a"), item(null, "b")))).toBe("a\n\nb");
  });

  it("hangs the items under a dim bar", () => {
    expect(renderToString(h(List, { bars: true }, item(null, "a"), item("1.", "b")))).toBe(
      `${dim("│")}  a\n${dim("│")}  1. b`,
    );
  });

  it("draws a dim dashed line before every item but the first, at most 40 wide", () => {
    const line = (width: number) => dim("-".repeat(width));
    const three = h(List, { separator: true }, item(null, "a"), item(null, "b"), item(null, "c"));
    expect(renderToString(three, { columns: 60 })).toBe(`a\n${line(40)}\nb\n${line(40)}\nc`);
    expect(renderToString(three, { columns: 20 })).toBe(`a\n${line(20)}\nb\n${line(20)}\nc`);
  });

  it("counts only the items that are drawn when placing the lines", () => {
    const list = h(List, { separator: true }, false, item(null, "a"), null, item(null, "b"));
    expect(renderToString(list)).toBe(`a\n${dim("-".repeat(40))}\nb`);
  });
});
