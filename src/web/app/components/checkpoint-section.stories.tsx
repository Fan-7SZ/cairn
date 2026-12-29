import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, within } from "storybook/test";
import type { GateItem } from "#core/domain/gates.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledCheckpoint } from "../edit-request.ts";
import type { DialogControl } from "../submit.ts";
import { Hovered } from "../ui/story.tsx";
import {
  CheckpointBox,
  CheckpointSection,
  CheckpointTemplateSection,
} from "./checkpoint-section.tsx";
import type { SectionEdit } from "./content-sections.tsx";

export default { title: "页面/检查点" } satisfies Meta;

const initial: GateItem[] = [
  { item: "手动回归", check: true },
  { item: "更新 README", check: false },
  {
    item: "在一台没装过 cairn 的机器上从头装一遍，照 README 走完第一次用的流程，名称很长放不下的时候折到下一行，勾选框和第一行对齐，不会跑到两行的中间",
    check: false,
  },
];

function useControl(): DialogControl {
  const [open, setOpen] = useState(false);
  return { open, onOpenChange: setOpen, changed: false, refused: undefined, done: !open };
}

/** 摆能改的一节, 内容存在这里 */
function Editable({ from = initial }: { from?: GateItem[] }) {
  const [gates, setGates] = useState(from);
  const add = useControl();
  const change = useControl();
  const remove = useControl();
  const save = (name: string, control: DialogControl, next: GateItem[]) => {
    action(name)(next);
    setGates(next);
    control.onOpenChange(false);
  };
  const edit: SectionEdit<GateItem, FilledCheckpoint> = {
    onChooseFile: async () => ({ kind: "canceled" }),
    add: {
      control: add,
      onSubmit: ({ name }) => save("add", add, [...gates, { item: name, check: false }]),
    },
    change: {
      edit: {
        control: change,
        onSubmit: (old, { name }) =>
          save("edit", change, gates.with(gates.indexOf(old), { ...old, item: name })),
      },
      remove: {
        control: remove,
        onSubmit: (old) => save("remove", remove, gates.toSpliced(gates.indexOf(old), 1)),
      },
      onMove: (from, to) => {
        action("onMove")(from, to);
        setGates(gates.toSpliced(from, 1).toSpliced(to, 0, gates[from] as GateItem));
      },
    },
  };
  return (
    <CheckpointSection gates={gates} edit={edit}>
      {(gate) => (
        <CheckpointBox
          gate={gate}
          onCheck={(check) => {
            action("onCheck")(gate.item, check);
            setGates(gates.with(gates.indexOf(gate), { ...gate, check }));
          }}
        />
      )}
    </CheckpointSection>
  );
}

export const Some: StoryObj = {
  name: "能改，有勾有没勾",
  render: () => <Editable />,
};

export const Hover: StoryObj = {
  name: "鼠标停上去，有把手",
  render: () => (
    <Hovered>
      <Editable />
    </Hovered>
  ),
};

export const Dragging: StoryObj = {
  name: "拖动中的行",
  render: () => <Editable />,
  // 用键盘拿起第 2 项, 停在拖动中的样子; 按 Esc 放回去
  play: async ({ canvas, userEvent }) => {
    canvas.getAllByRole("button", { name: t("web.sortable.handle") })[1]?.focus();
    await userEvent.keyboard("[Space]");
  },
};

export const Locked: StoryObj = {
  name: "锁上",
  render: () => (
    <CheckpointSection
      gates={initial.map((gate) => ({ ...gate, check: true }))}
      lock={t("web.lock.released")}
    />
  ),
};

export const None: StoryObj = {
  name: "暂无",
  render: () => <Editable from={[]} />,
};

/** 摆能改的模板, 内容存在这里 */
function Template({ from = ["手动回归", "更新截图"] }: { from?: string[] }) {
  const [names, setNames] = useState(from);
  const add = useControl();
  const change = useControl();
  const remove = useControl();
  const save = (control: DialogControl, next: string[]) => {
    setNames(next);
    control.onOpenChange(false);
  };
  const edit: SectionEdit<string, FilledCheckpoint> = {
    onChooseFile: async () => ({ kind: "canceled" }),
    add: { control: add, onSubmit: ({ name }) => save(add, [...names, name]) },
    change: {
      edit: {
        control: change,
        onSubmit: (old, { name }) => save(change, names.with(names.indexOf(old), name)),
      },
      remove: {
        control: remove,
        onSubmit: (old) => save(remove, names.toSpliced(names.indexOf(old), 1)),
      },
      onMove: (from, to) =>
        setNames(names.toSpliced(from, 1).toSpliced(to, 0, names[from] as string)),
    },
  };
  return <CheckpointTemplateSection names={names} edit={edit} />;
}

export const TemplateSome: StoryObj = { name: "模板", render: () => <Template /> };

export const TemplateHover: StoryObj = {
  name: "模板，鼠标停上去，有把手",
  render: () => (
    <Hovered>
      <Template from={initial.map(({ item }) => item)} />
    </Hovered>
  ),
};

export const TemplateNone: StoryObj = { name: "模板，暂无", render: () => <Template from={[]} /> };

/** 点开第一项的 ⋮ */
async function openMenu(canvasElement: HTMLElement) {
  const [menu] = await within(canvasElement).findAllByRole("button", { name: t("web.list.more") });
  await fireEvent.click(menu as HTMLElement);
}

export const TemplateMenu: StoryObj = {
  name: "模板，点开 ⋮",
  render: () => <Template />,
  play: ({ canvasElement }) => openMenu(canvasElement),
};

export const TemplateAdd: StoryObj = {
  name: "模板，添加",
  render: () => <Template />,
  play: async ({ canvasElement }) => {
    const button = await within(canvasElement).findByRole("button", { name: t("web.dialog.add") });
    await fireEvent.click(button);
  },
};

export const TemplateEdit: StoryObj = {
  name: "模板，编辑",
  render: () => <Template />,
  play: async ({ canvasElement }) => {
    await openMenu(canvasElement);
    const item = await within(document.body).findByRole("menuitem", { name: t("web.list.edit") });
    await fireEvent.click(item);
  },
};
