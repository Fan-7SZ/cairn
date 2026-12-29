import { Box, renderToString, Text, useInput, useWindowSize } from "ink";
import { createElement as h, type ReactNode } from "react";
import stringWidth from "string-width";
import stripAnsi from "strip-ansi";
import { describe, expect, it, vi } from "vitest";
import { ItemLabel, MaterialLabel } from "../src/cli/render/views/items.tsx";
import { Disabled } from "../src/cli/render/views/shared/disabled.tsx";
import { Hint, Hints } from "../src/cli/render/views/shared/hints.tsx";
import { NO_WRAP, renderPage } from "../src/cli/render/views/shared/page.tsx";
import { ScrollArea, scrollRange } from "../src/cli/render/views/shared/scroll.tsx";
import { Separator } from "../src/cli/render/views/shared/separator.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableColumns,
  TableRow,
} from "../src/cli/render/views/shared/table.tsx";
import { Badge, Id, Wrapped } from "../src/cli/render/views/shared/units.tsx";
import { t } from "../src/utils/i18n.ts";
import { DOWN, renderInk, UP } from "./utils/ink.ts";

// views/shared 里不认识业务的零件: 按键滚动的偏移规则, 和 ScrollArea、Hints、Separator、Disabled、ItemLabel、Table、Wrapped 的帧
// 测试文件是 .ts, 组件用 createElement 拼; 帧带颜色比完整字符串
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 config-board.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const dim = (s: string) => `\u001b[2m${s}\u001b[22m`;
const struck = (s: string) => `\u001b[9m\u001b[2m${s}\u001b[22m\u001b[29m`;

describe("scrollRange without a cursor", () => {
  // 提示按需占行: 偏移大于 0 顶上才占一行 ↑, 下面还有行底下才占一行 ↓; 视口不到 3 行时不画提示, 几行都给内容
  // above / below 是提示上的数, 0 就不画那一行; 最大偏移: 视口不到 3 行时 total - rows, 否则 total - (rows - 1)
  // 一共 10 行, 视口 6 行: 偏移 0 时内容 5 行加 ↓, 中间 ↑、内容 4 行、↓, 到底 ↑ 加内容 5 行; 最大偏移 5
  const total = 10;

  it("returns all zeros when everything fits", () => {
    expect(scrollRange(5, 7, 0)).toEqual({ offset: 0, above: 0, below: 0 });
    expect(scrollRange(5, 7, 3)).toEqual({ offset: 0, above: 0, below: 0 });
  });

  it("returns all zeros when the content exactly fills the viewport", () => {
    expect(scrollRange(7, 7, 2)).toEqual({ offset: 0, above: 0, below: 0 });
  });

  it("scrolls once the content is one row taller than the viewport", () => {
    expect(scrollRange(8, 7, 0)).toEqual({ offset: 0, above: 0, below: 2 });
  });

  it("shows the first rows and ↓ at offset 0, with no hint row on top", () => {
    expect(scrollRange(total, 6, 0)).toEqual({ offset: 0, above: 0, below: 5 });
  });

  it("puts ↑ in place of the first row at offset 1, with no new row below", () => {
    expect(scrollRange(total, 6, 1)).toEqual({ offset: 1, above: 1, below: 5 });
  });

  it("counts both sides in the middle", () => {
    expect(scrollRange(total, 6, 4)).toEqual({ offset: 4, above: 4, below: 2 });
  });

  it("shows ↑ and the last rows at the max offset, with no hint row below", () => {
    expect(scrollRange(total, 6, 5)).toEqual({ offset: 5, above: 5, below: 0 });
  });

  it("clamps an offset past either end", () => {
    expect(scrollRange(total, 6, 100)).toEqual({ offset: 5, above: 5, below: 0 });
    expect(scrollRange(total, 6, -3)).toEqual({ offset: 0, above: 0, below: 5 });
  });

  it("shows only the side with more at the top, middle and bottom of a 3-row viewport", () => {
    expect(scrollRange(total, 3, 0)).toEqual({ offset: 0, above: 0, below: 8 });
    expect(scrollRange(total, 3, 4)).toEqual({ offset: 4, above: 4, below: 5 });
    expect(scrollRange(total, 3, 8)).toEqual({ offset: 8, above: 8, below: 0 });
  });

  it("draws no hints in a 2-row viewport, with the last two rows at the bottom", () => {
    expect(scrollRange(total, 2, 0)).toEqual({ offset: 0, above: 0, below: 0 });
    expect(scrollRange(total, 2, 3)).toEqual({ offset: 3, above: 0, below: 0 });
    expect(scrollRange(total, 2, 9)).toEqual({ offset: 8, above: 0, below: 0 });
  });

  it("draws only the offset row in a 1-row viewport", () => {
    expect(scrollRange(total, 1, 0)).toEqual({ offset: 0, above: 0, below: 0 });
    expect(scrollRange(total, 1, 4)).toEqual({ offset: 4, above: 0, below: 0 });
    expect(scrollRange(total, 1, 9)).toEqual({ offset: 9, above: 0, below: 0 });
  });
});

