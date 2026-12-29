import type { Meta, StoryObj } from "@storybook/react-vite";
import { ConclusionSection } from "./conclusion-section.tsx";

export default { title: "页面/结论、废弃原因" } satisfies Meta;

export const Conclusion: StoryObj = {
  name: "结论",
  render: () => (
    <ConclusionSection
      state="done"
      rows={[
        {
          message:
            "确认通过：10 条验收标准，9 条符合；第 10 条查出终端很窄时长路径仍带行首空格，定为留着，记进收件箱",
        },
      ]}
    />
  ),
};

export const DropReason: StoryObj = {
  name: "废弃原因",
  render: () => (
    <ConclusionSection
      state="dropped"
      rows={[{ message: "看板已经能按分组筛选，不再需要单独的视图" }]}
    />
  ),
};

export const Duplicate: StoryObj = {
  name: "废弃原因，与其他卡片重复",
  render: () => <ConclusionSection state="dropped" rows={[{ message: "duplicate of C12" }]} />,
};
