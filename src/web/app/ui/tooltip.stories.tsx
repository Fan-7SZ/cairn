import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Button } from "./button.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

export default { title: "基础/提示说明", parameters: { layout: "centered" } } satisfies Meta;

export const Tooltips: StoryObj = {
  name: "Tooltip",
  render: () => (
    <Tooltip defaultOpen>
      <TooltipTrigger
        render={<Button variant="outline">{t("web.designSystem.sample.done")}</Button>}
      />
      <TooltipContent>{t("web.designSystem.sample.notDeveloping")}</TooltipContent>
    </Tooltip>
  ),
};
