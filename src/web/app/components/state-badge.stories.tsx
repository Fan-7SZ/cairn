import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { fireEvent, screen } from "storybook/test";
import { t } from "#core/utils/i18n.ts";
import { StoryRow } from "../ui/story.tsx";
import {
  AssignmentBadge,
  CardStateBadge,
  HintedAssignmentBadge,
  HintedCardStateBadge,
  MarkBadge,
  TaskFlagBadge,
  TaskStateBadge,
  VersionStateBadge,
} from "./state-badge.tsx";

export default { title: "标签/状态标签" } satisfies Meta;

export const StateBadges: StoryObj = {
  name: "状态标签",
  render: () => (
    <>
      <StoryRow>
        <CardStateBadge state="inbox" />
        <CardStateBadge state="pool" />
        <CardStateBadge state="ready" />
        <TaskStateBadge state="todo" />
        <CardStateBadge state="refining" />
        <CardStateBadge state="exploring" />
        <CardStateBadge state="discussing" />
        <CardStateBadge state="developing" />
        <TaskStateBadge state="doing" />
        <TaskStateBadge state="verifying" />
      </StoryRow>
      <StoryRow>
        <VersionStateBadge state="open" />
        <CardStateBadge state="validating" />
        <CardStateBadge state="done" />
        <VersionStateBadge state="verified" />
        <CardStateBadge state="dropped" />
        <TaskFlagBadge flag="review" />
        <MarkBadge mark="delayed" />
        <TaskFlagBadge flag="delayed" />
        <VersionStateBadge state="released" />
      </StoryRow>
      <StoryRow>
        <AssignmentBadge assignment={{ assignee: "user", result: "failed" }} />
        <AssignmentBadge assignment={{ assignee: "user", result: null }} />
        <MarkBadge mark="needsCheck" />
        <AssignmentBadge assignment={{ assignee: "user", result: "passed" }} />
        <MarkBadge mark="unchecked" />
        <MarkBadge mark="canValidate" />
        <MarkBadge mark="canRelease" />
      </StoryRow>
    </>
  ),
};

/** 摆带提示的几个, 键盘移到第一个上面 */
function hintStory(name: string, badges: ReactNode, hint: () => string): StoryObj {
  return {
    name,
    render: () => <StoryRow>{badges}</StoryRow>,
    play: async ({ canvas }) => {
      const [first] = canvas.getAllByRole("button");
      first.focus();
      fireEvent.mouseEnter(first);
      await screen.findByText(hint());
    },
  };
}

export const InAgent: StoryObj = hintStory(
  "状态标签，在 agent 里做的，提示开着",
  <>
    <HintedCardStateBadge state="refining" />
    <HintedCardStateBadge state="exploring" />
    <HintedCardStateBadge state="discussing" />
    <HintedCardStateBadge state="developing" />
  </>,
  () => t("web.badge.inAgentHint"),
);

export const Review: StoryObj = hintStory("待审查，提示开着", <TaskFlagBadge flag="review" />, () =>
  t("web.badge.reviewHint"),
);

export const Manual: StoryObj = hintStory(
  "需要人工操作，提示开着",
  <HintedAssignmentBadge assignment={{ assignee: "user", result: null }} />,
  () => t("web.badge.manualHint"),
);

export const ManualVerified: StoryObj = hintStory(
  "需要人工操作，版本已确认，提示开着",
  <HintedAssignmentBadge assignment={{ assignee: "user", result: null }} verified />,
  () => t("web.badge.manualVerifiedHint"),
);
