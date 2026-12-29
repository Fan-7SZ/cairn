import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ComponentProps } from "react";
import { HistorySection } from "./history-section.tsx";

export default { title: "页面/状态历史" } satisfies Meta;

const rows: ComponentProps<typeof HistorySection>["rows"] = [
  { id: 1, from_state: null, to_state: "inbox", message: null, at: "2026-12-01T09:30:00" },
  { id: 2, from_state: "inbox", to_state: "pool", message: null, at: "2026-12-01T09:42:00" },
  {
    id: 3,
    from_state: "pool",
    to_state: "refining",
    message: "先看清几处重复再定做法",
    at: "2026-12-02T10:00:00",
  },
  { id: 4, from_state: "refining", to_state: "ready", message: null, at: "2026-12-03T18:20:00" },
];

export const Four: StoryObj = {
  name: "四条，只列最近三条",
  render: () => <HistorySection kind="card" rows={rows} />,
};

export const Three: StoryObj = {
  name: "三条，全部列出",
  render: () => <HistorySection kind="card" rows={rows.slice(0, 3)} />,
};
