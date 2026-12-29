import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, screen, userEvent } from "storybook/test";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import { NewCardDialog } from "./card-dialogs.tsx";

export default { title: "弹框/卡片" } satisfies Meta;

const EPICS = [
  { id: "E1", name: "数据与规则核心" },
  { id: "E2", name: "Task 与检查" },
  { id: "E3", name: "版本与发布" },
  { id: "E4", name: "视图" },
  { id: "E5", name: "名称特别长的分组，长到下拉选择的一行放不下，看它怎么显示" },
];

/** 摆一个开着的新建卡片弹框, 点了主按钮就关掉 */
function NewCard({ refused }: { refused?: string }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("web.dialog.newCard.title")}
      </Button>
      <NewCardDialog
        epics={EPICS}
        control={{ open, onOpenChange: setOpen, changed: false, refused, done: false }}
        onConfirm={(card) => {
          action("onConfirm")(card);
          setOpen(false);
        }}
      />
    </>
  );
}

/** 往一个输入框里打一段字 */
async function fill(label: string, text: string) {
  const input = await screen.findByRole("textbox", { name: label });
  await fireEvent.input(input, { target: { value: text }, inputType: "insertText" });
}

/** 点开分组 */
async function openEpics() {
  await userEvent.click(
    await screen.findByRole("combobox", { name: new RegExp(`^${t("web.dialog.newCard.epic")}`) }),
  );
}

/** 点开分组, 选「新建分组」 */
async function chooseNewEpic() {
  await openEpics();
  const name = t("web.dialog.newCard.newEpic");
  // 标签页在后台时菜单出得慢, 多等一会儿
  await userEvent.click(await screen.findByRole("option", { name }, { timeout: 10_000 }));
}

const TITLE = "某张卡的标题";

export const New: StoryObj = {
  name: "弹框/新建卡片",
  render: () => <NewCard />,
};

export const NewInPool: StoryObj = {
  name: "弹框/新建卡片，添加到待办池，没选类型",
  render: () => <NewCard />,
  play: async () => {
    await fill(t("web.dialog.newCard.cardTitle"), TITLE);
    await userEvent.click(await screen.findByRole("radio", { name: t("web.dialog.newCard.pool") }));
  },
};

export const NewChoosingEpic: StoryObj = {
  name: "弹框/新建卡片，点开分组",
  render: () => <NewCard />,
  play: async () => {
    await fill(t("web.dialog.newCard.cardTitle"), TITLE);
    await openEpics();
  },
};

export const NewWithNewEpic: StoryObj = {
  name: "弹框/新建卡片，新建分组",
  render: () => <NewCard />,
  play: async () => {
    await fill(t("web.dialog.newCard.cardTitle"), TITLE);
    await chooseNewEpic();
  },
};

export const NewWithTakenEpic: StoryObj = {
  name: "弹框/新建卡片，分组重名",
  render: () => <NewCard refused={t("epic.alreadyExists", { name: "视图" })} />,
  play: async () => {
    await fill(t("web.dialog.newCard.cardTitle"), TITLE);
    await chooseNewEpic();
    await fill(t("web.dialog.newCard.epicName"), "视图");
  },
};
