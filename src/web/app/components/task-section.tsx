import { PlusIcon } from "lucide-react";
import type { Assignment } from "#core/domain/assignee.ts";
import type { TaskFlag, TaskState } from "#core/domain/task.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledTask } from "../card-request.ts";
import { useOwnerUrl } from "../edit.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import { List, ListEmpty } from "../ui/list.tsx";
import { LockHint } from "../ui/lock-hint.tsx";
import {
  Section,
  SectionActions,
  SectionCount,
  SectionHeader,
  SectionTitle,
} from "../ui/section.tsx";
import { AddTaskDialog } from "./task-dialogs.tsx";
import { TaskItem } from "./work-item.tsx";

// 卡片下面的 Task 一整节

/** 描述列出来的一个 Task */
export type ListedTask = {
  id: string;
  title: string;
  state: TaskState;
  flag?: TaskFlag;
  assignment?: Assignment;
};

function TaskLinkItem(task: ListedTask) {
  return <TaskItem to={useOwnerUrl({ kind: "task", id: task.id })} {...task} />;
}

/** 画卡片下面的 Task, 不给 add 时不能添加 */
export function TaskSection({
  tasks,
  add,
  lock,
}: {
  tasks: ListedTask[];
  add?: { control: DialogControl; onSubmit: (task: FilledTask) => void };
  /** 锁上的原因 */
  lock?: string;
}) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.tree.tasks")}</SectionTitle>
        {tasks.length > 0 && <SectionCount>{tasks.length}</SectionCount>}
        {lock && <LockHint reason={lock} />}
        {add && (
          <SectionActions>
            <Button variant="outline" size="sm" onClick={() => add.control.onOpenChange(true)}>
              <PlusIcon />
              {t("web.dialog.add")}
            </Button>
          </SectionActions>
        )}
      </SectionHeader>
      <List>
        {tasks.map((task) => (
          <TaskLinkItem key={task.id} {...task} />
        ))}
        {tasks.length === 0 && <ListEmpty>{t("web.list.none")}</ListEmpty>}
      </List>
      {add && <AddTaskDialog control={add.control} onConfirm={add.onSubmit} />}
    </Section>
  );
}
