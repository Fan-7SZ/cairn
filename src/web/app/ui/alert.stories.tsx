import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Alert, AlertText } from "./alert.tsx";
import { StoryDialogWidth, StoryRow } from "./story.tsx";

export default { title: "基础/提醒" } satisfies Meta;

export const Variants: StoryObj = {
  name: "Alert",
  render: () => {
    const text = <AlertText>{t("web.designSystem.sample.notChecked")}</AlertText>;
    return (
      <>
        <StoryRow name="variant=default">
          <StoryDialogWidth>
            <Alert>{text}</Alert>
          </StoryDialogWidth>
        </StoryRow>
        <StoryRow name="variant=warning">
          <StoryDialogWidth>
            <Alert variant="warning">{text}</Alert>
          </StoryDialogWidth>
        </StoryRow>
        <StoryRow name="variant=destructive">
          <StoryDialogWidth>
            <Alert variant="destructive">{text}</Alert>
          </StoryDialogWidth>
        </StoryRow>
        <StoryRow name="variant=warning, 两句">
          <StoryDialogWidth>
            <Alert variant="warning">
              {text}
              {text}
            </Alert>
          </StoryDialogWidth>
        </StoryRow>
      </>
    );
  },
};
