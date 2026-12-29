import { Box, renderToString, Text, useFocusManager, useInput, useWindowSize } from "ink";
import { createElement as h, type ReactNode } from "react";
import stripAnsi from "strip-ansi";
import { describe, expect, it, vi } from "vitest";
import {
  SelectGroup,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  useSelectItem,
} from "../src/cli/render/views/shared/select-group.tsx";
import { t } from "../src/utils/i18n.ts";
import { DOWN, ESC, renderInk, SHIFT_TAB, TAB, UP } from "./utils/ink.ts";

// views/shared/select-group.tsx 的一组项: 行首的光标和加粗, 当前项跟着 Ink 的焦点走、一直看得见
// 多行项滚到哪在 scroll.test.ts 里测, 项之间的空行在 scroll-gap.test.ts 里测
// 测试文件是 .ts, 组件用 createElement 拼; 帧带颜色比完整字符串
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 shared-parts.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const bold = (s: string) => `\u001b[1m${s}\u001b[22m`;

/** 拼一行: 光标加一段字, current 是假时这一组停在别的项上 */
const row = (current: boolean, text: ReactNode) =>
  h(
    SelectGroup,
    { defaultValue: current ? "row" : "other" },
    h(SelectItem, { value: "row" }, h(SelectItemIndicator), text),
  );
const plain = (text: string) => h(Text, null, text);

describe("SelectItemIndicator", () => {
  it("draws a bold › and a space on the current row, two spaces on the others", () => {
    expect(renderToString(row(true, plain("title")))).toBe(`${bold("› ")}title`);
    expect(renderToString(row(false, plain("title")))).toBe("  title");
  });

  it("keeps its two columns when the text after it has to wrap", () => {
    // 宽 20: 后面的汉字放不下要折行, 光标那两格不被压成一格
    const text = plain("一二三四五六七八九十一二三四五六七八九十");
    expect(renderToString(row(true, text), { columns: 20 })).toBe(
      `${bold("› ")}一二三四五六七八九\n  十一二三四五六七八\n  九十`,
    );
  });
});

describe("SelectItemText", () => {
  it("is bold on the current row only, and takes Text props", () => {
    const red = (s: string) => `\u001b[31m${s}\u001b[39m`;
    const text = h(SelectItemText, { color: "red" }, "deny");
    expect(renderToString(row(true, text))).toBe(bold(`› ${red("deny")}`));
    expect(renderToString(row(false, text))).toBe(`  ${red("deny")}`);
  });
});

describe("outside the group", () => {
  /** 画出来时抛的错 */
  function thrown(node: Parameters<typeof renderToString>[0]): unknown {
    try {
      renderToString(node);
    } catch (error) {
      return error;
    }
    return undefined;
  }

  it("throws for useSelectItem outside a SelectItem and for a SelectItem outside a SelectGroup", () => {
    function Probe() {
      return h(Text, null, String(useSelectItem()));
    }
    expect(thrown(h(SelectGroup, { defaultValue: "a" }, h(Probe)))).toEqual(
      new Error("useSelectItem must be used within a <SelectItem />"),
    );
    expect(thrown(h(SelectItem, { value: "a" }, h(Text, null, "a")))).toEqual(
      new Error("useSelectGroup must be used within a <SelectGroup />"),
    );
  });
});

describe("following the focus", () => {
  /** 一项: 光标和几行字 */
  const item = (value: string, rows = 1) =>
    h(
      SelectItem,
      { key: value, value },
      h(SelectItemIndicator),
      h(
        SelectItemText,
        null,
        Array.from({ length: rows }, (_, i) => `${value}${i + 1}`).join("\n"),
      ),
    );

  /** 看板: 头、一组项、尾, ↑ ↓ 换焦点 */
  function Board({ defaultValue, children }: { defaultValue: string; children?: ReactNode }) {
    const { rows } = useWindowSize();
    const { focusNext, focusPrevious } = useFocusManager();
    useInput((_, key) => {
      if (key.downArrow) focusNext();
      if (key.upArrow) focusPrevious();
    });
    return h(
      Box,
      { flexDirection: "column", maxHeight: rows },
      h(Box, { flexShrink: 0 }, h(Text, null, "head")),
      h(SelectGroup, { defaultValue }, children),
      h(Box, { flexShrink: 0 }, h(Text, null, "foot")),
    );
  }

  const up = (n: number) => `  ↑ ${t("common.scroll.more", { count: n })}`;
  const down = (n: number) => `  ↓ ${t("common.scroll.more", { count: n })}`;
  const lines = (frame: string) => stripAnsi(frame).split("\n");

  it("keeps the current item in view and counts the rows right when the items sit several Boxes deep and take several rows", async () => {
    // 8 行内容: 直接放的 a、隔一层的 b (2 行)、隔三层的 c (3 行) 和 d、直接放的 e
    const column = (...children: ReactNode[]) => h(Box, { flexDirection: "column" }, ...children);
    const tree = [
      item("a"),
      h(Box, { key: "b" }, item("b", 2)),
      h(Box, { key: "cd" }, column(column(item("c", 3)), column(item("d")))),
      item("e"),
    ];
    // 终端 7 行: 视口 5 行
    const app = await renderInk(h(Board, { defaultValue: "a" }, tree), { columns: 40, rows: 7 });
    expect(lines(app.frame())).toEqual(["head", "› a1", "  b1", "  b2", "  c1", down(4), "foot"]);
    const walked: string[][] = [];
    for (const key of [DOWN, DOWN, DOWN, DOWN, UP, UP, UP]) {
      await app.press(key);
      // 每一帧都有光标
      expect(app.frames().filter((frame) => !frame.includes("›"))).toEqual([]);
      walked.push(lines(app.frame()));
    }
    expect(walked).toEqual([
      ["head", "  a1", "› b1", "  b2", "  c1", down(4), "foot"],
      ["head", up(3), "› c1", "  c2", "  c3", down(2), "foot"],
      ["head", up(4), "  c2", "  c3", "› d1", "  e1", "foot"],
      ["head", up(4), "  c2", "  c3", "  d1", "› e1", "foot"],
      ["head", up(4), "  c2", "  c3", "› d1", "  e1", "foot"],
      ["head", up(3), "› c1", "  c2", "  c3", down(2), "foot"],
      ["head", up(1), "› b1", "  b2", "  c1", down(4), "foot"],
    ]);
    app.unmount();
  });

  it("starts on defaultValue, with the cursor in the first frame", async () => {
    const app = await renderInk(h(Board, { defaultValue: "b" }, item("a"), item("b")), {
      columns: 40,
      rows: 10,
    });
    expect([...new Set(app.frames().map((frame) => lines(frame).join("\n")))]).toEqual([
      ["head", "  a1", "› b1", "foot"].join("\n"),
    ]);
    app.unmount();
  });

  it("leaves Tab and Esc to the board: they do not move or clear the focus", async () => {
    const app = await renderInk(h(Board, { defaultValue: "a" }, item("a"), item("b"), item("c")), {
      columns: 40,
      rows: 10,
    });
    await app.press(DOWN);
    const before = app.frame();
    expect(lines(before)).toEqual(["head", "  a1", "› b1", "  c1", "foot"]);
    for (const key of [TAB, SHIFT_TAB, ESC]) {
      await app.press(key);
      expect(app.frame()).toBe(before);
    }
    await app.press(DOWN);
    expect(lines(app.frame())).toEqual(["head", "  a1", "  b1", "› c1", "foot"]);
    app.unmount();
  });
});
