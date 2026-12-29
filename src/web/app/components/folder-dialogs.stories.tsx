import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { fireEvent, screen } from "storybook/test";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import { FolderPathDialog } from "./folder-dialogs.tsx";

export default { title: "弹框/文件夹路径" } satisfies Meta;

/** 摆一个开着的填路径的弹框, 填什么点了主按钮都说不存在 */
function FolderPath({
  title = t("web.page.openProject"),
  confirm = t("web.dialog.folderPath.open"),
}: {
  title?: string;
  confirm?: string;
}) {
  const [open, setOpen] = useState(true);
  const [refused, setRefused] = useState<string>();
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        open
      </Button>
      <FolderPathDialog
        control={{ open, onOpenChange: setOpen, changed: false, refused, done: false }}
        title={title}
        confirm={confirm}
        onConfirm={(path) => {
          action("onConfirm")(path);
          setRefused(t("web.openProject.folderNotFound"));
        }}
      />
    </>
  );
}

export const Empty: StoryObj = { name: "弹框/没填", render: () => <FolderPath /> };

export const NotFound: StoryObj = {
  name: "弹框/文件夹不存在",
  render: () => <FolderPath />,
  play: async () => {
    // 弹框画在画布外面
    const input = await screen.findByRole("textbox");
    const target = { value: "/home/me/code/shpo" };
    await fireEvent.input(input, { target, inputType: "insertText" });
    await fireEvent.click(screen.getByRole("button", { name: t("web.dialog.folderPath.open") }));
  },
};

export const NewProject: StoryObj = {
  name: "弹框/新建项目",
  render: () => (
    <FolderPath
      title={t("web.dialog.newProject.title")}
      confirm={t("web.dialog.newProject.next")}
    />
  ),
};