describe("ScrollArea", () => {
  /** 外壳: 头、滚动区、尾竖着排, 根 maxHeight 是终端行数; 头尾 flexShrink 0, 只让滚动区被压 */
  function Shell({ lines, isActive }: { lines: number; isActive?: boolean }) {
    const { rows } = useWindowSize();
    return h(
      Box,
      { flexDirection: "column", maxHeight: rows },
      h(Box, { flexShrink: 0 }, h(Text, null, "head")),
      h(
        ScrollArea,
        { isActive },
        Array.from({ length: lines }, (_, i) => h(Text, { key: i }, `line ${i + 1}`)),
      ),
      h(Box, { flexShrink: 0 }, h(Text, null, "foot")),
    );
  }

  /** 12 行内容一次送进 offset 个 ↓ 之后的一帧 */
  async function frame(rows: number, offset: number): Promise<string> {
    const app = await renderInk(h(Shell, { lines: 12 }), { columns: 40, rows });
    if (offset > 0) await app.press(DOWN.repeat(offset));
    const out = app.frame();
    app.unmount();
    return out;
  }

  const body = (from: number, to: number) =>
    Array.from({ length: to - from + 1 }, (_, i) => `line ${from + i}`);

  const up = (n: number) => dim(`↑ ${t("common.scroll.more", { count: n })}`);
  const down = (n: number) => dim(`↓ ${t("common.scroll.more", { count: n })}`);

  // 终端 8 行: 头尾各一行, 视口 6 行, 最大偏移 12 - 5 = 7
  it("shows the first rows and ↓ at offset 0, with no hint row on top", async () => {
    expect(await frame(8, 0)).toBe(["head", ...body(1, 5), down(7), "foot"].join("\n"));
  });

  it("counts both sides in the middle", async () => {
    expect(await frame(8, 3)).toBe(["head", up(3), ...body(4, 7), down(5), "foot"].join("\n"));
  });

  it("shows ↑ and the last rows at the max offset, with no hint row below", async () => {
    expect(await frame(8, 7)).toBe(["head", up(7), ...body(8, 12), "foot"].join("\n"));
  });

  it("stops at the max offset when scrolled past the end", async () => {
    expect(await frame(8, 100)).toBe(await frame(8, 7));
  });

  it("shows only the side with more at the top, middle and bottom of a 3-row viewport", async () => {
    // 终端 5 行: 视口 3 行, 最大偏移 10
    expect(await frame(5, 0)).toBe(["head", ...body(1, 2), down(10), "foot"].join("\n"));
    expect(await frame(5, 4)).toBe(["head", up(4), "line 5", down(7), "foot"].join("\n"));
    expect(await frame(5, 10)).toBe(["head", up(10), ...body(11, 12), "foot"].join("\n"));
  });

  it("draws no hints and two content rows in a 2-row viewport, with the last two rows at the bottom", async () => {
    // 终端 4 行: 视口 2 行, 最大偏移 10
    expect(await frame(4, 0)).toBe(["head", ...body(1, 2), "foot"].join("\n"));
    expect(await frame(4, 4)).toBe(["head", ...body(5, 6), "foot"].join("\n"));
    expect(await frame(4, 11)).toBe(["head", ...body(11, 12), "foot"].join("\n"));
  });

  it("draws only the offset row in a 1-row viewport", async () => {
    // 终端 3 行: 视口 1 行, 最大偏移 11
    expect(await frame(3, 0)).toBe(["head", "line 1", "foot"].join("\n"));
    expect(await frame(3, 4)).toBe(["head", "line 5", "foot"].join("\n"));
    expect(await frame(3, 11)).toBe(["head", "line 12", "foot"].join("\n"));
  });

  it("draws the content as is, without hints, when it fits", async () => {
    const fits = ["head", ...body(1, 12), "foot"].join("\n");
    expect(await frame(20, 0)).toBe(fits);
    // 刚好放下: 头尾加 12 行
    expect(await frame(14, 3)).toBe(fits);
  });

  it("keeps the offset when the terminal gets shorter and the viewport drops from 3 rows to 2", async () => {
    // 13 行内容, 终端 5 行 (视口 3 行) 按 5 次 ↓ 到偏移 5, 再调到 4 行 (视口 2 行)
    const app = await renderInk(h(Shell, { lines: 13 }), { columns: 40, rows: 5 });
    await app.press(DOWN, DOWN, DOWN, DOWN, DOWN);
    await app.resize(40, 4);
    const out = app.frame();
    app.unmount();
    expect(out).toBe(["head", ...body(6, 7), "foot"].join("\n"));
  });

  it("scrolls one row with ↓ and back with ↑", async () => {
    const app = await renderInk(h(Shell, { lines: 12 }), { columns: 40, rows: 8 });
    await app.press(DOWN, DOWN, DOWN);
    expect(app.frame()).toBe(["head", up(3), ...body(4, 7), down(5), "foot"].join("\n"));
    await app.press(UP);
    expect(app.frame()).toBe(["head", up(2), ...body(3, 6), down(6), "foot"].join("\n"));
    app.unmount();
  });

  it("does not scroll while isActive is false", async () => {
    // Ink 没有一个 useInput 在收时会停读 stdin: 外面再套一个收键的
    function Board() {
      useInput(() => {});
      return h(Shell, { lines: 12, isActive: false });
    }
    const app = await renderInk(h(Board), { columns: 40, rows: 8 });
    await app.press(DOWN, DOWN);
    expect(app.frame()).toBe(["head", ...body(1, 5), down(7), "foot"].join("\n"));
    app.unmount();
  });
});

