import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { action } from "storybook/actions";
import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState } from "#core/domain/card.ts";
import type { TaskState } from "#core/domain/task.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader, PageHeaderBar, PageHeaderId } from "../ui/page-header.tsx";
import { TaskStateBadge } from "./state-badge.tsx";
import { TaskActions } from "./task-actions.tsx";

export default {
  title: "页面/Task 的按钮",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

/** 摆一个 Task 页头上的一行 */
function Header({
  state,
  card = "developing",
  assignment = null,
  blockedBy = [],
}: {
  state: TaskState;
  card?: CardState;
  assignment?: Assignment | null;
  blockedBy?: string[];
}) {
  return (
    <PageHeader>
      <PageHeaderBar>
        <PageHeaderId>T358</PageHeaderId>
        <TaskStateBadge state={state} />
        <TaskActions
          state={state}
          assignment={assignment}
          gaps={{ card: { id: "C149", state: card }, blockedBy, noImplementation: false }}
          onStep={action("onStep")}
          onCheck={action("onCheck")}
        />
      </PageHeaderBar>
    </PageHeader>
  );
}

function story(name: string, children: ReactNode): StoryObj {
  return { name, render: () => <Page>{children}</Page> };
}

export const States = story(
  "每个状态",
  <>
    <Header state="todo" />
    <Header state="doing" />
    <Header state="verifying" />
    <Header state="done" />
    <Header state="done" card="done" />
    <Header state="dropped" />
  </>,
);

export const Checking = story(
  "验证中，按钮跟着核对走：没标过，agent、子 agent 在核，需要人工操作，没通过，通过",
  <>
    <Header state="verifying" />
    <Header state="verifying" assignment={{ assignee: "agent", result: null }} />
    <Header state="verifying" assignment={{ assignee: "subagent", result: null }} />
    <Header state="verifying" assignment={{ assignee: "user", result: null }} />
    <Header state="verifying" assignment={{ assignee: "user", result: "failed" }} />
    <Header state="verifying" assignment={{ assignee: "user", result: "passed" }} />
  </>,
);

export const Blocked = story(
  "被挡着",
  <>
    <Header state="todo" blockedBy={["T357"]} />
    <Header state="todo" blockedBy={["T357", "C12"]} />
    <Header state="todo" blockedBy={Array.from({ length: 20 }, (_, index) => `T${index + 330}`)} />
  </>,
);

export const CardNotDeveloping = story(
  "卡片不在开发中",
  <>
    <Header state="todo" card="discussing" />
    <Header state="doing" card="ready" />
    <Header state="verifying" card="ready" />
    <Header state="done" card="validating" />
  </>,
);

export const SeveralReasons = story(
  "几个原因一起",
  <Header state="todo" card="discussing" blockedBy={["T357", "C12"]} />,
);

export const FinishDirectlyOff = story(
  "直接完成在菜单里点不了",
  <Header state="doing" card="ready" />,
);
