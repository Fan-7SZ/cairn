import type { Meta, StoryObj } from "@storybook/react-vite";
import { action } from "storybook/actions";
import type { TaskListRow } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { taskShape } from "../task-list.ts";
import { StoryRouter } from "../ui/story.tsx";
import { ListPage } from "./list-page.tsx";
import { type PreviewedTask, TaskPreview } from "./task-preview.tsx";
import { TaskTable } from "./task-table.tsx";

export default { title: "页面/Task 的预览", parameters: { layout: "fullscreen" } } satisfies Meta;

const card: TaskListRow["card"] = {
  id: "C149",
  title: "没发布的版本用编号指",
  state: "developing",
  version: { kind: "unreleased", id: "V2", type: "y" },
};

const free = { blockedBy: [], cardNotDeveloping: false };

const rows: TaskListRow[] = [
  {
    id: "T1",
    title: "某个 Task 的标题",
    state: "verifying",
    flag: undefined,
    assignment: { assignee: "user", result: null, worktree: null },
    card,
  },
  {
    id: "T358",
    title: "手测清单改成版本编号",
    state: "doing",
    flag: undefined,
    assignment: { assignee: "subagent", result: null, worktree: null },
    card,
  },
  {
    id: "T2",
    title: "某个 Task 的标题",
    state: "todo",
    flag: undefined,
    assignment: undefined,
    card,
    startGaps: free,
  },
  {
    id: "T3",
    title: "某个 Task 的标题",
    state: "todo",
    flag: undefined,
    assignment: undefined,
    card,
    startGaps: { ...free, blockedBy: ["T2"] },
  },
  {
    id: "T4",
    title: "某个 Task 的标题",
    state: "todo",
    flag: "review",
    assignment: undefined,
    card,
    startGaps: { ...free, cardNotDeveloping: true },
  },
];

const doing: PreviewedTask = {
  id: "T358",
  state: "doing",
  assignment: { assignee: "subagent", result: null },
  worktree: null,
  card: card.id,
  version: { id: "V2", label: "V2" },
  title: "手测清单改成版本编号：没发布的版本用 V1，逐节跑通",
  description:
    "C146 之后没发布的版本用编号指，docs/manual-check.md 多数节还在用 0.1.0，第 6、26 节的插库命令列数也不对",
  handoff: { path: "/work/T358/handoff.md", missing: false },
  implementation: { path: "/work/T358/implementation.md", missing: false },
  materials: [
    { source: "/work/验收-skill和文档.md", missing: false },
    { source: "/work/spec.md", tag: "原型", description: "第 7 节", missing: false },
    {
      source: "/work/product_description.md",
      tag: "原型",
      description: "版本相关的命令",
      missing: false,
    },
  ],
  verification: [
    "/work/验收-skill和文档.md 第 5 节第 1 条，照清单逐节跑",
    "manual-check.md 里插库的命令，每一条都写了列名",
    "manual-check.md 里剩下的版本号，指的都是已发布或不存在的版本",
    "实施文档里删掉、重写的行，每一处都写了原因",
  ],
  files: ["/work/验收-skill和文档.md"],
  blockedBy: [{ kind: "task", id: "T357", title: "改命令的说明", state: "done" }],
  dependents: [],
  links: [],
  access: { can: "all" },
};

/** 摆一页 Task, 右边是 task 的预览 */
function Previewed({ task }: { task: PreviewedTask }) {
  return (
    <StoryRouter path={`/abcdef01/tasks?preview=${task.id}`}>
      <ListPage
        title={t("web.page.tasks")}
        shape={taskShape({ rows, focused: ["V2"] })}
        rows={rows}
        empty={t("web.lists.noTasks")}
        noMatch={t("web.lists.noMatchedTasks")}
        preview={task}
        previewWidth={50}
        renderPreview={(shown) => <TaskPreview task={shown} onClose={action("onClose")} />}
      >
        {(grouped) => <TaskTable {...grouped} />}
      </ListPage>
    </StoryRouter>
  );
}

export const Doing: StoryObj = { name: "实现中", render: () => <Previewed task={doing} /> };

export const Done: StoryObj = {
  name: "已完成，只能加资料",
  render: () => (
    <Previewed task={{ ...doing, state: "done", access: { can: "add", lock: "done" } }} />
  ),
};
