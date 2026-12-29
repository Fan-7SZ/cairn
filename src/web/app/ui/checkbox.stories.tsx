import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Checkbox } from "./checkbox.tsx";
import { Focused, StoryRow } from "./story.tsx";

export default { title: "基础/勾选" } satisfies Meta;

export const Checkboxes: StoryObj = {
  name: "Checkbox",
  render: () => {
    const text = t("web.designSystem.sample.gate");
    return (
      <>
        <StoryRow name="default / checked">
          <Checkbox>{text}</Checkbox>
          <Checkbox defaultChecked>{text}</Checkbox>
        </StoryRow>
        <StoryRow name="focus">
          <Focused>
            <Checkbox>{text}</Checkbox>
          </Focused>
          <Focused>
            <Checkbox defaultChecked>{text}</Checkbox>
          </Focused>
        </StoryRow>
      </>
    );
  },
};
