import type { ReactNode } from "react";
import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState } from "#core/domain/card.ts";
import type { TaskFlag, TaskState } from "#core/domain/task.ts";
import { ListItem, ListItemEnd, ListItemId, ListItemLink } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";
import { AssignmentBadge, CardStateBadge, TaskFlagBadge, TaskStateBadge } from "./state-badge.tsx";

// 列表里的一张卡片、一个 Task

type WorkItemProps = {
  to: string;
  id: string;
  title: string;
  /** 它属于哪个版本或哪张卡片 */
  parent?: string;
  assignment?: Assignment;
  /** 归在分组行下面, 往里缩 */
  indented?: boolean;
};

function WorkItem({
  to,
  id,
  title,
  parent,
  assignment,
  indented,
  state,
}: WorkItemProps & { state: ReactNode }) {
  return (
    <ListItem interactive indented={indented} wrap>
      <ListItemLink to={to}>
        <ListItemId>{id}</ListItemId>
        <Body as="span">{title}</Body>
      </ListItemLink>
      <ListItemEnd>
        {parent && (
          <Body as="span" tone="muted">
            {parent}
          </Body>
        )}
        {assignment && <AssignmentBadge assignment={assignment} />}
        {state}
      </ListItemEnd>
    </ListItem>
  );
}

/** 画一张卡片, 整行能点 */
export function CardItem({ state, ...props }: WorkItemProps & { state: CardState }) {
  return <WorkItem {...props} state={<CardStateBadge state={state} />} />;
}

/** 画一个 Task, 整行能点 */
export function TaskItem({
  state,
  flag,
  ...props
}: WorkItemProps & { state: TaskState; flag?: TaskFlag }) {
  return (
    <WorkItem
      {...props}
      state={
        <>
          {flag && <TaskFlagBadge flag={flag} to={props.to} />}
          <TaskStateBadge state={state} />
        </>
      }
    />
  );
}