describe("Hints", () => {
  it("dims plain hints and strikes through a disabled one, three spaces apart", () => {
    const out = renderToString(
      h(
        Hints,
        null,
        h(Hint, null, "← → 切换"),
        h(Hint, { disabled: true }, "↑ ↓ 滚动"),
        h(Hint, { disabled: false }, "Esc 退出"),
      ),
      { columns: 80 },
    );
    expect(out).toBe([dim("← → 切换"), struck("↑ ↓ 滚动"), dim("Esc 退出")].join("   "));
  });

  it("wraps hints that don't fit the width", () => {
    // 宽 12: "aaaa   bbbb" 是 11 格, 第三条折到下一行
    const out = renderToString(
      h(Hints, null, h(Hint, null, "aaaa"), h(Hint, null, "bbbb"), h(Hint, null, "cccc")),
      { columns: 12 },
    );
    expect(out).toBe(`${dim("aaaa")}   ${dim("bbbb")}\n${dim("cccc")}`);
  });
});

describe("Separator", () => {
  it("is a dashed line as wide as the parent by default", () => {
    expect(renderToString(h(Separator), { columns: 10 })).toBe("-".repeat(10));
  });

  it("solid is a dim line 4 shorter than the parent", () => {
    const out = renderToString(h(Separator, { variant: "solid" }), { columns: 10 });
    expect(out).toBe(dim("─".repeat(6)));
  });

  it("takes Box props", () => {
    const out = renderToString(h(Separator, { maxWidth: 4, borderDimColor: true }), {
      columns: 10,
    });
    expect(out).toBe(dim("-".repeat(4)));
  });

  it("solid is empty when the width is 4 or less", () => {
    expect(renderToString(h(Separator, { variant: "solid" }), { columns: 3 })).toBe("");
  });
});

describe("renderPage", () => {
  it("wraps at the terminal width, and not at all without one", () => {
    const text = "long ".repeat(100).trim();
    expect(renderPage(h(Text, null, "aaaabbbb"), 4)).toBe("aaaa\nbbbb");
    expect(renderPage(h(Text, null, text), undefined)).toBe(text);
  });
});

describe("Disabled", () => {
  it("is dim and struck through, and takes Text props", () => {
    expect(renderToString(h(Disabled, null, "s save"))).toBe(struck("s save"));
    expect(renderToString(h(Disabled, { strikethrough: false }, "s save"))).toBe(dim("s save"));
  });
});

describe("MaterialLabel", () => {
  const label = (material: { source: string; description?: string; tag?: string }) =>
    renderToString(h(MaterialLabel, { material }));

  it("draws [tag] source description with one space between, the tag and the description dim, nothing for what is missing", () => {
    expect(label({ source: "a.md" })).toBe("a.md");
    expect(label({ source: "a.md", tag: "原型" })).toBe(`${dim("[原型]")} a.md`);
    expect(label({ source: "a.md", description: "第 2 节" })).toBe(`a.md ${dim("第 2 节")}`);
    expect(label({ source: "a.md", description: "第 2 节", tag: "原型" })).toBe(
      `${dim("[原型]")} a.md ${dim("第 2 节")}`,
    );
  });
});

