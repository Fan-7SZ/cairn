import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, screen } from "storybook/test";
import type { CardWithEpic, EpicWithCards } from "#core/services/epics.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import { EpicCardsDialog, EpicInfoDialog, RemoveEpicDialog } from "./epic-dialogs.tsx";

export default { title: "弹框/分组" } satisfies Meta;

const confirmed = action("onConfirm");

/** 摆一个开着的弹框和再打开它的按钮 */
function Opened({
  changed = false,
  refused,
  children,
}: {
  changed?: boolean;
  refused?: string;
  children: (control: DialogControl) => ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        open
      </Button>
      {children({ open, onOpenChange: setOpen, changed, refused, done: false })}
    </>
  );
}

const release = { name: "版本与发布", description: "版本、检查点、发布" };

export const New: StoryObj = {
  name: "弹框/新建分组",
  render: () => (
    <Opened>{(control) => <EpicInfoDialog control={control} onConfirm={confirmed} />}</Opened>
  ),
};

export const NewTaken: StoryObj = {
  name: "弹框/新建分组，名称重复",
  render: () => (
    <Opened refused={t("epic.alreadyExists", { name: release.name })}>
      {(control) => <EpicInfoDialog control={control} onConfirm={confirmed} />}
    </Opened>
  ),
  play: async () => {
    // 弹框画在画布外面
    const name = await screen.findByLabelText(t("web.dialog.epicInfo.name"));
    await fireEvent.input(name, { target: { value: release.name }, inputType: "insertText" });
  },
};

export const Edit: StoryObj = {
  name: "弹框/编辑分组信息",
  render: () => (
    <Opened>
      {(control) => <EpicInfoDialog control={control} epic={release} onConfirm={confirmed} />}
    </Opened>
  ),
};

export const EditTaken: StoryObj = {
  name: "弹框/编辑分组信息，名称重复",
  render: () => (
    <Opened refused={t("epic.alreadyExists", { name: release.name })}>
      {(control) => <EpicInfoDialog control={control} epic={release} onConfirm={confirmed} />}
    </Opened>
  ),
};

export const EditChanged: StoryObj = {
  name: "弹框/编辑分组信息，已被别处改过",
  render: () => (
    <Opened changed>
      {(control) => <EpicInfoDialog control={control} epic={release} onConfirm={confirmed} />}
    </Opened>
  ),
};

const managed: EpicWithCards = {
  id: "E3",
  ...release,
  cards: [
    { id: "C11", title: "新建 1.0.0 时提醒对照怎样算成功", state: "inbox", type: null },
    {
      id: "C149",
      title: "版本能标谁在核，核完能标通过，status 照此分块",
      state: "done",
      type: "story",
    },
    { id: "C146", title: "版本改成发布时定号，加合并版本", state: "done", type: "story" },
    { id: "C7", title: "version check：勾选检查点", state: "dropped", type: "story" },
  ],
};

const candidates: CardWithEpic[] = [
  {
    id: "C1",
    title: "status：我现在该做什么",
    state: "pool",
    type: "story",
    epic: { id: "E4", name: "视图" },
  },
  { id: "C158", title: "status 里的核对记录", state: "developing", type: "story", epic: null },
  {
    id: "C90",
    title: "status 要不要监控文件",
    state: "exploring",
    type: "spike",
    epic: { id: "E12", name: "一个名称很长很长、右边怎么也放不下的分组" },
  },
  ...managed.cards.map((card) => ({ ...card, epic: { id: "E3", name: release.name } })),
];

/** 摆管理卡片的弹框, epic 是页面上的那个分组 */
function Managing({ changed, epic = managed }: { changed?: boolean; epic?: EpicWithCards }) {
  return (
    <Opened changed={changed}>
      {(control) => (
        <EpicCardsDialog
          control={control}
          epic={epic}
          candidates={candidates}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  );
}

/** 往搜索框里打一段字 */
async function search(word: string) {
  // 弹框画在画布外面
  const input = await screen.findByRole("combobox");
  await fireEvent.input(input, { target: { value: word }, inputType: "insertText" });
}

/** 加上 C1 和 C90, 移除 C7 */
const change: StoryObj["play"] = async () => {
  for (const id of ["C1", "C90"]) {
    await search(id);
    const options = await screen.findAllByRole("option");
    if (options[0]) await fireEvent.click(options[0]);
  }
  const removeButton = await screen.findByRole("button", {
    name: t("web.picker.remove", { id: "C7" }),
  });
  await fireEvent.click(removeButton);
};

export const Manage: StoryObj = {
  name: "弹框/管理卡片",
  render: () => <Managing />,
};

export const ManageNoCards: StoryObj = {
  name: "弹框/管理卡片，还没有卡片",
  render: () => <Managing epic={{ ...managed, cards: [] }} />,
};

export const ManageSearching: StoryObj = {
  name: "弹框/管理卡片，搜索之后",
  render: () => <Managing />,
  play: () => search("status"),
};

export const ManageEdited: StoryObj = {
  name: "弹框/管理卡片，改了以后",
  render: () => <Managing />,
  play: change,
};

export const ManageChanged: StoryObj = {
  name: "弹框/管理卡片，已被别处改过",
  render: () => <Managing changed />,
  play: change,
};

export const Remove: StoryObj = {
  name: "弹框/删除分组",
  render: () => (
    <Opened>
      {(control) => <RemoveEpicDialog control={control} id="E7" onConfirm={confirmed} />}
    </Opened>
  ),
};
