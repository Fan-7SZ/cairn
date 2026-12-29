import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Input } from "./input.tsx";
import { Focused, StoryColumn, StoryRow } from "./story.tsx";

export default { title: "基础/输入框" } satisfies Meta;

export const Inputs: StoryObj = {
  name: "Input",
  render: () => {
    const text = t("web.designSystem.sample.input");
    return (
      <>
        <StoryRow name="default / filled">
          <StoryColumn>
            <Input aria-label="default" placeholder={text} />
          </StoryColumn>
          <StoryColumn>
            <Input aria-label="filled" defaultValue={text} />
          </StoryColumn>
        </StoryRow>
        <StoryRow name="focus / error">
          <Focused>
            <StoryColumn>
              <Input aria-label="focus" placeholder={text} />
            </StoryColumn>
          </Focused>
          <StoryColumn>
            <Input aria-label="error" aria-invalid placeholder={text} />
          </StoryColumn>
        </StoryRow>
        <StoryRow name="disabled">
          <StoryColumn>
            <Input aria-label="disabled" disabled defaultValue={text} />
          </StoryColumn>
        </StoryRow>
      </>
    );
  },
};
