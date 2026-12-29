import type { Meta, StoryObj } from "@storybook/react-vite";
import type { TaskAssignment } from "#core/domain/task.ts";
import { PropertyAside, PropertyList } from "../ui/property-list.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { TaskProperties, type TaskPropertiesData } from "./task-properties.tsx";

export default {
  title: "页面/Task 的右侧一列",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

/** 摆一个实现中的 Task 的右侧一列 */
function Properties(changed: Partial<TaskPropertiesData>) {
  const task: TaskPropertiesData = {
    id: "T358",
    state: "doing",
    worktree: null,
    card: "C149",
    version: { id: "V2", label: "V2" },
    blockedBy: [],
    dependents: [],
    links: [],
    ...changed,
  };
  return (
    <StoryRouter>
      <PropertyAside>
        <PropertyList>
          <TaskProperties task={task} />
        </PropertyList>
      </PropertyAside>
    </StoryRouter>
  );
}

const WORKTREE = "/Users/me/code/cairn/.claude/worktrees/t358";

const SUBAGENT: TaskAssignment = { assignee: "subagent", result: null, worktree: WORKTREE };

export const Unassigned: StoryObj = {
  name: "实现中，没标过",
  render: () => <Properties />,
};

export const InWorktree: StoryObj = {
  name: "实现中，子 agent，带工作区",
  render: () => <Properties assignment={SUBAGENT} worktree={WORKTREE} />,
};

export const Delayed: StoryObj = {
  name: "随卡片推迟",
  render: () => <Properties flag="delayed" />,
};

export const Review: StoryObj = {
  name: "待审查",
  render: () => <Properties flag="review" />,
};

export const UnassignedInWorktree: StoryObj = {
  name: "待审查，标记清掉了，工作区还在",
  render: () => <Properties flag="review" worktree={WORKTREE} />,
};

export const Unchecked: StoryObj = {
  name: "验证中，没标过",
  render: () => <Properties state="verifying" />,
};

export const CheckedInWorktree: StoryObj = {
  name: "验证中，子 agent，带工作区",
  render: () => <Properties state="verifying" assignment={SUBAGENT} worktree={WORKTREE} />,
};

export const CheckFailed: StoryObj = {
  name: "验证中，核对没通过",
  render: () => (
    <Properties state="verifying" assignment={{ assignee: "user", result: "failed" }} />
  ),
};
