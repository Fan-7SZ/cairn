import { LockIcon } from "lucide-react";
import { type Assignment, assigneeName } from "#core/domain/assignee.ts";
import { type CardState, cardStateName } from "#core/domain/card.ts";
import { type TaskFlag, type TaskState, taskFlagName, taskStateName } from "#core/domain/task.ts";
import type { VersionState } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import { Badge, type BadgeVariant } from "../ui/badge.tsx";
import { BadgeHint } from "../ui/badge-hint.tsx";

// 卡片、Task、版本的状态和标记画成哪种徽章

function cardStateVariant(state: CardState): BadgeVariant {
  switch (state) {
    case "inbox":
    case "pool":
    case "ready":
      return "secondary";
    case "refining":
    case "exploring":
    case "discussing":
      return "primary-soft";
    case "developing":
      return "default";
    case "validating":
      return "warning";
    case "done":
      return "success-soft";
    case "dropped":
      return "dropped";
  }
}

/** 画卡片的状态 */
export function CardStateBadge({ state }: { state: CardState }) {
  return <Badge variant={cardStateVariant(state)}>{cardStateName(state)}</Badge>;
}

/** 画卡片的状态, 在 agent 里做的几个带提示; to 是整行能点时那一行的地址 */
export function HintedCardStateBadge({ state, to }: { state: CardState; to?: string }) {
  const badge = <CardStateBadge state={state} />;
  switch (state) {
    case "refining":
    case "exploring":
    case "discussing":
      return (
        <BadgeHint hint={t("web.badge.inAgentHint")} to={to}>
          {badge}
        </BadgeHint>
      );
    default:
      return badge;
  }
}

function taskStateVariant(state: TaskState): BadgeVariant {
  switch (state) {
    case "todo":
      return "secondary";
    case "doing":
    case "verifying":
      return "default";
    case "done":
      return "success-soft";
    case "dropped":
      return "dropped";
  }
}

/** 画 Task 的状态 */
export function TaskStateBadge({ state }: { state: TaskState }) {
  return <Badge variant={taskStateVariant(state)}>{taskStateName(state)}</Badge>;
}

/** 返回版本状态的显示名 */
export function versionStateName(state: VersionState): string {
  switch (state) {
    case "open":
      return t("web.badge.inProgress");
    case "verified":
      return t("web.badge.verified");
    case "released":
      return t("web.badge.released");
  }
}

/** 画版本的状态 */
export function VersionStateBadge({ state }: { state: VersionState }) {
  switch (state) {
    case "open":
      return <Badge variant="default">{versionStateName(state)}</Badge>;
    case "verified":
      return <Badge variant="success-soft">{versionStateName(state)}</Badge>;
    case "released":
      return (
        <Badge variant="outline-muted">
          <LockIcon />
          {versionStateName(state)}
        </Badge>
      );
  }
}

/** 画卡片推迟、退回以后留在 Task 上的标记, 待审查的带提示; to 是整行能点时那一行的地址 */
export function TaskFlagBadge({ flag, to }: { flag: TaskFlag; to?: string }) {
  switch (flag) {
    case "delayed":
      return <Badge variant="outline-muted">{taskFlagName(flag)}</Badge>;
    case "review":
      return (
        <BadgeHint hint={t("web.badge.reviewHint")} to={to}>
          <Badge variant="warning-soft">{taskFlagName(flag)}</Badge>
        </BadgeHint>
      );
  }
}

function assignmentVariant({ assignee, result }: Assignment): BadgeVariant {
  switch (assignee) {
    case "agent":
    case "subagent":
      return "outline";
    case "user":
      switch (result) {
        case "passed":
          return "success-soft";
        case "failed":
          return "destructive-soft";
        case null:
          return "warning-soft";
      }
  }
}

/** 画谁在做和核对的结果 */
export function AssignmentBadge({ assignment }: { assignment: Assignment }) {
  return <Badge variant={assignmentVariant(assignment)}>{assigneeName(assignment)}</Badge>;
}

/** 画谁在核和核对的结果, 需要人工操作的带提示; verified 是版本已经确认, to 是整行能点时那一行的地址 */
export function HintedAssignmentBadge({
  assignment,
  verified = false,
  to,
}: {
  assignment: Assignment;
  verified?: boolean;
  to?: string;
}) {
  const badge = <AssignmentBadge assignment={assignment} />;
  if (assignment.assignee !== "user" || assignment.result !== null) return badge;
  return (
    <BadgeHint
      hint={verified ? t("web.badge.manualVerifiedHint") : t("web.badge.manualHint")}
      to={to}
    >
      {badge}
    </BadgeHint>
  );
}

/** 描述状态和处理者以外的标记 */
export type Mark = "unchecked" | "delayed" | "needsCheck" | "canValidate" | "canRelease";

/** 画状态和处理者以外的标记 */
export function MarkBadge({ mark }: { mark: Mark }) {
  switch (mark) {
    case "unchecked":
      return <Badge variant="outline-muted">{t("web.badge.unchecked")}</Badge>;
    case "delayed":
      return <Badge variant="outline-muted">{t("web.badge.delayed")}</Badge>;
    case "needsCheck":
      return <Badge variant="warning-soft">{t("web.badge.needsCheck")}</Badge>;
    case "canValidate":
      return <Badge variant="primary-soft">{t("web.badge.canValidate")}</Badge>;
    case "canRelease":
      return <Badge variant="primary-soft">{t("web.badge.canRelease")}</Badge>;
  }
}
