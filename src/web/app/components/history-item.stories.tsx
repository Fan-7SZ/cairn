import type { Meta, StoryObj } from "@storybook/react-vite";
import { List } from "../ui/list.tsx";
import { HistoryItem } from "./history-item.tsx";

export default { title: "列表/状态历史行" } satisfies Meta;

const LONG =
  "架构页两处小偏差：「看板的零件」里 reducer 的说法对 edit 不准，页头更新记录缺 T250。\n第二处是文件清单没有写新加的 props.ts，依赖库也少了一个；改完以后重新核一遍这两节，其余的沿用上一轮的结果。";

export const Card: StoryObj = {
  name: "卡片，原因很长",
  render: () => (
    <List>
      <HistoryItem
        kind="card"
        row={{
          from_state: "developing",
          to_state: "validating",
          message: null,
          at: "2026-12-08T04:21:00",
        }}
      />
      <HistoryItem
        kind="card"
        row={{
          from_state: "validating",
          to_state: "developing",
          message: LONG,
          at: "2026-12-08T03:12:00",
        }}
      />
      <HistoryItem
        kind="card"
        row={{
          from_state: "developing",
          to_state: "validating",
          message: "说明",
          at: "2026-12-08T03:07:00",
        }}
      />
      <HistoryItem
        kind="card"
        row={{ from_state: null, to_state: "inbox", message: null, at: "2026-12-01T09:30:00" }}
      />
    </List>
  ),
};

export const Task: StoryObj = {
  name: "Task",
  render: () => (
    <List>
      <HistoryItem
        kind="task"
        row={{ from_state: "todo", to_state: "doing", message: null, at: "2026-12-08T04:21:00" }}
      />
    </List>
  ),
};
