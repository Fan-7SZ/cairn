import { Box, renderToString, Text, useFocusManager, useInput, useWindowSize } from "ink";
import { createElement as h, type ReactNode, useState } from "react";
import { describe, expect, it, vi } from "vitest";
import { scrollRange } from "../src/cli/render/views/shared/scroll.tsx";
import { SelectGroup, SelectItem } from "../src/cli/render/views/shared/select-group.tsx";
import { t } from "../src/utils/i18n.ts";
import { renderInk } from "./utils/ink.ts";

// 滚动区跟着光标滚的偏移规则 (每项一行的帧在 config-board.test.ts 里测)
// 多行项的帧在这里测: 测试文件是 .ts, 组件用 createElement 拼; 帧带颜色比完整字符串
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 config-board.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const dim = (s: string) => `\u001b[2m${s}\u001b[22m`;

/** 每项一行时算出滚动偏移 */
function scrollOffset(total: number, cursor: number, rows: number, offset: number) {
  return scrollRange(total, rows, offset, { start: cursor, end: cursor + 1 });
}

/** [偏移, ↑ 的数, ↓ 的数] 写成 scrollOffset 的返回值 */
const results = (rows: [number, number, number][]) =>
  rows.map(([offset, above, below]) => ({ offset, above, below }));

// 提示按需占行: 偏移大于 0 顶上才占一行 ↑, 下面还有行底下才占一行 ↓; 视口不到 3 行时不画提示, 几行都给内容
// above / below 是提示上的数, 0 就不画那一行; 最大偏移视口不到 3 行时 total - rows, 否则 total - (rows - 1)
describe("scrollOffset", () => {
  // 一共 20 行, 视口 7 行: 偏移 0 时内容 6 行加 ↓, 中间 ↑、内容 5 行、↓, 到底 ↑ 加内容 6 行; 最大偏移 14
  const total = 20;

  it("returns offset 0 with nothing above or below when everything fits", () => {
    expect(scrollOffset(7, 6, 7, 3)).toEqual({ offset: 0, above: 0, below: 0 });
    expect(scrollOffset(7, 0, 8, 0)).toEqual({ offset: 0, above: 0, below: 0 });
  });

  it("keeps no hint row on top at offset 0: six rows and ↓", () => {
    expect(scrollOffset(total, 0, 7, 0)).toEqual({ offset: 0, above: 0, below: 14 });
    expect(scrollOffset(total, 5, 7, 0)).toEqual({ offset: 0, above: 0, below: 14 });
  });

  it("jumps from 0 to 2 when the cursor walks out of the window and ↑ takes a row", () => {
    expect(scrollOffset(total, 6, 7, 0)).toEqual({ offset: 2, above: 2, below: 13 });
  });

  it("counts both sides for a cursor in the middle", () => {
    // 从顶上来到第 10 行: 窗口 5 行, 底边刚好到第 10 行
    expect(scrollOffset(total, 10, 7, 0)).toEqual({ offset: 6, above: 6, below: 9 });
  });

  it("keeps no hint row below at the last row: ↑ and six rows", () => {
    expect(scrollOffset(total, 19, 7, 0)).toEqual({ offset: 14, above: 14, below: 0 });
  });

  it("brings ↓ back when the cursor walks up out of the window from the bottom", () => {
    expect(scrollOffset(total, 13, 7, 14)).toEqual({ offset: 13, above: 13, below: 2 });
  });

  it("moves the offset only as far as the cursor needs", () => {
    // 窗口是第 6 到 10 行
    expect(scrollOffset(total, 9, 7, 6)).toEqual({ offset: 6, above: 6, below: 9 });
    expect(scrollOffset(total, 6, 7, 6)).toEqual({ offset: 6, above: 6, below: 9 });
    expect(scrollOffset(total, 10, 7, 6)).toEqual({ offset: 6, above: 6, below: 9 });
    // 往下走出一行, 挪一行; 往上走出一行, 也挪一行
    expect(scrollOffset(total, 11, 7, 6)).toEqual({ offset: 7, above: 7, below: 8 });
    expect(scrollOffset(total, 5, 7, 6)).toEqual({ offset: 5, above: 5, below: 10 });
    // 往下跳三行, 挪到光标刚好在底边
    expect(scrollOffset(total, 13, 7, 6)).toEqual({ offset: 9, above: 9, below: 6 });
  });

  it("walks down row by row from the top: 0 six times, then 2, 3 … 14", () => {
    const walked: { offset: number; above: number; below: number }[] = [];
    let offset = 0;
    for (let cursor = 0; cursor < total; cursor++) {
      const result = scrollOffset(total, cursor, 7, offset);
      walked.push(result);
      offset = result.offset;
    }
    expect(walked).toEqual(
      results([
        [0, 0, 14],
        [0, 0, 14],
        [0, 0, 14],
        [0, 0, 14],
        [0, 0, 14],
        [0, 0, 14],
        [2, 2, 13],
        [3, 3, 12],
        [4, 4, 11],
        [5, 5, 10],
        [6, 6, 9],
        [7, 7, 8],
        [8, 8, 7],
        [9, 9, 6],
        [10, 10, 5],
        [11, 11, 4],
        [12, 12, 3],
        [13, 13, 2],
        [14, 14, 0],
        [14, 14, 0],
      ]),
    );
  });

  it("walks up row by row from the bottom: 14 six times, then 13, 12 … 0", () => {
    const walked: { offset: number; above: number; below: number }[] = [];
    let offset = 14;
    for (let cursor = total - 1; cursor >= 0; cursor--) {
      const result = scrollOffset(total, cursor, 7, offset);
      walked.push(result);
      offset = result.offset;
    }
    expect(walked).toEqual(
      results([
        [14, 14, 0],
        [14, 14, 0],
        [14, 14, 0],
        [14, 14, 0],
        [14, 14, 0],
        [14, 14, 0],
        [13, 13, 2],
        [12, 12, 3],
        [11, 11, 4],
        [10, 10, 5],
        [9, 9, 6],
        [8, 8, 7],
        [7, 7, 8],
        [6, 6, 9],
        [5, 5, 10],
        [4, 4, 11],
        [3, 3, 12],
        [2, 2, 13],
        [1, 1, 14],
        [0, 0, 14],
      ]),
    );
  });

  it("pulls a stale offset back so the window never runs past the last row", () => {
    expect(scrollOffset(total, 16, 7, 18)).toEqual({ offset: 14, above: 14, below: 0 });
    // 视口 2 行时最大偏移是 total - rows: 1 行视口里滚到最后一条 (偏移 2) 再拉到 2 行, 拉回到 1, 画后两条
    expect(scrollOffset(3, 2, 2, 2)).toEqual({ offset: 1, above: 0, below: 0 });
  });

  it("shows only the side with more at the top, middle and bottom of a 3-row viewport", () => {
    // config 的 card 组 18 条: 两条命令加 ↓ 16 more; 中间 ↑、光标行、↓; 到底 ↑ 加最后两条
    expect(scrollOffset(18, 0, 3, 0)).toEqual({ offset: 0, above: 0, below: 16 });
    expect(scrollOffset(18, 5, 3, 0)).toEqual({ offset: 5, above: 5, below: 12 });
    expect(scrollOffset(18, 17, 3, 5)).toEqual({ offset: 16, above: 16, below: 0 });
  });

  it("draws no hints and two content rows when the viewport is 2 rows", () => {
    // config 截图里的 project 组 3 条: 光标在头两条时画头两条; 到底画后两条, 最大偏移 total - rows
    expect(scrollOffset(3, 0, 2, 0)).toEqual({ offset: 0, above: 0, below: 0 });
    expect(scrollOffset(3, 1, 2, 0)).toEqual({ offset: 0, above: 0, below: 0 });
    expect(scrollOffset(3, 2, 2, 1)).toEqual({ offset: 1, above: 0, below: 0 });
    // 光标跑出窗口才挪, 挪到它刚好在底边
    expect(scrollOffset(total, 4, 2, 0)).toEqual({ offset: 3, above: 0, below: 0 });
  });

  it("draws only the cursor row when the viewport is 1 row", () => {
    expect(scrollOffset(3, 0, 1, 0)).toEqual({ offset: 0, above: 0, below: 0 });
    expect(scrollOffset(3, 2, 1, 0)).toEqual({ offset: 2, above: 0, below: 0 });
    expect(scrollOffset(total, 4, 1, 0)).toEqual({ offset: 4, above: 0, below: 0 });
  });
});

