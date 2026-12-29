import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CardState } from "#core/domain/card.ts";
import type { TaskAssignment, TaskState } from "#core/domain/task.ts";
import type { RowVersion, StartGaps, TaskListRow } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { taskShape } from "../task-list.ts";
import { StoryRouter } from "../ui/story.tsx";
import { ListPage } from "./list-page.tsx";
import { TaskTable } from "./task-table.tsx";

export default { title: "页面/Task 列表", parameters: { layout: "fullscreen" } } satisfies Meta;

const v2: RowVersion = { kind: "unreleased", id: "V2", type: "y" };
const v1: RowVersion = { kind: "released", id: "V1", number: "0.1.0" };

function card(id: string, title: string, state: CardState, version: RowVersion) {
  return { id, title, state, version };
}

const developing = card("C1", "导入时跳过重复的记录", "developing", v2);
const discussing = card(
  "C3",
  "从旧版本升级上来的项目，打开时先把缺的字段补齐，标题很长放不下的时候在这里省略，标题很长放不下的时候在这里省略，标题很长放不下的时候在这里省略",
  "discussing",
  v2,
);
const delayed = card("C12", "导出的文件打不开", "ready", null);
const released = card("C2", "登录页", "done", v1);

function task(
  id: string,
  title: string,
  state: TaskState,
  more: Partial<TaskListRow> = {},
): TaskListRow {
  return { id, title, state, flag: undefined, assignment: undefined, card: developing, ...more };
}

/** 造一个待开始的 */
function todo(
  id: string,
  title: string,
  startGaps: StartGaps,
  more: Partial<TaskListRow> = {},
): TaskListRow {
  return task(id, title, "todo", { startGaps, ...more });
}

const by = (assignee: "agent" | "subagent" | "user", result: TaskAssignment["result"] = null) => ({
  assignment: { assignee, result, worktree: null },
});

const rows: TaskListRow[] = [
  task("T1", "没标过", "verifying"),
  task("T2", "子 agent 正在核", "verifying", by("subagent")),
  task("T3", "要用户看", "verifying", by("user")),
  task("T4", "核对通过", "verifying", by("user", "passed")),
  task("T5", "核对没通过", "verifying", by("user", "failed")),
  task("T6", "agent 在做", "doing", by("agent")),
  task("T7", "没标谁在做", "doing"),
  todo("T8", "能开始的", { blockedBy: [], cardNotDeveloping: false }),
  todo("T358", "被挡着的", { blockedBy: ["T8", "C117", "T7"], cardNotDeveloping: false }),
  todo(
    "T9",
    "卡片退回了技术讨论",
    { blockedBy: [], cardNotDeveloping: true },
    { card: discussing, flag: "review" },
  ),
  todo(
    "T10",
    "两样原因都有，标题很长放不下的时候在这里省略，标题很长放不下的时候在这里省略，标题很长放不下的时候在这里省略",
    { blockedBy: ["T8", "T9"], cardNotDeveloping: true },
    { card: discussing, flag: "review" },
  ),
  todo(
    "T11",
    "卡片推迟了",
    { blockedBy: [], cardNotDeveloping: true },
    { card: delayed, flag: "delayed" },
  ),
  task("T12", "做完的", "done", { card: released }),
  task("T13", "不做了的", "dropped", { card: released }),
];
const openRows = rows.filter(({ state }) => state !== "done" && state !== "dropped");

/** 摆一页 Task, query 是网址里的参数 */
function Tasks({ query = "", listed = openRows }: { query?: string; listed?: TaskListRow[] }) {
  return (
    <StoryRouter path={`/abcdef01/tasks?${query}`}>
      <ListPage
        title={t("web.page.tasks")}
        shape={taskShape({ rows: listed, focused: ["V3", "V2"] })}
        rows={listed}
        empty={t("web.lists.noTasks")}
        noMatch={t("web.lists.noMatchedTasks")}
        preview={undefined}
        previewWidth={50}
        renderPreview={() => null}
      >
        {(grouped) => <TaskTable {...grouped} />}
      </ListPage>
    </StoryRouter>
  );
}

export const ByState: StoryObj = {
  name: "按状态",
  render: () => <Tasks query="ended=1" listed={rows} />,
};

export const ByCard: StoryObj = {
  name: "按卡片",
  render: () => <Tasks query="by=card&ended=1" listed={rows} />,
};

export const Closed: StoryObj = {
  name: "按卡片，收起一组",
  render: () => <Tasks query="by=card&closed=C1" />,
};

export const MenuOpen: StoryObj = {
  name: "状态的菜单展开",
  render: () => <Tasks query="state=todo" />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: new RegExp(`^${t("web.property.state")}`) }),
    );
  },
};

export const Empty: StoryObj = { name: "没有 Task", render: () => <Tasks listed={[]} /> };

export const NoMatch: StoryObj = {
  name: "筛选以后没有",
  render: () => <Tasks query="state=doing&version=none" />,
};
