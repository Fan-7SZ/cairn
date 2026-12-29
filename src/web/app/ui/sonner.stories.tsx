import type { Meta, StoryObj } from "@storybook/react-vite";
import { t } from "#core/utils/i18n.ts";
import { Button } from "./button.tsx";
import { Toaster, toast } from "./sonner.tsx";
import { StoryRow } from "./story.tsx";
import { Code } from "./text.tsx";

export default { title: "基础/一行提示" } satisfies Meta;

export const Toasts: StoryObj = {
  name: "Sonner",
  render: () => {
    const accepted = t("web.designSystem.sample.accepted");
    return (
      <>
        <Toaster />
        <StoryRow>
          <Button
            variant="outline"
            onClick={() =>
              toast(t("web.designSystem.sample.moved"), {
                description: (
                  <>
                    {t("web.designSystem.sample.next")} <Code>/cairn-verify C118</Code>
                  </>
                ),
                duration: Number.POSITIVE_INFINITY,
                closeButton: true,
              })
            }
          >
            banner
          </Button>
          <Button variant="outline" onClick={() => toast.success(accepted)}>
            success
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              toast.success(accepted, {
                action: { label: t("web.designSystem.sample.view"), onClick: () => {} },
              })
            }
          >
            success, action
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              toast.error(t("web.designSystem.sample.failed"), {
                description: t("web.designSystem.sample.failedHint"),
                closeButton: true,
              })
            }
          >
            error
          </Button>
        </StoryRow>
      </>
    );
  },
};
