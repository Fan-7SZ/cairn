import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import type { Item } from "#core/domain/items.ts";
import { t } from "#core/utils/i18n.ts";
import { Hovered, StoryRouter } from "../ui/story.tsx";
import { NumberedList } from "./numbered-list.tsx";

export default { title: "列表/编号行" } satisfies Meta;

const OWNER = "/abcdef01/cards/C118";

const criteria: Item[] = [
  "测试全过，现有测试文件一行不改",
  "/docs/输出比对.md",
  "对照 /docs/组件树.md 逐条核对，设计在 https://claude.ai/artifact/x",
  "打开 /posts/1 返回 404，不存在的 /docs/旧的比对.md 也照原文写",
  "业务 view 里搜不到手写的分隔线",
  { tag: "手测", text: "三个看板的 readKey 只写自己认的键" },
  "内容很长时折行，不省略：表格的列宽、对齐和省略都由表头定，行里只写内容；标题放不下时省略，标签放不下时整列变宽，窗口很窄时整张表横着滚，不会把右边的状态挤到下一行去",
];

// 写到的路径里只有这两份真有
const FILES = ["/docs/输出比对.md", "/docs/组件树.md"];

/** 摆一个能排序的列表, 顺序记在这里 */
function SortableItems() {
  const [items, setItems] = useState(criteria);
  const onMove = (from: number, to: number) => {
    action("onMove")(from, to);
    setItems(items.toSpliced(from, 1).toSpliced(to, 0, items[from] as Item));
  };
  return (
    <NumberedList
      owner={OWNER}
      files={FILES}
      items={items}
      actions={{ onMove, onEdit: action("onEdit"), onDelete: action("onDelete") }}
    />
  );
}

export const Sortable: StoryObj = {
  name: "能排序、编辑、删除",
  render: () => (
    <StoryRouter>
      <SortableItems />
    </StoryRouter>
  ),
};

export const Hover: StoryObj = {
  name: "鼠标停上去",
  render: () => (
    <Hovered>
      <StoryRouter>
        <SortableItems />
      </StoryRouter>
    </Hovered>
  ),
};

export const Dragging: StoryObj = {
  name: "拖动中的行",
  render: () => (
    <StoryRouter>
      <SortableItems />
    </StoryRouter>
  ),
  // 用键盘拿起第 4 项, 停在拖动中的样子; 按 Esc 放回去
  play: async ({ canvas, userEvent }) => {
    canvas.getAllByRole("button", { name: t("web.sortable.handle") })[3]?.focus();
    await userEvent.keyboard("[Space]");
  },
};

export const ReadOnly: StoryObj = {
  name: "只能看",
  render: () => (
    <StoryRouter>
      <NumberedList owner={OWNER} files={FILES} items={criteria} />
    </StoryRouter>
  ),
};
