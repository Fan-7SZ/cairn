import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Callout } from "./callout.tsx";
import { PageText } from "./page.tsx";
import { StoryRow } from "./story.tsx";

export default { title: "基础/提示卡片" } satisfies Meta;

export const Callouts: StoryObj = {
  name: "Callout",
  render: () => {
    const sentence = t("web.designSystem.sample.notChecked");
    return (
      <PageText>
        <StoryRow name="一行">
          <Callout title="cairn 不是 harness">{sentence}</Callout>
        </StoryRow>
        <StoryRow name="几行">
          <Callout title="cairn 不是 harness">{`${sentence} `.repeat(6)}</Callout>
        </StoryRow>
      </PageText>
    );
  },
};
