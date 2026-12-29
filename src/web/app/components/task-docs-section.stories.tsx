import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryRouter } from "../ui/story.tsx";
import { TaskDocsSection } from "./task-docs-section.tsx";

export default { title: "页面/交接单和实施文档" } satisfies Meta;

/** 摆一节, missing 是还没写实施文档 */
function Docs({ missing }: { missing: boolean }) {
  return (
    <StoryRouter>
      <TaskDocsSection
        owner="/abcdef01/tasks/T358"
        handoff={{ path: "/tasks/T358/handoff.md", missing: false }}
        implementation={{ path: "/tasks/T358/implementation.md", missing }}
      />
    </StoryRouter>
  );
}

export const Both: StoryObj = {
  name: "两份都在",
  render: () => <Docs missing={false} />,
};

export const NotWritten: StoryObj = {
  name: "实施文档还没写",
  render: () => <Docs missing />,
};