describe("ItemLabel", () => {
  it("draws a dim [tag] and a space before the text", () => {
    expect(renderToString(h(ItemLabel, { item: { tag: "讨论", text: "/abs/讨论.md" } }))).toBe(
      `${dim("[讨论]")} /abs/讨论.md`,
    );
  });

  it("draws only the text without a tag, as written", () => {
    expect(renderToString(h(ItemLabel, { item: "../C17/讨论.md" }))).toBe("../C17/讨论.md");
  });
});

describe("Table", () => {
  /** 拼一行, 每个参数是一格 */
  const row = (...contents: ReactNode[]) =>
    h(TableRow, null, ...contents.map((content) => h(TableCell, null, content)));

  describe("with a terminal width", () => {
    const card = (id: string, type: string, title: string, state: string, ...rest: string[]) =>
      row(h(Id, null, id), type, title, h(Badge, null, state), ...rest);
    const head = ["id", "type", "title", "state", "version", "blocked by", "links"];
    /** 按 pool ls 的列画, 去掉颜色码 */
    const pool = (
      columns: number,
      links = "C68",
      wrap: Record<number, number> = { 2: 8, 5: 5, 6: 5 },
    ) =>
      stripAnsi(
        renderToString(
          h(
            Table,
            null,
            h(
              TableColumns,
              null,
              ...head.map((text, c) => h(TableColumn, { wrap: wrap[c] }, text)),
            ),
            h(
              TableBody,
              null,
              card(
                "C110",
                "Bug",
                "静态输出的布局宽度是 NO_WRAP，横线要自己读终端宽度，表格放不下时标题折行",
                "Developing",
                "0.2.0",
                "C71 C65",
                links,
              ),
              card("C1", "Story", "status", "In Pool", "", "", "C25"),
            ),
          ),
          { columns },
        ),
      ).split("\n");
    const widest = (lines: string[]) => Math.max(...lines.map((line) => stringWidth(line)));

    it("wraps the given columns in place and keeps every column aligned at 60", () => {
      const lines = pool(60);
      expect(lines).toEqual([
        "id    type   title     state         version  block  links",
        "                                              ed by",
        "",
        "C110  Bug    静态输出   Developing   0.2.0    C71    C68",
        "             的布局宽                         C65",
        "             度是 NO_",
        "             WRAP，横",
        "             线要自己",
        "             读终端宽",
        "             度，表格",
        "             放不下时",
        "             标题折行",
        "C1    Story  status     In Pool                      C25",
      ]);
      expect(widest(lines)).toBe(58);
    });

    it("wraps the given columns in place and keeps every column aligned at 105", () => {
      const lines = pool(105);
      expect(lines).toEqual([
        "id    type   title                                               state         version  blocked by  links",
        "",
        "C110  Bug    静态输出的布局宽度是 NO_WRAP，横线要自己读终端宽度   Developing   0.2.0    C71 C65     C68",
        "             ，表格放不下时标题折行",
        "C1    Story  status                                               In Pool                           C25",
      ]);
      expect(widest(lines)).toBe(105);
    });

    it("never draws a line wider than the terminal", () => {
      const widths = Array.from({ length: 71 }, (_, i) => 60 + i);
      expect(widths.filter((columns) => widest(pool(columns, "C68 C90 +1")) > columns)).toEqual([]);
    });

    describe("with the wrap of pool ls", () => {
      const wrap = { 2: 5, 5: 5, 6: 5 };

      it("wraps only the title at 80, 105 and 120", () => {
        expect(pool(80, "C68", wrap)).toEqual([
          "id    type   title                      state         version  blocked by  links",
          "",
          "C110  Bug    静态输出的布局宽度是 NO_W   Developing   0.2.0    C71 C65     C68",
          "             RAP，横线要自己读终端宽度",
          "             ，表格放不下时标题折行",
          "C1    Story  status                      In Pool                           C25",
        ]);
        expect(pool(105, "C68", wrap)).toEqual([
          "id    type   title                                               state         version  blocked by  links",
          "",
          "C110  Bug    静态输出的布局宽度是 NO_WRAP，横线要自己读终端宽度   Developing   0.2.0    C71 C65     C68",
          "             ，表格放不下时标题折行",
          "C1    Story  status                                               In Pool                           C25",
        ]);
        expect(pool(120, "C68", wrap)).toEqual([
          "id    type   title                                                              state         version  blocked by  links",
          "",
          "C110  Bug    静态输出的布局宽度是                                                Developing   0.2.0    C71 C65     C68",
          "             NO_WRAP，横线要自己读终端宽度，表格放不下时标题折行",
          "C1    Story  status                                                              In Pool                           C25",
        ]);
      });

      it("never draws a line wider than 60 at 60", () => {
        expect(widest(pool(60, "C68 C90 +1", wrap))).toBeLessThanOrEqual(60);
      });
    });

    // 列宽 19 格, 折行后最长那行 18 格; 按 18 格再折一次会多出一行, 盖住结尾的 "组件"
    const title = "界面接入 Ink，搭设计系统，静态输出改用 Ink 组件";

    it("keeps the end of a title whose longest line is narrower than its column", () => {
      const table = h(
        Table,
        null,
        h(TableColumns, null, h(TableColumn, { wrap: 8 }), h(TableColumn)),
        h(TableBody, null, row(title, "a"), row("next", "b")),
      );
      expect(renderToString(table, { columns: 22 }).split("\n")).toEqual([
        "界面接入 Ink，搭设   a",
        "计系统，静态输出改",
        "用 Ink 组件",
        "next                 b",
      ]);
    });

    it("keeps the end of such a title in the last column", () => {
      const table = h(
        Table,
        null,
        h(TableColumns, null, h(TableColumn), h(TableColumn, { wrap: 8 })),
        h(TableBody, null, row("1", title), row("2", "next")),
      );
      expect(renderToString(table, { columns: 22 }).split("\n")).toEqual([
        "1  界面接入 Ink，搭设",
        "   计系统，静态输出改",
        "   用 Ink 组件",
        "2  next",
      ]);
    });
  });

  describe("without a terminal width", () => {
    // 第三行整行都空, 也占一行
    const body = h(
      TableBody,
      null,
      row("C1", "短", "1"),
      row("C10", "", "20"),
      row("", "", ""),
      row("C2", "a longer title", ""),
    );
    const draw = (...parts: ReactNode[]) =>
      renderToString(h(Table, null, ...parts), { columns: NO_WRAP }).split("\n");

    it("puts an empty line between the head and the rows", () => {
      const head = h(
        TableColumns,
        null,
        h(TableColumn, null, "id"),
        h(TableColumn, null, "title"),
        h(TableColumn, null, "n"),
      );
      expect(draw(head, body)).toEqual([
        "id   title           n",
        "",
        "C1   短              1",
        "C10                  20",
        "",
        "C2   a longer title",
      ]);
    });

    it("draws only the rows without a head", () => {
      expect(draw(body)).toEqual([
        "C1   短              1",
        "C10                  20",
        "",
        "C2   a longer title",
      ]);
    });

    it("keeps a long cell of a wrapping column on one line", () => {
      const title = "long ".repeat(100).trim();
      expect(
        draw(
          h(TableColumns, null, h(TableColumn), h(TableColumn, { wrap: 8 }), h(TableColumn)),
          h(TableBody, null, row("C1", title, "1")),
        ),
      ).toEqual([`C1  ${title}  1`]);
    });
  });
});

