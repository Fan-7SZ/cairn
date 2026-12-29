import { renderToString, Text } from "ink";
import { createElement as h, type ReactNode } from "react";
import { describe, expect, it } from "vitest";
import { NO_WRAP } from "../src/cli/render/views/shared/page.tsx";
import { Tree, TreeItem, TreeItemLabel, TreeSub } from "../src/cli/render/views/shared/tree.tsx";

// Tree 一族自己画的前缀线: 节点前接 ├─ / └─, 下一层前面多 │ 或三个空格; 节点内容用简单的 Text
// 测试文件是 .ts, 组件用 createElement 拼

/** 拼一个节点, 后面的参数是下一层的节点 */
const item = (label: string, ...children: ReactNode[]) =>
  h(
    TreeItem,
    null,
    h(TreeItemLabel, null, h(Text, null, label)),
    children.length > 0 && h(TreeSub, null, ...children),
  );

/** 画一棵树, 拆成行 */
const draw = (columns: number, ...roots: ReactNode[]) =>
  renderToString(h(Tree, null, ...roots), { columns }).split("\n");

describe("Tree", () => {
  it("draws a single root with └─", () => {
    expect(draw(NO_WRAP, item("a"))).toEqual(["└─ a"]);
  });

  it("draws several roots with ├─, the last one with └─", () => {
    expect(draw(NO_WRAP, item("a"), item("b"), item("c"))).toEqual(["├─ a", "├─ b", "└─ c"]);
  });

  it("indents each level with │ under a node that is not last, three spaces under the last", () => {
    expect(draw(NO_WRAP, item("a", item("b", item("c", item("d")))), item("e", item("f")))).toEqual(
      ["├─ a", "│  └─ b", "│     └─ c", "│        └─ d", "└─ e", "   └─ f"],
    );
  });

  it("ends a level with └─ on its last child; the level under the last child gets three spaces", () => {
    expect(draw(NO_WRAP, item("a", item("b", item("x")), item("c", item("y"))))).toEqual([
      "└─ a",
      "   ├─ b",
      "   │  └─ x",
      "   └─ c",
      "      └─ y",
    ]);
  });

  it("draws the same node twice where it appears", () => {
    expect(draw(NO_WRAP, item("a", item("c")), item("b", item("c")))).toEqual([
      "├─ a",
      "│  └─ c",
      "└─ b",
      "   └─ c",
    ]);
  });

  it("counts only the nodes drawn: false and null are skipped when finding the last one", () => {
    expect(draw(NO_WRAP, item("a", item("b"), null), item("c"), false)).toEqual([
      "├─ a",
      "│  └─ b",
      "└─ c",
    ]);
  });

  it("wraps the prefix and the label as one piece of text: the next line starts at the prefix column", () => {
    // 和改前整棵树一段 Text 时一样: 续行不缩到内容下面, 折行处的空格留在续行开头
    expect(draw(10, item("a", item("bbbb cccc")))).toEqual(["└─ a", "   └─ bbbb", " cccc"]);
  });

  it("refuses a label outside a tree", () => {
    expect(() => renderToString(h(TreeItemLabel, null, "x"))).toThrow(
      "useTreeItem must be used within a <Tree />",
    );
  });
});
