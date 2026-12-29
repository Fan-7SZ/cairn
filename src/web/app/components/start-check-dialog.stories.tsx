import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import { Toaster } from "../ui/sonner.tsx";
import { StartCheckDialog } from "./start-check-dialog.tsx";

export default { title: "弹框/开始核对" } satisfies Meta;

/** 摆一个开着的弹框和再打开它的按钮 */
function Opened({
  id,
  command,
  warning,
  refused,
}: {
  id: string;
  command: string;
  warning?: string;
  refused?: string;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Toaster />
      <Button variant="outline" onClick={() => setOpen(true)}>
        open
      </Button>
      <StartCheckDialog
        control={{ open, onOpenChange: setOpen, changed: false, refused, done: false }}
        id={id}
        command={command}
        warning={warning}
        onStart={action("onStart")}
      />
    </>
  );
}

export const Version: StoryObj = {
  name: "版本",
  render: () => <Opened id="V2" command="/cairn-version-check V2" />,
};

export const Card: StoryObj = {
  name: "卡片、Task",
  render: () => <Opened id="C118" command="/cairn-verify C118" />,
};

export const Changed: StoryObj = {
  name: "上次提交时状态变了",
  render: () => (
    <Opened id="C118" command="/cairn-verify C118" warning={t("web.dialog.stateChanged")} />
  ),
};