describe("Wrapped", () => {
  // 第一行刚好占满 9 格, 断行处的空格被 Ink 带到下一行开头
  it("starts a continuation line without spaces", () => {
    expect(renderToString(h(Wrapped, null, "aaaa bbbb cccc"), { columns: 9 })).toBe(
      "aaaa bbbb\ncccc",
    );
  });

  it("skips the color codes in front of the spaces", () => {
    const wrapped = `${dim("aaaa bbbb")}\n${dim("cccc")}`;
    expect(renderToString(h(Wrapped, { dimColor: true }, "aaaa bbbb cccc"), { columns: 9 })).toBe(
      wrapped,
    );
    expect(
      renderToString(h(Wrapped, null, h(Text, { dimColor: true }, "aaaa bbbb cccc")), {
        columns: 9,
      }),
    ).toBe(wrapped);
  });

  it("keeps the indent of the lines the text breaks itself", () => {
    const text = "todo:\n  - aaaa bbbb\n\n    - cc";
    expect(renderToString(h(Wrapped, null, text), { columns: 80 })).toBe(text);
    expect(renderToString(h(Wrapped, null, h(ItemLabel, { item: text })), { columns: 80 })).toBe(
      text,
    );
    expect(stripAnsi(renderToString(h(Wrapped, { dimColor: true }, text), { columns: 8 }))).toBe(
      "todo:\n  - aaaa\nbbbb\n\n    - cc",
    );
  });

  it("keeps the spaces at the start of the first line", () => {
    expect(renderToString(h(Wrapped, null, "  aaaa bb cccc"), { columns: 9 })).toBe(
      "  aaaa bb\ncccc",
    );
  });
});
