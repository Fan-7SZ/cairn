import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import type { Assignment } from "#core/domain/assignee.ts";
import { Button } from "../ui/button.tsx";
import { StoryRow } from "../ui/story.tsx";
import { CheckResultMenu } from "./check-result-menu.tsx";
import { AssignmentBadge } from "./state-badge.tsx";

export default { title: "菜单/核对" } satisfies Meta;

/** 摆一个标记和改它的菜单 */
function Marked({ from }: { from: Assignment | null }) {
  const [assignment, setAssignment] = useState(from);
  return (
    <StoryRow>
      {assignment && <AssignmentBadge assignment={assignment} />}
      <CheckResultMenu
        trigger={<Button variant="outline">open</Button>}
        assignment={assignment}
        onSelect={(result) => setAssignment({ assignee: "user", result })}
      />
    </StoryRow>
  );
}

export const Menu: StoryObj = {
  name: "菜单/核对",
  render: () => <Marked from={{ assignee: "user", result: "passed" }} />,
};

export const ByAgent: StoryObj = {
  name: "标着子 agent",
  render: () => <Marked from={{ assignee: "subagent", result: null }} />,
};

export const Unmarked: StoryObj = {
  name: "没有标记",
  render: () => <Marked from={null} />,
};
