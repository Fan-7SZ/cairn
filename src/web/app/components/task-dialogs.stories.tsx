import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import { AddTaskDialog } from "./task-dialogs.tsx";

export default { title: "弹框/Task" } satisfies Meta;

/** 摆一个开着的弹框和再打开它的按钮 */
function OpenedDialog() {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        {t("web.dialog.task.add")}
      </Button>
      <AddTaskDialog
        control={{ open, onOpenChange: setOpen, changed: false, refused: undefined, done: false }}
        onConfirm={(task) => {
          action("onConfirm")(task);
          setOpen(false);
        }}
      />
    </>
  );
}

export const Add: StoryObj = {
  name: "弹框/添加 Task",
  render: () => <OpenedDialog />,
};
