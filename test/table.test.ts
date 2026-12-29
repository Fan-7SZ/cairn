import { renderToString } from "ink";
import { createElement as h, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { NO_WRAP } from "../src/cli/render/views/shared/page.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableColumns,
  TableRow,
} from "../src/cli/render/views/shared/table.tsx";

// Table 组合写法自己的规矩: 表头画不画看 TableColumn 写没写字, 表头的字算进列宽, 行和格怎么写都读得到
// 测试文件是 .ts, 组件用 createElement 拼

/** 拼一行, 每个参数是一格 */
const row = (...contents: ReactNode[]) =>
  h(TableRow, null, ...contents.map((content) => h(TableCell, null, content)));

/** 画一张表, 拆成行 */
const draw = (columns: number, ...parts: ReactNode[]) =>
  renderToString(h(Table, null, ...parts), { columns }).split("\n");

describe("Table head", () => {
  it("draws the head when any column has text", () => {
    expect(
      draw(
        NO_WRAP,
        h(TableColumns, null, h(TableColumn), h(TableColumn, null, "title")),
        h(TableBody, null, row("C1", "a"), row("C10", "b")),
      ),
    ).toEqual(["     title", "", "C1   a", "C10  b"]);
  });

  it("draws no head when no column has text, and still applies the column settings", () => {
    expect(
      draw(
        12,
        h(TableColumns, null, h(TableColumn), h(TableColumn, { wrap: 3 })),
        h(TableBody, null, row("C1", "aaaa bbbb"), row("C10", "c")),
      ),
    ).toEqual(["C1   aaaa", "     bbbb", "C10  c"]);
  });

  it("widens a column to its head text", () => {
    expect(
      draw(
        NO_WRAP,
        h(TableColumns, null, h(TableColumn, null, "number"), h(TableColumn, null, "name")),
        h(TableBody, null, row("1", "a"), row("2", "b")),
      ),
    ).toEqual(["number  name", "", "1       a", "2       b"]);
  });
});

describe("Table body", () => {
  it("reads rows and cells written with map and conditions", () => {
    const mapped = ["longer"].map((id) =>
      h(TableRow, { key: id }, h(TableCell, null, id), h(TableCell, null, "2")),
    );
    const conditional = h(TableRow, null, h(TableCell, null, "b"), false, h(TableCell, null, "3"));
    expect(draw(NO_WRAP, h(TableBody, null, row("a", "1"), mapped, false, conditional))).toEqual([
      "a       1",
      "longer  2",
      "b       3",
    ]);
  });

  it("refuses a cell outside a table", () => {
    expect(() => renderToString(h(TableCell, null, "x"))).toThrow(
      "useTable must be used within a <Table />",
    );
  });
});
