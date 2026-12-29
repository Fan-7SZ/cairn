import type { Assignment } from "#core/domain/assignee.ts";
import { shortPath } from "#core/domain/links.ts";
import type { TaskFlag, TaskState } from "#core/domain/task.ts";
import type { ObjectBrief } from "#core/services/related.ts";
import { t } from "#core/utils/i18n.ts";
import { useOwnerUrl } from "../edit.ts";
import { TextLink } from "../ui/link.tsx";
import { PropertyEmpty, PropertyItem, PropertyPath } from "../ui/property-list.tsx";
import { DependentsProperty } from "./relation-properties.tsx";
import { SavedRelation } from "./saved-properties.tsx";
import { AssignmentBadge, TaskFlagBadge, TaskStateBadge } from "./state-badge.tsx";
import {
  type CardVersion,
  CheckProperty,
  StateProperty,
  VersionProperty,
} from "./state-properties.tsx";

// Task 的属性, 和只有 Task 有的几行: 处理者、工作区、卡片

/** 画谁在做, 没标过写暂无 */
function AssigneeProperty({ assignment }: { assignment?: Assignment }) {
  return (
    <PropertyItem name={t("web.property.assignee")}>
      {assignment ? (
        <AssignmentBadge assignment={assignment} />
      ) : (
        <PropertyEmpty>{t("web.list.none")}</PropertyEmpty>
      )}
    </PropertyItem>
  );
}

/** 画在哪个 worktree 里做 */
function WorktreeProperty({ path }: { path: string }) {
  return (
    <PropertyItem name={t("web.property.worktree")}>
      <PropertyPath path={path}>{shortPath(path)}</PropertyPath>
    </PropertyItem>
  );
}

/** 画所属的卡片, 点了打开它 */
function CardProperty({ card }: { card: string }) {
  return (
    <PropertyItem name={t("web.property.card")}>
      <TextLink to={useOwnerUrl({ kind: "card", id: card })}>{card}</TextLink>
    </PropertyItem>
  );
}

/** 描述 Task 的属性要的内容 */
export type TaskPropertiesData = {
  id: string;
  state: TaskState;
  flag?: TaskFlag;
  assignment?: Assignment;
  worktree: string | null;
  card: string;
  version: CardVersion;
  blockedBy: ObjectBrief[];
  dependents: ObjectBrief[];
  links: ObjectBrief[];
};

/** 画 Task 的属性, 放进 PropertyList */
export function TaskProperties({ task }: { task: TaskPropertiesData }) {
  const { id, state, flag, assignment, worktree } = task;
  const owner = { kind: "task", id } as const;
  return (
    <>
      <StateProperty>
        <TaskStateBadge state={state} />
        {flag && <TaskFlagBadge flag={flag} />}
      </StateProperty>
      {state === "verifying" && <CheckProperty assignment={assignment ?? null} />}
      {state === "doing" && <AssigneeProperty assignment={assignment} />}
      {worktree && <WorktreeProperty path={worktree} />}
      <CardProperty card={task.card} />
      <VersionProperty version={task.version} />
      <SavedRelation owner={owner} kind="blockedBy" related={task.blockedBy} />
      <DependentsProperty dependents={task.dependents} />
      <SavedRelation owner={owner} kind="links" related={task.links} />
    </>
  );
}
