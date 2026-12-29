import { useNavigate } from "react-router";
import { taskStateName } from "#core/domain/task.ts";
import type { FinishTaskResult, TaskMove } from "#core/services/tasks.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import { useOwnerUrl } from "../edit.ts";
import { useStepSubmit } from "../submit.ts";
import type { TaskRequest } from "../task-request.ts";
import { workingText } from "./action-dialog.tsx";
import {
  BackTask,
  type DialogTask,
  DropTask,
  FinishTask,
  FinishTaskDirectly,
  RemoveTask,
  RevertTask,
  StartTaskCheck,
  useTaskDialog,
} from "./saved-task-dialogs.tsx";
import { VerifyDialog } from "./state-dialogs.tsx";
import { TaskActions, type TaskStep, taskNotAllowed } from "./task-actions.tsx";
import { showDone, useMoveBanner } from "./toasts.tsx";

// 推进 Task 的状态、标核对的结果, 点了就写进库

/** 画 Task 页头上的按钮; 没有按钮时也要留在页面上, 不然提示出不来 */
export function SavedTaskActions(task: DialogTask) {
  const { id, state, gaps, seen } = task;
  const navigate = useNavigate();
  const cardUrl = useOwnerUrl({ kind: "card", id: gaps.card.id });
  const showMoved = useMoveBanner(id, state);
  const banner = ({ from, to }: TaskMove, skill: string) =>
    showMoved({ from: taskStateName(from), to: taskStateName(to), skill });
  const start = useStepSubmit<TaskMove, Seen>({
    notAllowed: (now) => taskNotAllowed(task, "start", now),
    onDone: (move) => banner(move, "cairn-implement"),
  });
  const verify = useStepSubmit<TaskMove, Seen>({
    notAllowed: (now) => taskNotAllowed(task, "verify", now),
  });
  const verifyAnyway = useTaskDialog(task, "verify");
  const startCheck = useTaskDialog(task, "check");
  const submitCheck = useStepSubmit<unknown, Seen>({
    notAllowed: (now) => taskNotAllowed(task, "check", now),
  });
  const showFinished = ({ cardId, cardFinished }: FinishTaskResult) =>
    cardFinished
      ? showDone(t("web.toast.lastTaskFinished", { id, card: cardId }), () => navigate(cardUrl))
      : showDone(t("web.toast.finished", { id }));
  const finish = useTaskDialog(task, "finish", showFinished);
  const finishDirectly = useTaskDialog(task, "finishDirectly", showFinished);
  const back = useTaskDialog<TaskMove>(task, "back", (move) => banner(move, "cairn-implement"));
  const revert = useTaskDialog(task, "revert", () => showDone(t("web.toast.reverted", { id })));
  const drop = useTaskDialog(task, "drop", () => showDone(t("web.toast.dropped", { id })));
  const remove = useTaskDialog(task, "remove", () => {
    // 马上去卡片页, 中间不等别的, 不然自动更新会先把这一页换成错误页
    navigate(cardUrl);
    showDone(t("web.toast.removed", { id }));
  });
  const onStep = (step: TaskStep) => {
    switch (step) {
      case "start":
        return start({ what: "start", seen } satisfies TaskRequest);
      case "verify":
        // 标着 agent、子 agent 的先提醒
        return workingText(seen.assignment, "implement")
          ? verifyAnyway.open()
          : verify({ what: "verify", seen } satisfies TaskRequest);
      case "check":
        return startCheck.open();
      case "finish":
        return finish.open();
      case "finishDirectly":
        return finishDirectly.open();
      case "back":
        return back.open();
      case "revert":
        return revert.open();
      case "drop":
        return drop.open();
      case "remove":
        return remove.open();
    }
  };
  return (
    <>
      <TaskActions
        state={state}
        assignment={seen.assignment}
        gaps={gaps}
        onStep={onStep}
        onCheck={(result) => submitCheck({ what: "check", seen, result } satisfies TaskRequest)}
      />
      <VerifyDialog
        control={verifyAnyway.control}
        id={verifyAnyway.task.id}
        assignment={verifyAnyway.task.seen.assignment}
        onConfirm={() => verifyAnyway.submit({ what: "verify", seen: verifyAnyway.task.seen })}
      />
      <StartTaskCheck dialog={startCheck} />
      <FinishTask dialog={finish} />
      <FinishTaskDirectly dialog={finishDirectly} />
      <BackTask dialog={back} />
      <RevertTask dialog={revert} />
      <DropTask dialog={drop} />
      <RemoveTask dialog={remove} />
    </>
  );
}