describe("scrollRange", () => {
  // 一共 20 行; 视口 7 行: 偏移 0 时内容 6 行, 中间 5 行, 到底 6 行; 最大偏移 14
  const total = 20;

  it("returns offset 0 with nothing above or below when everything fits", () => {
    expect(scrollRange(7, 7, 3, { start: 4, end: 7 })).toEqual({ offset: 0, above: 0, below: 0 });
    expect(scrollRange(7, 8, 0, { start: 0, end: 7 })).toEqual({ offset: 0, above: 0, below: 0 });
  });

  it("keeps the offset while the cursor rows are all in the window", () => {
    // 窗口是第 6 到 10 行
    expect(scrollRange(total, 7, 6, { start: 6, end: 11 })).toEqual({
      offset: 6,
      above: 6,
      below: 9,
    });
    expect(scrollRange(total, 7, 6, { start: 7, end: 10 })).toEqual({
      offset: 6,
      above: 6,
      below: 9,
    });
  });

  it("moves up only as far as the first cursor row when the cursor is above the window", () => {
    expect(scrollRange(total, 7, 6, { start: 3, end: 5 })).toEqual({
      offset: 3,
      above: 3,
      below: 12,
    });
    // 只露出一半也一样
    expect(scrollRange(total, 7, 6, { start: 5, end: 8 })).toEqual({
      offset: 5,
      above: 5,
      below: 10,
    });
  });

  it("moves down only as far as the last cursor row when the cursor is below the window", () => {
    expect(scrollRange(total, 7, 6, { start: 10, end: 13 })).toEqual({
      offset: 8,
      above: 8,
      below: 7,
    });
    expect(scrollRange(total, 7, 6, { start: 14, end: 16 })).toEqual({
      offset: 11,
      above: 11,
      below: 4,
    });
  });

  it("moves again when ↑ takes a row away after the first move", () => {
    // 偏移 0 时窗口 6 行, 挪到 2 后 ↑ 占一行只剩 5 行, 光标的最后一行又跑出去, 再挪到 3
    expect(scrollRange(total, 7, 0, { start: 6, end: 8 })).toEqual({
      offset: 3,
      above: 3,
      below: 12,
    });
  });

  it("puts the top of the window on the first cursor row when the cursor is taller than the window", () => {
    // 中间 5 行, 光标 7 行: 从上面、下面、窗口里来都对齐它的第一行
    expect(scrollRange(total, 7, 0, { start: 8, end: 15 })).toEqual({
      offset: 8,
      above: 8,
      below: 7,
    });
    expect(scrollRange(total, 7, 12, { start: 8, end: 15 })).toEqual({
      offset: 8,
      above: 8,
      below: 7,
    });
    expect(scrollRange(total, 7, 9, { start: 8, end: 15 })).toEqual({
      offset: 8,
      above: 8,
      below: 7,
    });
    // 视口 2 行时不画提示, 两行的光标正好放下
    expect(scrollRange(total, 2, 0, { start: 4, end: 6 })).toEqual({
      offset: 4,
      above: 0,
      below: 0,
    });
  });

  it("pulls a stale offset back so the window never runs past the last row", () => {
    expect(scrollRange(total, 7, 18, { start: 16, end: 18 })).toEqual({
      offset: 14,
      above: 14,
      below: 0,
    });
    // 最后一项 6 行: 到底时底下没有提示, 窗口 6 行刚好放下它
    expect(scrollRange(total, 7, 0, { start: 14, end: 20 })).toEqual({
      offset: 14,
      above: 14,
      below: 0,
    });
    // 最后一项 7 行, 比窗口高: 顶边对齐它的第一行, 底下还有 2 行
    expect(scrollRange(total, 7, 0, { start: 13, end: 20 })).toEqual({
      offset: 13,
      above: 13,
      below: 2,
    });
  });
});

