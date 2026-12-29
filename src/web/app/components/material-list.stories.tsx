import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { Hovered, StoryRouter } from "../ui/story.tsx";
import { type ListedMaterial, MaterialList } from "./material-list.tsx";

export default { title: "列表/资料行" } satisfies Meta;

const OWNER = "/abcdef01/cards/C118";

function file(source: string, rest: Partial<ListedMaterial> = {}): ListedMaterial {
  return { source, missing: false, ...rest };
}

const materials: ListedMaterial[] = [
  file("/docs/重复清单.md", { tag: "调研", description: "哪些地方写了同样的东西" }),
  file("/docs/讨论.md"),
  file("/docs/组件树.md", { tag: "设计", description: "这份文件不存在", missing: true }),
  file("/docs/组件截图.png", { tag: "设计" }),
  file("https://claude.ai/artifact/x", { tag: "设计", description: "设计系统（C68）" }),
  file("/docs/compare.sh", {
    tag: "验收",
    description:
      "比对改前和改后的输出，说明很长时在这一行里省略，不折行，右边的菜单按钮留在原来的位置不会被挤出去",
  }),
];

/** 摆一个能排序的列表, 顺序记在这里 */
function SortableMaterials() {
  const [items, setItems] = useState(materials);
  const onMove = (from: number, to: number) => {
    action("onMove")(from, to);
    setItems(items.toSpliced(from, 1).toSpliced(to, 0, items[from] as ListedMaterial));
  };
  return (
    <MaterialList
      owner={OWNER}
      materials={items}
      actions={{ onMove, onEdit: action("onEdit"), onDelete: action("onDelete") }}
    />
  );
}

export const Sortable: StoryObj = {
  name: "能排序、编辑、删除",
  render: () => (
    <StoryRouter>
      <SortableMaterials />
    </StoryRouter>
  ),
};

export const Hover: StoryObj = {
  name: "鼠标停上去",
  render: () => (
    <Hovered>
      <StoryRouter>
        <SortableMaterials />
      </StoryRouter>
    </Hovered>
  ),
};

export const NotSaved: StoryObj = {
  name: "放下以后没有执行",
  render: () => (
    <StoryRouter>
      <MaterialList
        owner={OWNER}
        materials={materials}
        actions={{
          onMove: action("onMove"),
          onEdit: action("onEdit"),
          onDelete: action("onDelete"),
        }}
      />
    </StoryRouter>
  ),
};

export const ReadOnly: StoryObj = {
  name: "只能看",
  render: () => (
    <StoryRouter>
      <MaterialList owner={OWNER} materials={materials} />
    </StoryRouter>
  ),
};

export const Empty: StoryObj = {
  name: "没有内容",
  render: () => <MaterialList owner={OWNER} materials={[]} />,
};
