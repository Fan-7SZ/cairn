import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Badge } from "./badge.tsx";
import { StoryRow } from "./story.tsx";

export default { title: "标签/徽章" } satisfies Meta;

export const Badges: StoryObj = {
  name: "Badge",
  render: () => {
    const text = t("web.designSystem.sample.tag");
    return (
      <StoryRow>
        <Badge variant="secondary">{text}</Badge>
        <Badge variant="outline">{text}</Badge>
        <Badge variant="outline-muted">{text}</Badge>
        <Badge variant="default">{text}</Badge>
        <Badge variant="primary-soft">{text}</Badge>
        <Badge variant="success-soft">{text}</Badge>
        <Badge variant="warning">{text}</Badge>
        <Badge variant="warning-soft">{text}</Badge>
        <Badge variant="destructive-soft">{text}</Badge>
        <Badge variant="dropped">{text}</Badge>
      </StoryRow>
    );
  },
};
