import type { Assignment } from "../../domain/assignee.ts";
import type { TaskAssignment, TaskState } from "../../domain/task.ts";
import type { TaskMove } from "../../services/tasks.ts";
import { t } from "../../utils/i18n.ts";
import { success } from "./shared/badge.ts";

// Task 的字符串画法

/** 复述 Task 的一次状态变化 */
export function taskMoved(m: TaskMove): string {
  return success(t("task.moved", { id: m.id, from: m.from, to: m.to }));
}

/** 说出 Task 标记成谁在做, 验证中是谁在核 */
function assignedText(id: string, state: TaskState, { assignee, result }: Assignment): string {
  switch (assignee) {
    case "agent":
      return state === "verifying"
        ? t("task.assigned.verifyingAgent", { id })
        : t("task.assigned.agent", { id });
    case "subagent":
      return state === "verifying"
        ? t("task.assigned.verifyingSubagent", { id })
        : t("task.assigned.subagent", { id });
    case "user":
      if (result === "passed") return t("task.assigned.passed", { id });
      if (result === "failed") return t("task.assigned.failed", { id });
      return state === "verifying"
        ? t("task.assigned.verifyingUser", { id })
        : t("task.assigned.user", { id });
  }
}

/** 复述 Task 上谁在做的标记, 带了 worktree 的接着写路径 */
export function taskAssigned(id: string, state: TaskState, assignment: TaskAssignment): string {
  const assigned = assignedText(id, state, assignment);
  const path = assignment.worktree;
  return success(path === null ? assigned : t("task.assigned.withWorktree", { assigned, path }));
}
