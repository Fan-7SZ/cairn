import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Focused, StoryColumn, StoryRow } from "./story.tsx";
import { Textarea } from "./textarea.tsx";

export default { title: "基础/多行输入框" } satisfies Meta;

export const Textareas: StoryObj = {
  name: "Textarea",
  render: () => {
    const text = t("web.designSystem.sample.input");
    return (
      <>
        <StoryRow name="default / filled">
          <StoryColumn>
            <Textarea aria-label="default" placeholder={text} />
          </StoryColumn>
          <StoryColumn>
            <Textarea aria-label="filled" defaultValue={text} />
          </StoryColumn>
        </StoryRow>
        <StoryRow name="focus">
          <Focused>
            <StoryColumn>
              <Textarea aria-label="focus" defaultValue={text} />
            </StoryColumn>
          </Focused>
        </StoryRow>
      </>
    );
  },
};
