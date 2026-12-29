import { type TaskState, taskStateName } from "#core/domain/task.ts";
import type { ObjectBrief } from "#core/services/related.ts";
import type { TaskGaps } from "#core/services/tasks.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { type DialogControl, useStepDialog } from "../submit.ts";
import type { TaskRequest } from "../task-request.ts";
import { stateChangedText, type WorkStep } from "./action-dialog.tsx";
import { StartCheckDialog } from "./start-check-dialog.tsx";
import {
  BackDialog,
  DropTaskDialog,
  FinishDialog,
  RemoveTaskDialog,
  RevertDialog,
  skippedCheck,
} from "./state-dialogs.tsx";
import { type TaskStep, taskNotAllowed } from "./task-actions.tsx";

// 推进一个 Task 之前的弹框: 写结论和原因, 确认了就写进库

/** 描述弹框要用的一个 Task */
export type DialogTask = {
  id: string;
  state: TaskState;
  gaps: TaskGaps;
  /** 依赖它、还没结束的 */
  openDependents: ObjectBrief[];
  /** 依赖它、已经开工的 */
  startedDependents: ObjectBrief[];
  seen: Seen;
};

/** 描述一种弹框: task 是弹框里写的那个 Task 的样子 */
type TaskDialog = {
  task: DialogTask;
  control: DialogControl;
  open: () => void;
  submit: (request: TaskRequest) => void;
};

/** 管一种弹框的开关和提交, 已经不能做这一步时关掉 */
export function useTaskDialog<Value>(
  task: DialogTask,
  step: TaskStep,
  onDone?: (value: Value) => void,
): TaskDialog {
  const { shown, ...dialog } = useStepDialog<DialogTask, Value, Seen>(task, {
    notAllowed: (now) => taskNotAllowed(task, step, now),
    onDone,
  });
  return { task: shown, ...dialog };
}

/** 返回标着的人在做哪一步 */
export function workStepOf(state: TaskState): WorkStep {
  return state === "verifying" ? "verify" : "implement";
}

/** 画开始核对的弹框 */
export function StartTaskCheck({ dialog: { task, control, submit } }: { dialog: TaskDialog }) {
  const { id, seen } = task;
  return (
    <StartCheckDialog
      control={control}
      id={id}
      command={`/cairn-verify ${id}`}
      warning={stateChangedText(control)}
      onStart={() => submit({ what: "check", seen, result: null })}
    />
  );
}

/** 画完成的弹框 */
export function FinishTask({ dialog: { task, control, submit } }: { dialog: TaskDialog }) {
  const { id, state, gaps, seen } = task;
  return (
    <FinishDialog
      control={control}
      id={id}
      kind="task"
      assignment={seen.assignment}
      step={workStepOf(state)}
      skipped={skippedCheck(seen.assignment)}
      noImplementation={gaps.noImplementation}
      onConfirm={(conclusion) => submit({ what: "finish", seen, conclusion })}
    />
  );
}

/** 画直接完成的弹框 */
export function FinishTaskDirectly({ dialog: { task, control, submit } }: { dialog: TaskDialog }) {
  const { id, state, gaps, seen } = task;
  return (
    <FinishDialog
      control={control}
      id={id}
      kind="task"
      assignment={seen.assignment}
      step={workStepOf(state)}
      skipped="validation"
      noImplementation={gaps.noImplementation}
      onConfirm={(conclusion) => submit({ what: "finishDirectly", seen, conclusion })}
    />
  );
}

/** 画退回实现中的弹框 */
export function BackTask({ dialog: { task, control, submit } }: { dialog: TaskDialog }) {
  const { id, state, seen } = task;
  return (
    <BackDialog
      control={control}
      id={id}
      kind="task"
      assignment={seen.assignment}
      step={workStepOf(state)}
      targets={[{ state: "doing", name: taskStateName("doing") }]}
      onConfirm={({ reason }) => submit({ what: "back", seen, reason })}
    />
  );
}

/** 画撤销实现的弹框 */
export function RevertTask({ dialog: { task, control, submit } }: { dialog: TaskDialog }) {
  const { id, state, startedDependents, seen } = task;
  return (
    <RevertDialog
      control={control}
      id={id}
      assignment={seen.assignment}
      step={workStepOf(state)}
      dependents={startedDependents}
      onConfirm={(reason) => submit({ what: "revert", seen, reason })}
    />
  );
}

/** 画废弃的弹框 */
export function DropTask({ dialog: { task, control, submit } }: { dialog: TaskDialog }) {
  const { id, state, openDependents, seen } = task;
  return (
    <DropTaskDialog
      control={control}
      id={id}
      assignment={seen.assignment}
      step={workStepOf(state)}
      dependents={openDependents}
      onConfirm={(reason) => submit({ what: "drop", seen, reason })}
    />
  );
}

/** 画删除的弹框 */
export function RemoveTask({ dialog: { task, control, submit } }: { dialog: TaskDialog }) {
  const { id, openDependents, seen } = task;
  return (
    <RemoveTaskDialog
      control={control}
      id={id}
      dependents={openDependents}
      onConfirm={() => submit({ what: "remove", seen })}
    />
  );
}
