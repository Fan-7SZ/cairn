import type { Meta, StoryObj } from "@storybook/react-vite";
import { StoryRouter } from "../ui/story.tsx";
import { ChangelogSection } from "./changelog-section.tsx";

export default { title: "页面/变更记录" } satisfies Meta;

/** 摆一节 */
function Changelog({ path }: { path: string | null }) {
  return (
    <StoryRouter>
      <ChangelogSection owner="/abcdef01/versions/V1" path={path} />
    </StoryRouter>
  );
}

export const Found: StoryObj = {
  name: "变更记录",
  render: () => <Changelog path="/Users/me/demo/.cairn/versions/V1/release.md" />,
};

export const Missing: StoryObj = {
  name: "文件不在，暂无",
  render: () => <Changelog path={null} />,
};
