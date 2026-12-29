import type { Meta, StoryObj } from "@storybook/react-vite";
import { ChevronDownIcon, EllipsisVerticalIcon, PlusIcon } from "lucide-react";
import type { ReactElement } from "react";
import { t } from "#core/utils/i18n.ts";
import { Button, IconButton } from "./button.tsx";
import { Focused, Hovered, StoryRow } from "./story.tsx";

export default { title: "基础/按钮" } satisfies Meta;

/** 把一种按钮的四种状态排成一行: 平时、停上去、有焦点、禁用 */
function ButtonStates({
  name,
  normal,
  off,
}: {
  name: string;
  normal: ReactElement;
  off: ReactElement;
}) {
  return (
    <StoryRow name={name}>
      {normal}
      <Hovered>{normal}</Hovered>
      <Focused>{normal}</Focused>
      {off}
    </StoryRow>
  );
}

export const Buttons: StoryObj = {
  name: "Button",
  render: () => {
    const text = t("web.designSystem.sample.done");
    return (
      <>
        <ButtonStates
          name="default"
          normal={<Button>{text}</Button>}
          off={<Button disabled>{text}</Button>}
        />
        <ButtonStates
          name="outline"
          normal={<Button variant="outline">{text}</Button>}
          off={
            <Button variant="outline" disabled>
              {text}
            </Button>
          }
        />
        <ButtonStates
          name="destructive"
          normal={<Button variant="destructive">{text}</Button>}
          off={
            <Button variant="destructive" disabled>
              {text}
            </Button>
          }
        />
        <ButtonStates
          name="link"
          normal={<Button variant="link">{text}</Button>}
          off={
            <Button variant="link" disabled>
              {text}
            </Button>
          }
        />
        <ButtonStates
          name="default, sm"
          normal={<Button size="sm">{text}</Button>}
          off={
            <Button size="sm" disabled>
              {text}
            </Button>
          }
        />
        <ButtonStates
          name="outline, sm"
          normal={
            <Button variant="outline" size="sm">
              {text}
            </Button>
          }
          off={
            <Button variant="outline" size="sm" disabled>
              {text}
            </Button>
          }
        />
        <StoryRow name="icon">
          <Button variant="outline">
            <PlusIcon />
            {text}
          </Button>
          <Button variant="outline">
            {text}
            <ChevronDownIcon />
          </Button>
          <Button variant="outline" size="sm">
            <PlusIcon />
            {text}
          </Button>
        </StoryRow>
      </>
    );
  },
};

export const IconButtons: StoryObj = {
  name: "Button 图标",
  render: () => {
    const label = t("web.designSystem.sample.more");
    return (
      <>
        <ButtonStates
          name="outline"
          normal={
            <IconButton variant="outline" aria-label={label}>
              <EllipsisVerticalIcon />
            </IconButton>
          }
          off={
            <IconButton variant="outline" aria-label={label} disabled>
              <EllipsisVerticalIcon />
            </IconButton>
          }
        />
        <ButtonStates
          name="ghost"
          normal={
            <IconButton variant="ghost" aria-label={label}>
              <EllipsisVerticalIcon />
            </IconButton>
          }
          off={
            <IconButton variant="ghost" aria-label={label} disabled>
              <EllipsisVerticalIcon />
            </IconButton>
          }
        />
      </>
    );
  },
};
