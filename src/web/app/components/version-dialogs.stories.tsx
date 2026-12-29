import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ComponentProps, useState } from "react";
import { action } from "storybook/actions";
import type { CardType } from "#core/domain/card.ts";
import { type PickVersion, pickOptions } from "#core/domain/version.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import { NewVersionDialog, PickVersionDialog } from "./version-dialogs.tsx";

export default { title: "弹框/版本" } satisfies Meta;

/** 摆一个开着的新建版本弹框, 点了主按钮就关掉 */
function NewVersion({
  changed = false,
  ...props
}: Omit<ComponentProps<typeof NewVersionDialog>, "control" | "onConfirm"> & {
  changed?: boolean;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("web.dialog.newVersion.title")}
      </Button>
      <NewVersionDialog
        {...props}
        control={{ open, onOpenChange: setOpen, changed, refused: undefined, done: false }}
        onConfirm={(version) => {
          action("onConfirm")(version);
          setOpen(false);
        }}
      />
    </>
  );
}

export const New: StoryObj = {
  name: "弹框/新建版本",
  render: () => <NewVersion hasMajor />,
};

export const NewFirstMajor: StoryObj = {
  name: "弹框/新建版本，还没发布过 1.0.0",
  render: () => <NewVersion hasMajor={false} />,
};

export const NewForStory: StoryObj = {
  name: "弹框/新建版本，正在挑一张 Story",
  render: () => <NewVersion hasMajor card={{ id: "C001", type: "story" }} />,
};

export const NewForBug: StoryObj = {
  name: "弹框/新建版本，正在挑一张 Bug",
  render: () => <NewVersion hasMajor card={{ id: "C002", type: "bug" }} />,
};

const versions: PickVersion[] = [
  { id: "V7", type: "y", verified: false, checking: true, checked: false, goal: "换掉旧的导出" },
  { id: "V6", type: "x", verified: true, checking: false, checked: false, goal: "第一个稳定版" },
  { id: "V4", type: "z", verified: false, checking: false, checked: false, goal: "修几个小问题" },
  { id: "V3", type: "y", verified: false, checking: false, checked: true, goal: "web UI" },
  {
    id: "V2",
    type: "y",
    verified: false,
    checking: false,
    checked: false,
    goal: "进一步完善 cli 界面和交互逻辑，把几个看板的操作统一起来",
  },
];

/** 摆一个开着的选择版本弹框, 点了主按钮就关掉 */
function Pick({
  card,
  listed = versions,
  picked: defaultPicked = null,
  result = {},
}: {
  card: CardType;
  listed?: PickVersion[];
  picked?: string | null;
  result?: Partial<DialogControl>;
}) {
  const [open, setOpen] = useState(true);
  const [picked, setPicked] = useState(defaultPicked);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("web.step.pickIntoVersion")}
      </Button>
      <PickVersionDialog
        control={{
          open,
          onOpenChange: setOpen,
          changed: false,
          refused: undefined,
          done: false,
          ...result,
        }}
        options={pickOptions(listed, card)}
        picked={picked}
        onPick={setPicked}
        onNew={action("onNew")}
        onConfirm={(place) => {
          action("onConfirm")(place);
          setOpen(false);
        }}
      />
    </>
  );
}

export const PickForStory: StoryObj = {
  name: "弹框/选择版本，正在挑一张 Story",
  render: () => <Pick card="story" picked="V2" />,
};

export const PickChecked: StoryObj = {
  name: "弹框/选择版本，选中的有核对结果",
  render: () => <Pick card="story" picked="V3" />,
};

export const PickForSpike: StoryObj = {
  name: "弹框/选择版本或产品层，正在挑一个 Spike",
  render: () => <Pick card="spike" picked="product" />,
};

export const PickWithoutVersions: StoryObj = {
  name: "弹框/选择版本，没有进行中的版本",
  render: () => <Pick card="bug" listed={[]} />,
};

export const PickRefused: StoryObj = {
  name: "弹框/选择版本，选中的刚被确认",
  render: () => <Pick card="bug" picked="V6" result={{ refused: "版本 V6 已确认" }} />,
};

export const NewChanged: StoryObj = {
  name: "弹框/新建版本，状态已更新",
  render: () => <NewVersion hasMajor card={{ id: "C001", type: "story" }} changed />,
};
