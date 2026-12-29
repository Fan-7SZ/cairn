import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { flushSync } from "react-dom";
import { action } from "storybook/actions";
import { type CardState, cardStateName } from "#core/domain/card.ts";
import { taskStateName } from "#core/domain/task.ts";
import { t } from "#core/utils/i18n.ts";
import { showDisconnected } from "../connection.tsx";
import { Button } from "../ui/button.tsx";
import { Toaster } from "../ui/sonner.tsx";
import { StoryRow } from "../ui/story.tsx";
import { showDone, showNotDone, useMoveBanner } from "./toasts.tsx";

export default { title: "提示/横幅和一行提示" } satisfies Meta;

/** 摆一张能推进、能换成另一张的卡片 */
function BannerCard() {
  const [id, setId] = useState("C118");
  const [state, setState] = useState<CardState>("ready");
  const showMoved = useMoveBanner(id, state);
  return (
    <StoryRow>
      <Button
        variant="outline"
        onClick={() => {
          // 页面上是先换成新状态, 再出横幅
          flushSync(() => setState("discussing"));
          showMoved({
            from: cardStateName("ready"),
            to: cardStateName("discussing"),
            skill: "cairn-plan",
          });
        }}
      >
        ready → discussing
      </Button>
      <Button
        variant="outline"
        onClick={() => {
          flushSync(() => setState("developing"));
          showMoved({
            from: cardStateName("discussing"),
            to: cardStateName("developing"),
            skill: "cairn-implement",
            target: t("web.toast.anyTask"),
          });
        }}
      >
        discussing → developing
      </Button>
      <Button variant="outline" onClick={() => setState("done")}>
        → done
      </Button>
      <Button variant="outline" onClick={() => setId("C119")}>
        C119
      </Button>
    </StoryRow>
  );
}

export const Toasts: StoryObj = {
  name: "Sonner",
  render: () => (
    <>
      <Toaster />
      <BannerCard />
      <StoryRow>
        <Button variant="outline" onClick={() => showDone(t("web.designSystem.sample.accepted"))}>
          success
        </Button>
        <Button
          variant="outline"
          onClick={() => showDone(t("web.designSystem.sample.accepted"), action("onView"))}
        >
          success, action
        </Button>
        <Button
          variant="outline"
          onClick={() =>
            showNotDone(t("web.toast.now", { id: "T358", state: taskStateName("doing") }))
          }
        >
          not done
        </Button>
        <Button variant="outline" onClick={showDisconnected}>
          disconnected
        </Button>
      </StoryRow>
    </>
  ),
};
