import { fixedT, type Language, t } from "../utils/i18n.ts";
import type { Assignment } from "./assignee.ts";
import type { BackOption } from "./card.ts";

// Task 的状态、标记、谁在做、退回规则、交接单模板和要卡片在开发中的操作

export const TASK_STATES = ["todo", "doing", "verifying", "done", "dropped"] as const;
export type TaskState = (typeof TASK_STATES)[number];

/** 返回 Task 状态的显示名 */
export function taskStateName(state: TaskState): string {
  switch (state) {
    case "todo":
      return t("task.state.todo");
    case "doing":
      return t("task.state.doing");
    case "verifying":
      return t("task.state.verifying");
    case "done":
      return t("task.state.done");
    case "dropped":
      return t("task.state.dropped");
  }
}

/** 列出 Task 的终态 */
export const TASK_TERMINAL_STATES: readonly TaskState[] = ["done", "dropped"];

/** 列出 Task 能带的标记 */
export const TASK_FLAGS = ["delayed", "review"] as const;

/** 描述 Task 的一个标记 */
export type TaskFlag = (typeof TASK_FLAGS)[number];

/** 返回标记的显示名 */
export function taskFlagName(flag: TaskFlag): string {
  switch (flag) {
    case "delayed":
      return t("task.flag.delayed");
    case "review":
      return t("task.flag.review");
  }
}

/** 描述 Task 上谁在做的标记 */
export type TaskAssignment = Assignment & {
  /** 在哪个 worktree 里做, 没给是 null */
  worktree: string | null;
};

/** 列出交接单模板的四段标题, 按写进项目的语言 */
export function handoffSections(language: Language): string[] {
  const text = fixedT(language);
  return [
    text("task.handoff.scope"),
    text("task.handoff.whatToDo"),
    text("task.handoff.verification"),
    text("task.handoff.constraints"),
  ];
}

/** 列出从 state 能退回到哪些状态 */
export function taskBackTargets(state: TaskState): TaskState[] {
  switch (state) {
    case "todo":
      return [];
    case "doing":
      return ["todo"];
    case "verifying":
      return ["doing", "todo"];
    case "done":
      return ["todo"];
    case "dropped":
      return [];
  }
}

/** 列出从 state 退回时的选项 */
export function taskBackOptions(state: TaskState): BackOption<TaskState>[] {
  return taskBackTargets(state).map((s): BackOption<TaskState> => ({ state: s, allowed: true }));
}

/** 列出要卡片在开发中才能做的 Task 操作 */
export type DevCardStep = "start" | "assign" | "verify" | "finish";

/** 返回拒绝句里 Task 这一步的说法 */
export function tasksCan(step: DevCardStep): string {
  switch (step) {
    case "start":
      return t("task.can.start");
    case "assign":
      return t("task.can.assign");
    case "verify":
      return t("task.can.verify");
    case "finish":
      return t("task.can.finish");
  }
}
