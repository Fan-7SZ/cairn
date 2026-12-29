import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { Button } from "../ui/button.tsx";
import { DiscardDialog } from "./discard-dialog.tsx";

export default { title: "弹框/放弃未保存的内容" } satisfies Meta;

const confirmed = action("onConfirm");

function OpenedDialog() {
  const [open, setOpen] = useState(true);
  const control = { open, onOpenChange: setOpen, changed: false, refused: undefined, done: false };
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        open
      </Button>
      <DiscardDialog control={control} onConfirm={confirmed} />
    </>
  );
}

export const Discard: StoryObj = {
  name: "放弃未保存的内容",
  render: () => <OpenedDialog />,
};