describe("SelectGroup with multi-line items", () => {
  /** 一项, 值是 value */
  const item = (value: string | number, children: ReactNode) =>
    h(SelectItem, { key: value, value: String(value) }, children);
  /** 几项, 值是第几项 */
  const list = (texts: string[]) => texts.map((s, i) => item(i, h(Text, null, s)));
  // 6 项 8 行: 第 3 项 (c) 占 3 行
  const items = list(["a", "b", "c1\nc2\nc3", "d", "e", "f"]);

  /** 外壳: 头、一组项、尾竖着排, 根 maxHeight 是终端行数; 头尾 flexShrink 0, 只让这一组被压 */
  const shell = (rows: number, defaultValue: string, children: ReactNode) =>
    h(
      Box,
      { flexDirection: "column", maxHeight: rows },
      h(Box, { flexShrink: 0 }, h(Text, null, "head")),
      h(SelectGroup, { defaultValue }, children),
      h(Box, { flexShrink: 0 }, h(Text, null, "foot")),
    );

  /** 一开始就停在第 cursor 项的一帧 */
  const frame = (rows: number, cursor: number, children: ReactNode[] = items, columns = 40) =>
    renderToString(shell(rows, String(cursor), children), { columns });

  const up = (n: number) => `  ${dim(`↑ ${t("common.scroll.more", { count: n })}`)}`;
  const down = (n: number) => `  ${dim(`↓ ${t("common.scroll.more", { count: n })}`)}`;

  // 终端 8 行: 头尾各一行, 视口 6 行
  it("counts rows, not items, in the hints, with a hint row only on the side with more", () => {
    // 光标在顶上: 内容 5 行加 ↓; 光标在底下: ↑ 加内容 5 行
    expect(frame(8, 0)).toBe(["head", "a", "b", "c1", "c2", "c3", down(3), "foot"].join("\n"));
    expect(frame(8, 5)).toBe(["head", up(3), "c2", "c3", "d", "e", "f", "foot"].join("\n"));
  });

  it("keeps every row of the cursor item in view", () => {
    // c 的三行在偏移 0 的窗口里放得下, 不挪
    expect(frame(8, 2)).toBe(["head", "a", "b", "c1", "c2", "c3", down(3), "foot"].join("\n"));
    // 从顶上来到 d: ↑ 出现后窗口只剩 4 行, 挪到 d 刚好在底边
    expect(frame(8, 3)).toBe(["head", up(2), "c1", "c2", "c3", "d", down(2), "foot"].join("\n"));
  });

  it("shows the first rows of a cursor item taller than the window", () => {
    // 终端 6 行: 视口 4 行, 上下都有提示时中间 2 行, c 有 3 行
    expect(frame(6, 2)).toBe(["head", up(2), "c1", "c2", down(4), "foot"].join("\n"));
  });

  it("counts the rows of an item wrapped by the width", () => {
    // 10 列: b 折成 3 行, 一共 7 行; 终端 7 行: 视口 5 行, 偏移 0 时内容 4 行放得下 a 和 b
    const wrapped = list(["a", "bbbbbb bbbbbb bbbbbb", "c", "d", "e"]);
    expect(frame(7, 1, wrapped, 10)).toBe(
      ["head", "a", "bbbbbb", "bbbbbb", "bbbbbb", down(3), "foot"].join("\n"),
    );
  });

  it("shows only the side with more at the top, middle and bottom of a 3-row viewport", () => {
    // 终端 5 行: 视口 3 行
    expect(frame(5, 0)).toBe(["head", "a", "b", down(6), "foot"].join("\n"));
    expect(frame(5, 3)).toBe(["head", up(5), "d", down(2), "foot"].join("\n"));
    // 光标那一项 (c, 3 行) 比中间 1 行高: 顶边对齐它的第一行
    expect(frame(5, 2)).toBe(["head", up(2), "c1", down(5), "foot"].join("\n"));
    expect(frame(5, 5)).toBe(["head", up(6), "e", "f", "foot"].join("\n"));
  });

  it("draws no hints and two content rows in a 2-row viewport", () => {
    // 终端 4 行: 视口 2 行
    expect(frame(4, 0)).toBe(["head", "a", "b", "foot"].join("\n"));
    expect(frame(4, 3)).toBe(["head", "c3", "d", "foot"].join("\n"));
    // 光标那一项 (c, 3 行) 比视口高: 顶边对齐它的第一行
    expect(frame(4, 2)).toBe(["head", "c1", "c2", "foot"].join("\n"));
    expect(frame(4, 5)).toBe(["head", "e", "f", "foot"].join("\n"));
  });

  it("draws only the cursor row in a 1-row viewport", () => {
    // 终端 3 行: 视口 1 行
    expect(frame(3, 0)).toBe(["head", "a", "foot"].join("\n"));
    expect(frame(3, 3)).toBe(["head", "d", "foot"].join("\n"));
    expect(frame(3, 2)).toBe(["head", "c1", "foot"].join("\n"));
    expect(frame(3, 5)).toBe(["head", "f", "foot"].join("\n"));
  });

  it("draws every row as is, without hints, when they fit", () => {
    const fits = ["head", "a", "b", "c1", "c2", "c3", "d", "e", "f", "foot"].join("\n");
    expect(frame(20, 2)).toBe(fits);
    // 刚好放下: 头尾加 8 行
    expect(frame(10, 5)).toBe(fits);
  });

  it("moves the window down when the cursor item at its bottom grows a row", async () => {
    // 按一次键挪到下一步: 光标 0 → 1 → 3 (总行数不变), 再把 d 换成两行 (8 → 9), 窗口跟着往下挪一行
    const steps = [
      { cursor: "0", d: "d" },
      { cursor: "1", d: "d" },
      { cursor: "3", d: "d" },
      { cursor: "3", d: "d1\nd2" },
    ];
    function Driver() {
      const [step, setStep] = useState(0);
      const { focus } = useFocusManager();
      useInput(() => {
        setStep(step + 1);
        focus(steps[step + 1].cursor);
      });
      return shell(8, "0", list(["a", "b", "c1\nc2\nc3", steps[step].d, "e", "f"]));
    }
    const app = await renderInk(h(Driver), { columns: 40, rows: 8 });
    await app.press("x", "x", "x");
    expect(app.frame()).toBe(["head", up(3), "c2", "c3", "d1", "d2", down(2), "foot"].join("\n"));
    app.unmount();
  });

  /** 每按一次键把焦点换到 cursors 的下一个, 一开始停在第一个 */
  function Walk({ cursors, children }: { cursors: (string | number)[]; children: ReactNode }) {
    const { rows } = useWindowSize();
    const [step, setStep] = useState(0);
    const { focus } = useFocusManager();
    useInput(() => {
      setStep(step + 1);
      focus(String(cursors[step + 1]));
    });
    return shell(rows, String(cursors[0]), children);
  }

  /** 光标依次挪过 cursors, 返回最后一帧 */
  async function walk(rows: number, cursors: (string | number)[], children: ReactNode[]) {
    const app = await renderInk(h(Walk, { cursors, children }), { columns: 40, rows });
    for (const _ of cursors.slice(1)) await app.press("x");
    const out = app.frame();
    app.unmount();
    return out;
  }

  // 光标是项里的一段: 一项 t 占 10 行, 比视口高; 5 项 14 行, a、b 在第 0、1 行, t1 … t10 在第 2 到 11 行, c、d 在第 12、13 行
  // t 里面每段又是一项, 几行一段按用例给
  const tall = (...spans: string[]) => [
    item("a", h(Text, null, "a")),
    item("b", h(Text, null, "b")),
    item(
      "t",
      h(
        Box,
        { flexDirection: "column" },
        spans.map((span) => item(span, h(Text, null, span))),
      ),
    ),
    item("c", h(Text, null, "c")),
    item("d", h(Text, null, "d")),
  ];

  // 终端 8 行: 视口 6 行
  it("follows a span in the middle of an item taller than the window, not the item's first row", async () => {
    const t56 = tall("t1\nt2\nt3\nt4", "t5\nt6", "t7\nt8\nt9\nt10");
    // 光标是整个 t 时顶边对齐 t1
    expect(await walk(8, ["a", "t"], t56)).toBe(
      ["head", up(2), "t1", "t2", "t3", "t4", down(8), "foot"].join("\n"),
    );
    // 一段是 t5、t6 (第 6、7 行): 从顶上来, 挪到 t6 刚好在底边
    expect(await walk(8, ["a", "t5\nt6"], t56)).toBe(
      ["head", up(4), "t3", "t4", "t5", "t6", down(6), "foot"].join("\n"),
    );
    // 从底下来 (光标先在 d, 偏移 9), 挪到 t5 刚好在顶边
    expect(await walk(8, ["a", "d", "t5\nt6"], t56)).toBe(
      ["head", up(6), "t5", "t6", "t7", "t8", down(4), "foot"].join("\n"),
    );
  });

  it("moves the window down as little as needed when the span moves down within the same item", async () => {
    const rows = tall(...Array.from({ length: 10 }, (_, i) => `t${i + 1}`));
    // 一段是 t5 一行: 窗口是 t2 到 t5
    expect(await walk(8, ["a", "t5"], rows)).toBe(
      ["head", up(3), "t2", "t3", "t4", "t5", down(7), "foot"].join("\n"),
    );
    // 往下一行到 t6: 窗口也只挪一行
    expect(await walk(8, ["a", "t5", "t6"], rows)).toBe(
      ["head", up(4), "t3", "t4", "t5", "t6", down(6), "foot"].join("\n"),
    );
    // 往下跳四行到 t9: 挪到 t9 刚好在底边
    expect(await walk(8, ["a", "t5", "t9"], rows)).toBe(
      ["head", up(7), "t6", "t7", "t8", "t9", down(3), "foot"].join("\n"),
    );
  });
});
