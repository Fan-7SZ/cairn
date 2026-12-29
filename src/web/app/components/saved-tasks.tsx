import type { CardRequest } from "../card-request.ts";
import { useDialogSubmit } from "../submit.ts";
import { type ListedTask, TaskSection } from "./task-section.tsx";

// 卡片下面的 Task, 加了就写进卡片

/** 画卡片下面的 Task, 提交到这一页 */
export function SavedTasks({
  tasks,
  canAdd,
  lock,
}: {
  tasks: ListedTask[];
  canAdd: boolean;
  lock?: string;
}) {
  const { dialog, submit } = useDialogSubmit({});
  // 弹框开着时变成不能加, 弹框留着, 不然填的和原因都看不到
  const shown = canAdd || dialog.open;
  return (
    <TaskSection
      tasks={tasks}
      add={
        shown
          ? {
              control: dialog,
              onSubmit: (task) => submit({ what: "addTask", task } satisfies CardRequest),
            }
          : undefined
      }
      lock={lock}
    />
  );
}
