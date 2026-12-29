import { Box, renderToString, Text } from "ink";
import { createElement as h, type ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";
import {
  Board,
  BoardContent,
  BoardFooter,
  BoardHeader,
  BoardSeparator,
  BoardStatus,
  BoardTitle,
} from "../src/cli/render/views/shared/board.tsx";
import { trimFrame } from "./utils/frame.ts";

// views/shared/board.tsx 的看板一族: 头尾自带的实线、标题和状态的样子、头里的分隔线、总和终端一样高
// 测试文件是 .ts, 组件用 createElement 拼; 帧带颜色比完整字符串
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 shared-parts.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const dim = (s: string) => `\u001b[2m${s}\u001b[22m`;
const bold = (s: string) => `\u001b[1m${s}\u001b[22m`;
const cyanBold = (s: string) => `\u001b[1m\u001b[36m${s}\u001b[39m\u001b[22m`;

/** 宽 20 时的实线: 暗色, 右边空 4 格 */
const rule = dim("─".repeat(16));

/** 拼一个看板: 头里标题和状态, 内容 lines 行, 尾里一行提示 */
const board = (rows: number, lines: string[], header: ReactNode[] = []) =>
  h(
    Board,
    { rows },
    h(
      BoardHeader,
      null,
      h(BoardTitle, null, "Title"),
      h(BoardStatus, null, "1 changed"),
      ...header,
    ),
    h(
      BoardContent,
      null,
      h(Box, { flexDirection: "column", overflow: "hidden" }, h(Text, null, lines.join("\n"))),
    ),
    h(BoardFooter, null, h(Text, null, "hint")),
  );

describe("Board", () => {
  it("draws a rule under the header and over the footer, a blank row between the three parts", () => {
    expect(trimFrame(renderToString(board(40, ["body"]), { columns: 20 }))).toBe(
      [bold("Title"), cyanBold("1 changed"), rule, "", "body", "", rule, "hint"].join("\n"),
    );
  });

  it("puts a board separator where it is placed in the header, above the header's own rule", () => {
    const frame = renderToString(
      board(40, ["body"], [h(BoardSeparator, { key: "s" }), h(Text, { key: "t" }, "tiers")]),
      { columns: 20 },
    );
    expect(frame.split("\n").slice(0, 5)).toEqual([
      bold("Title"),
      cyanBold("1 changed"),
      rule,
      "tiers",
      rule,
    ]);
  });

  it("is always as tall as the terminal: content squeezed when short, blank rows under the footer when tall", () => {
    // 9 行: 头 3、空行、内容、空行、尾 2, 内容剩 2 行
    const lines = ["a", "b", "c", "d", "e"];
    expect(renderToString(board(9, lines), { columns: 20 })).toBe(
      [bold("Title"), cyanBold("1 changed"), rule, "", "a", "b", "", rule, "hint"].join("\n"),
    );
    // 40 行: 头、内容、尾占 12 行, 下面都是空行
    expect(renderToString(board(40, lines), { columns: 20 }).split("\n")).toEqual([
      bold("Title"),
      cyanBold("1 changed"),
      rule,
      "",
      ...lines,
      "",
      rule,
      "hint",
      ...Array<string>(28).fill(""),
    ]);
  });
});
