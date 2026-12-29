import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { t } from "#core/utils/i18n.ts";
import { Focused, StoryRow } from "./story.tsx";
import { ToggleGroup, ToggleGroupItem } from "./toggle-group.tsx";

export default { title: "基础/分段按钮" } satisfies Meta;

/** 摆一组点得动的 */
function Sample() {
  const [value, setValue] = useState("epic");
  return (
    <ToggleGroup label={t("web.lists.groupBy")} value={value} onValueChange={setValue}>
      <ToggleGroupItem value="epic">{t("web.lists.byEpic")}</ToggleGroupItem>
      <ToggleGroupItem value="state">{t("web.lists.byState")}</ToggleGroupItem>
    </ToggleGroup>
  );
}

export const Toggles: StoryObj = {
  name: "分段按钮",
  render: () => (
    <>
      <StoryRow>
        <Sample />
      </StoryRow>
      <Focused>
        <StoryRow>
          <Sample />
        </StoryRow>
      </Focused>
    </>
  ),
};
