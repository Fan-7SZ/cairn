import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { action } from "storybook/actions";
import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState, CardType } from "#core/domain/card.ts";
import type { CardGaps } from "#core/services/cards.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader, PageHeaderBar, PageHeaderId } from "../ui/page-header.tsx";
import { CardActions } from "./card-actions.tsx";
import { CardStateBadge } from "./state-badge.tsx";

export default {
  title: "页面/卡片的按钮",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

const NONE: CardGaps = {
  dev: { noTasks: false, noHandoff: [], blockedBy: [] },
  validate: [],
  drop: [],
};

/** 摆一张卡片页头上的一行 */
function Header({
  state,
  type = "story",
  assignment = null,
  gaps,
}: {
  state: CardState;
  type?: CardType;
  assignment?: Assignment | null;
  gaps?: Partial<CardGaps>;
}) {
  return (
    <PageHeader>
      <PageHeaderBar>
        <PageHeaderId>C118</PageHeaderId>
        <CardStateBadge state={state} />
        <CardActions
          state={state}
          type={type}
          assignment={assignment}
          gaps={{ ...NONE, ...gaps }}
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
    <Header state="pool" />
    <Header state="pool" type="spike" />
    <Header state="refining" />
    <Header state="ready" />
    <Header state="exploring" type="spike" />
    <Header state="discussing" />
    <Header state="developing" />
    <Header state="validating" />
    <Header state="done" />
    <Header state="dropped" />
  </>,
);

export const Checking = story(
  "确认中，按钮跟着核对走：没标过，agent、子 agent 在核，需要人工操作，没通过，通过",
  <>
    <Header state="validating" />
    <Header state="validating" assignment={{ assignee: "agent", result: null }} />
    <Header state="validating" assignment={{ assignee: "subagent", result: null }} />
    <Header state="validating" assignment={{ assignee: "user", result: null }} />
    <Header state="validating" assignment={{ assignee: "user", result: "failed" }} />
    <Header state="validating" assignment={{ assignee: "user", result: "passed" }} />
  </>,
);

export const DevBlocked = story(
  "不能进入开发",
  <>
    <Header state="discussing" gaps={{ dev: { noTasks: true, noHandoff: [], blockedBy: [] } }} />
    <Header
      state="discussing"
      gaps={{ dev: { noTasks: false, noHandoff: ["T2"], blockedBy: [] } }}
    />
    <Header
      state="discussing"
      gaps={{ dev: { noTasks: false, noHandoff: [], blockedBy: ["C12"] } }}
    />
    <Header
      state="discussing"
      gaps={{ dev: { noTasks: false, noHandoff: ["T1", "T2", "T3"], blockedBy: ["C12", "T5"] } }}
    />
    <Header
      state="discussing"
      gaps={{
        dev: {
          noTasks: false,
          noHandoff: ["T1", "T2", "T3"],
          blockedBy: Array.from({ length: 20 }, (_, index) => `C${index + 100}`),
        },
      }}
    />
  </>,
);

export const TasksOpen = story(
  "还有 Task 没结束，也不能废弃",
  <>
    <Header
      state="developing"
      gaps={{ validate: [{ id: "T2", state: "doing" }], drop: [{ id: "T2", state: "doing" }] }}
    />
    <Header
      state="developing"
      gaps={{
        validate: [
          { id: "T2", state: "doing" },
          { id: "T3", state: "todo" },
        ],
        drop: [
          { id: "T1", state: "done" },
          { id: "T2", state: "doing" },
        ],
      }}
    />
  </>,
);
