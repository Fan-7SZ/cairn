import type { Meta, StoryObj } from "@storybook/react-vite";
import { ReleaseNotesSection } from "./release-notes-section.tsx";

export default { title: "页面/版本说明" } satisfies Meta;

export const Notes: StoryObj = {
  name: "版本说明",
  render: () => (
    <ReleaseNotesSection notes="第一个能用的版本：可以登记卡片、拆 Task、发布版本，用 cairn 管理 cairn 自己。" />
  ),
};

export const Paragraphs: StoryObj = {
  name: "版本说明，两段话",
  render: () => (
    <ReleaseNotesSection
      notes={"可以在网页上管理卡片、Task 和版本。\n\n已知问题：窗口很窄时，表格要左右滑动。"}
    />
  ),
};
