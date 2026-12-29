import type { Meta, StoryObj } from "@storybook/react-vite";
import { useState } from "react";
import { action } from "storybook/actions";
import { cardStateName } from "#core/domain/card.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledTask } from "../card-request.ts";
import { useDialogSubmit } from "../submit.ts";
import type { SubmitResult } from "../submit-result.ts";
import { StoryRouter } from "../ui/story.tsx";
import { type ListedTask, TaskSection } from "./task-section.tsx";

export default { title: "页面/Task" } satisfies Meta;

const tasks: ListedTask[] = [
  { id: "T210", title: "基础件：按组件树搭好页面、区块、列表", state: "done" },
  {
    id: "T211",
    title: "版本和 Epic 的 view 换成新组件",
    state: "verifying",
    assignment: { assignee: "user", result: "passed" },
  },
  {
    id: "T212",
    title: "卡片的 view 换成新组件",
    state: "doing",
    assignment: { assignee: "subagent", result: null },
  },
  { id: "T213", title: "Task 的 view 换成新组件", state: "todo" },
  { id: "T214", title: "单独一页看 history", state: "dropped" },
];

const LONG =
  "设计系统补齐语义组件，业务视图不再用 Box 自己拼，标题很长放不下的时候在这一行里省略，右边的标签留在原来的位置，不会被挤出去";

/** 造带同一种标记的几个 */
function flagged(flag: "delayed" | "review"): ListedTask[] {
  return [
    { id: "T215", title: "待开始的", state: "todo", flag },
    { id: "T216", title: LONG, state: "verifying", flag },
    { id: "T217", title: "做完的", state: "done", flag },
  ];
}

/** 摆能添加的一节, 提交后多出一行 */
function SavedTasks({ initial }: { initial: ListedTask[] }) {
  const [tasks, setTasks] = useState(initial);
  const { dialog, submit } = useDialogSubmit<FilledTask, unknown>({
    onDone: ({ title }) =>
      setTasks([...tasks, { id: `T${215 + tasks.length}`, title, state: "todo" }]),
  });
  const onSubmit = (task: FilledTask) => {
    action("onSubmit")(task);
    submit(task);
  };
  return <TaskSection tasks={tasks} add={{ control: dialog, onSubmit }} />;
}

/** 摆一页, first 是第一次提交的结果, 之后都加得上 */
function Adding({ initial, first }: { initial: ListedTask[]; first?: SubmitResult }) {
  const [saves] = useState(() => ({ count: 0 }));
  return (
    <StoryRouter
      path="/abcdef01/cards/C118"
      action={async ({ request }) => {
        saves.count++;
        if (first && saves.count === 1) return first;
        return { kind: "done", value: await request.json() };
      }}
    >
      <SavedTasks initial={initial} />
    </StoryRouter>
  );
}

export const CanAdd: StoryObj = {
  name: "Task，能添加",
  render: () => <Adding initial={tasks} />,
};

export const Refused: StoryObj = {
  name: "Task，第一次添加时卡片已经进了确认中",
  render: () => (
    <Adding
      initial={tasks}
      first={{
        kind: "refused",
        reason: t("task.cardCannotAddTasks", {
          id: "C118",
          state: cardStateName("validating"),
          allowed: `${cardStateName("discussing")} | ${cardStateName("developing")}`,
        }),
      }}
    />
  ),
};

export const CannotAdd: StoryObj = {
  name: "Task，不能添加",
  render: () => (
    <StoryRouter>
      <TaskSection tasks={tasks} />
    </StoryRouter>
  ),
};

export const Delayed: StoryObj = {
  name: "Task，随卡片推迟",
  render: () => (
    <StoryRouter>
      <TaskSection tasks={flagged("delayed")} />
    </StoryRouter>
  ),
};

export const Review: StoryObj = {
  name: "Task，待审查",
  render: () => <Adding initial={flagged("review")} />,
};

export const Locked: StoryObj = {
  name: "Task，锁上",
  render: () => (
    <StoryRouter>
      <TaskSection tasks={tasks.slice(0, 1)} lock={t("web.lock.done")} />
    </StoryRouter>
  ),
};

export const None: StoryObj = {
  name: "Task，暂无",
  render: () => <Adding initial={[]} />,
};
