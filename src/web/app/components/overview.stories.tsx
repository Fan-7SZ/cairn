import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState } from "#core/domain/card.ts";
import type { TaskState } from "#core/domain/task.ts";
import type { ActiveRow, AttentionLabel, AttentionRow } from "#core/services/overview.ts";
import type { RowVersion } from "#core/services/web-lists.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader, PageHeaderTitle } from "../ui/page-header.tsx";
import { Hovered, StoryRouter } from "../ui/story.tsx";
import { ActiveSection, AttentionSection } from "./overview-sections.tsx";

export default { title: "页面/现状", parameters: { layout: "fullscreen" } } satisfies Meta;

const V2: RowVersion = { kind: "unreleased", id: "V2", type: "y" };
const LONG =
  "某张标题很长的卡片，长到一行放不下，所以后面这一段文字会被截断，只留下前面能看到的部分";

const agent: Assignment = { assignee: "agent", result: null };
const subagent: Assignment = { assignee: "subagent", result: null };
const byHand: Assignment = { assignee: "user", result: null };
const failed: Assignment = { assignee: "user", result: "failed" };
const passed: Assignment = { assignee: "user", result: "passed" };

/** 造需要留意里的一个 Task */
function waitingTask(id: string, label: AttentionLabel): AttentionRow {
  return { kind: "task", id, title: "某个 Task 的标题", card: "C4", label };
}

/** 造需要留意里的一张卡片 */
function waitingCard(id: string, label: AttentionLabel, title = "某张卡的标题"): AttentionRow {
  return { kind: "card", id, title, version: V2, label };
}

/** 造需要留意里的一个版本, 可以发布的带没勾的检查点有几个 */
function waitingVersion(id: string, label: AttentionLabel, uncheckedGates?: number): AttentionRow {
  const state = label === "canRelease" ? "verified" : "open";
  return { kind: "version", id, goal: "某个版本的目标", state, label, uncheckedGates };
}

/** 造正在处理里的一张卡片 */
function activeCard(
  id: string,
  state: CardState,
  version: RowVersion = V2,
  assignment?: Assignment,
): ActiveRow {
  return { kind: "card", id, title: "某张卡的标题", version, state, assignment };
}

/** 造正在处理里的一个 Task */
function activeTask(
  id: string,
  state: TaskState,
  assignment?: Assignment,
  title = "某个 Task 的标题",
): ActiveRow {
  return {
    kind: "task",
    id,
    title,
    card: "C2",
    state,
    indented: true,
    assignment,
  };
}

function inbox(count: number, hasNew: boolean): AttentionRow {
  return { kind: "inbox", count, hasNew };
}

/** 把几块摆成一页 */
function pageStory(sections: ReactNode): StoryObj {
  return {
    render: () => (
      <StoryRouter>
        <Page>{sections}</Page>
      </StoryRouter>
    ),
  };
}

export const Full: StoryObj = {
  name: "整页",
  ...pageStory(
    <>
      <PageHeader>
        <PageHeaderTitle>现状</PageHeaderTitle>
      </PageHeader>
      <AttentionSection
        rows={[
          waitingTask("T1", byHand),
          waitingCard("C1", failed),
          waitingCard("C118", passed),
          waitingCard("C6", "needsCheck"),
          waitingVersion("V3", "canRelease", 2),
          waitingCard("C3", "canValidate"),
          inbox(10, true),
        ]}
      />
      <ActiveSection
        rows={[
          activeCard("C149", "developing"),
          activeTask("T358", "doing", subagent),
          activeCard("C90", "exploring", { kind: "product" }),
          activeCard("C113", "exploring", { kind: "product" }),
        ]}
      />
    </>,
  ),
};

export const Tasks: StoryObj = {
  name: "需要留意：Task",
  ...pageStory(
    <AttentionSection
      rows={[
        waitingTask("T1", byHand),
        waitingTask("T2", failed),
        waitingTask("T3", passed),
        waitingTask("T4", "needsCheck"),
      ]}
    />,
  ),
};

export const Cards: StoryObj = {
  name: "需要留意：卡片",
  ...pageStory(
    <AttentionSection
      rows={[
        waitingCard("C1", byHand),
        waitingCard("C2", failed),
        waitingCard("C3", passed),
        waitingCard("C4", "needsCheck"),
        waitingCard("C5", "canValidate"),
      ]}
    />,
  ),
};

export const Versions: StoryObj = {
  name: "需要留意：版本",
  ...pageStory(
    <AttentionSection
      rows={[
        waitingVersion("V1", byHand),
        { kind: "version", id: "V2", goal: undefined, state: "open", label: failed },
        waitingVersion("V3", passed),
        waitingVersion("V4", "canRelease", 0),
        waitingVersion("V5", "canRelease", 1),
        waitingVersion("V6", "canRelease", 2),
      ]}
    />,
  ),
};

export const Inbox: StoryObj = {
  name: "需要留意：收件箱，有圆点和没有圆点",
  ...pageStory(
    <>
      <AttentionSection rows={[inbox(10, true)]} />
      <AttentionSection rows={[inbox(1, false)]} />
    </>,
  ),
};

export const Active: StoryObj = {
  name: "正在处理",
  ...pageStory(
    <ActiveSection
      rows={[
        { kind: "version", id: "V1", goal: "某个版本的目标", state: "open", assignment: agent },
        { kind: "version", id: "V2", goal: undefined, state: "verified", assignment: subagent },
        activeCard("C1", "validating", V2, subagent),
        activeCard("C2", "developing"),
        activeTask("T1", "doing", agent),
        activeTask("T2", "doing"),
        activeTask("T3", "verifying", subagent),
        activeCard("C3", "discussing"),
        activeCard("C4", "refining", null),
        activeCard("C5", "exploring"),
        activeCard("C6", "exploring", { kind: "product" }),
      ]}
    />,
  ),
};

export const LongTitle: StoryObj = {
  name: "标题放不下",
  ...pageStory(
    <>
      <AttentionSection
        rows={[
          waitingCard("C1", byHand, LONG.repeat(3)),
          {
            kind: "version",
            id: "V5",
            goal: LONG.repeat(3),
            state: "verified",
            label: "canRelease",
            uncheckedGates: 2,
          },
          waitingCard("C2", "needsCheck"),
        ]}
      />
      <ActiveSection
        rows={[activeCard("C2", "developing"), activeTask("T1", "doing", subagent, LONG.repeat(3))]}
      />
    </>,
  ),
};

export const Hover: StoryObj = {
  name: "鼠标停上去",
  render: () => (
    <Hovered>
      <StoryRouter>
        <Page>
          <AttentionSection rows={[waitingCard("C1", "needsCheck")]} />
        </Page>
      </StoryRouter>
    </Hovered>
  ),
};

export const Empty: StoryObj = {
  name: "没有内容",
  ...pageStory(
    <>
      <AttentionSection rows={[]} />
      <ActiveSection rows={[]} />
    </>,
  ),
};
