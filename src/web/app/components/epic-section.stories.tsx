import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, within } from "storybook/test";
import type { EpicWithCards } from "#core/services/epics.ts";
import { t } from "#core/utils/i18n.ts";
import { useDialogSubmit } from "../submit.ts";
import { StoryRouter } from "../ui/story.tsx";
import { type EpicEdit, EpicSection } from "./epic-section.tsx";

export default { title: "页面/项目的分组" } satisfies Meta;

const release: EpicWithCards = {
  id: "E3",
  name: "版本与发布",
  description: "版本、检查点、发布",
  cards: [
    { id: "C11", title: "新建 1.0.0 时提醒对照怎样算成功", state: "inbox", type: null },
    { id: "C154", title: "网页共用部分", state: "developing", type: "story" },
    { id: "C149", title: "版本能标谁在核，核完能标通过", state: "done", type: "story" },
    { id: "C7", title: "version check：勾选检查点", state: "dropped", type: "story" },
  ],
};

const empty: EpicWithCards = { id: "E7", name: "某个分组", description: null, cards: [] };

const long: EpicWithCards = {
  id: "E4",
  name: "视图",
  description:
    "status、表格和分组、检查命令的输出，说明很长的时候在这一行里省略，不会折行，右边的数量和菜单按钮留在原来的位置，不会被挤出去，也不会盖在一起",
  cards: [{ id: "C90", title: "文件监控", state: "exploring", type: "spike" }],
};

/** 假装提交, 点了主按钮弹框就关掉 */
function useEpicEdit(): EpicEdit {
  const create = useDialogSubmit({});
  const manage = useDialogSubmit({});
  const modify = useDialogSubmit({});
  const remove = useDialogSubmit({});
  return {
    create: {
      control: create.dialog,
      onSubmit: (filled) => {
        action("create")(filled);
        create.submit({});
      },
    },
    manage: {
      control: manage.dialog,
      candidates: [release, long].flatMap(({ cards, ...epic }) =>
        cards.map((card) => ({ ...card, epic })),
      ),
      onOpen: () => manage.dialog.onOpenChange(true),
      onSubmit: ({ id }, ids) => {
        action("manage")(id, ids);
        manage.submit({});
      },
    },
    modify: {
      control: modify.dialog,
      onSubmit: ({ id }, filled) => {
        action("modify")(id, filled);
        modify.submit({});
      },
    },
    remove: {
      control: remove.dialog,
      onSubmit: (id) => {
        action("remove")(id);
        remove.submit({});
      },
    },
  };
}

function Section({ epics, opened }: { epics: EpicWithCards[]; opened: string[] }) {
  const [open, setOpen] = useState(opened);
  const edit = useEpicEdit();
  return (
    <EpicSection
      base="/abcdef01"
      epics={epics}
      open={open}
      onOpenChange={(id, next) =>
        setOpen(next ? [...open, id] : open.filter((each) => each !== id))
      }
      edit={edit}
    />
  );
}

/** 摆一节分组, opened 是一开始展开的编号 */
function Epics({ epics, opened = [] }: { epics: EpicWithCards[]; opened?: string[] }) {
  return (
    <StoryRouter action={() => ({ kind: "done", value: undefined })}>
      <Section epics={epics} opened={opened} />
    </StoryRouter>
  );
}

/** 点开第一个分组的菜单 */
const openMenu: StoryObj["play"] = async ({ canvasElement }) => {
  const [menu] = await within(canvasElement).findAllByRole("button", { name: t("web.list.more") });
  if (menu) await fireEvent.click(menu);
};

export const Closed: StoryObj = {
  name: "分组，收着",
  render: () => <Epics epics={[release, long, empty]} />,
};

export const Open: StoryObj = {
  name: "分组，展开",
  render: () => <Epics epics={[release, long, empty]} opened={["E3"]} />,
};

export const NoCards: StoryObj = {
  name: "分组，展开，没有卡片",
  render: () => <Epics epics={[empty]} opened={["E7"]} />,
};

export const MenuWithCards: StoryObj = {
  name: "分组，点开 ⋮，还有卡片",
  render: () => <Epics epics={[release]} />,
  play: openMenu,
};

export const MenuNoCards: StoryObj = {
  name: "分组，点开 ⋮，没有卡片",
  render: () => <Epics epics={[empty]} />,
  play: openMenu,
};

export const None: StoryObj = {
  name: "分组，暂无",
  render: () => <Epics epics={[]} />,
};
