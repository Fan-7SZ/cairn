import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Button } from "./button.tsx";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
  DialogTrigger,
} from "./dialog.tsx";
import { Field, FieldLabel } from "./field.tsx";
import { Textarea } from "./textarea.tsx";

export default { title: "基础/弹框" } satisfies Meta;

/** 画取消按钮 */
function Cancel() {
  return (
    <DialogClose
      render={<Button variant="outline">{t("web.designSystem.sample.cancel")}</Button>}
    />
  );
}

export const WithField: StoryObj = {
  name: "弹框/有输入框",
  render: () => (
    <Dialog defaultOpen disablePointerDismissal>
      <DialogTrigger render={<Button>{t("web.designSystem.sample.done")}</Button>} />
      <DialogContent>
        <DialogTitle>{t("web.designSystem.sample.finishTitle")}</DialogTitle>
        <DialogBody>
          <Field>
            <FieldLabel>{t("web.designSystem.sample.conclusion")}</FieldLabel>
            <Textarea />
          </Field>
          <DialogDescription>{t("web.designSystem.sample.finishHint")}</DialogDescription>
        </DialogBody>
        <DialogFooter>
          <Cancel />
          <Button>{t("web.designSystem.sample.done")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};

/** 摆一个指定宽度的弹框 */
function Sized({ size }: { size: "medium" | "large" | "xlarge" }) {
  return (
    <Dialog defaultOpen>
      <DialogTrigger render={<Button>{t("web.designSystem.sample.done")}</Button>} />
      <DialogContent size={size}>
        <DialogTitle>{t("web.designSystem.sample.finishTitle")}</DialogTitle>
        <DialogBody>
          <DialogDescription>{t("web.designSystem.sample.finishHint")}</DialogDescription>
        </DialogBody>
        <DialogFooter>
          <Cancel />
          <Button>{t("web.designSystem.sample.done")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export const Medium: StoryObj = {
  name: "弹框/中等宽度",
  render: () => <Sized size="medium" />,
};

export const Large: StoryObj = {
  name: "弹框/较宽",
  render: () => <Sized size="large" />,
};

export const Xlarge: StoryObj = {
  name: "弹框/最宽",
  render: () => <Sized size="xlarge" />,
};

export const OnlyText: StoryObj = {
  name: "弹框/只有一句话",
  render: () => (
    <Dialog defaultOpen>
      <DialogTrigger
        render={<Button variant="destructive">{t("web.designSystem.sample.remove")}</Button>}
      />
      <DialogContent>
        <DialogTitle>{t("web.designSystem.sample.removeTitle")}</DialogTitle>
        <DialogBody>
          <DialogDescription>{t("web.designSystem.sample.removeHint")}</DialogDescription>
        </DialogBody>
        <DialogFooter>
          <Cancel />
          <Button variant="destructive">{t("web.designSystem.sample.remove")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ),
};
