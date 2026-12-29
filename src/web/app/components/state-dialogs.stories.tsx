import type { Meta, StoryObj } from "@storybook/react-vite";
import { type ReactNode, useState } from "react";
import { action } from "storybook/actions";
import type { Assignment } from "#core/domain/assignee.ts";
import { cardStateName } from "#core/domain/card.ts";
import { taskStateName } from "#core/domain/task.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import type { ListedObject } from "./object-list.tsx";
import type { PickableObject } from "./object-picker.tsx";
import {
  BackDialog,
  type BackTarget,
  DelayDialog,
  DropCardDialog,
  DropTaskDialog,
  FinishDialog,
  RemoveCardDialog,
  RemoveTaskDialog,
  RevertDialog,
  VerifyDialog,
} from "./state-dialogs.tsx";

export default { title: "弹框/推进之前" } satisfies Meta;

const subagent: Assignment = { assignee: "subagent", result: null };
const user: Assignment = { assignee: "user", result: null };

const cards: PickableObject[] = [
  { kind: "card", id: "C90", title: "文件监控：怎么感知、处理外部改动", state: "exploring" },
  { kind: "card", id: "C117", title: "edit 看板按 C115 的结构重写", state: "done" },
];

const workingTasks: ListedObject[] = [
  {
    kind: "task",
    id: "T358",
    title: "手测清单改成版本编号",
    state: "doing",
    assignment: subagent,
  },
  {
    kind: "task",
    id: "T359",
    title: "核对记录一轮写一个文件，旧的一份拆开以后按日期和轮次重新命名",
    state: "verifying",
    assignment: { assignee: "agent", result: null },
  },
];

const todoTask: ListedObject = {
  kind: "task",
  id: "T359",
  title: "三个网页对不上的几处",
  state: "todo",
};

const startedTask: ListedObject = {
  kind: "task",
  id: "T358",
  title: "手测清单改成版本编号",
  state: "doing",
};

const back = (): [BackTarget, BackTarget] => [
  {
    state: "developing",
    name: cardStateName("developing"),
    hint: t("web.dialog.back.fixProblems"),
  },
  {
    state: "discussing",
    name: cardStateName("discussing"),
    hint: t("web.dialog.back.changeApproach"),
  },
];

/** 摆一个开着的弹框和再打开它的按钮 */
function Opened({
  result = {},
  children,
}: {
  result?: Partial<DialogControl>;
  children: (control: DialogControl) => ReactNode;
}) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Button variant="outline" onClick={() => setOpen(true)}>
        open
      </Button>
      {children({
        open,
        onOpenChange: setOpen,
        changed: false,
        refused: undefined,
        done: false,
        ...result,
      })}
    </>
  );
}

const confirmed = action("onConfirm");

export const VerifyAnyway: StoryObj = {
  name: "弹框/仍要提交验证",
  render: () => (
    <Opened>
      {(control) => (
        <VerifyDialog control={control} id="T358" assignment={subagent} onConfirm={confirmed} />
      )}
    </Opened>
  ),
};

export const VerifyChanged: StoryObj = {
  name: "弹框/提交验证，标记没了要再确认",
  render: () => (
    <Opened result={{ changed: true }}>
      {(control) => (
        <VerifyDialog control={control} id="T358" assignment={null} onConfirm={confirmed} />
      )}
    </Opened>
  ),
};

export const Finish: StoryObj = {
  name: "弹框/完成",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="C118"
          kind="card"
          assignment={null}
          step="check"
          skipped="check"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishCheckFailed: StoryObj = {
  name: "弹框/完成，核对没通过",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="C118"
          kind="card"
          assignment={{ assignee: "user", result: "failed" }}
          step="check"
          skipped="failedCheck"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishChecked: StoryObj = {
  name: "弹框/完成，标着人",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="C118"
          kind="card"
          assignment={user}
          step="check"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishAnyway: StoryObj = {
  name: "弹框/仍要完成",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="C118"
          kind="card"
          assignment={subagent}
          step="check"
          skipped="check"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishDirectly: StoryObj = {
  name: "弹框/直接完成",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="C118"
          kind="card"
          assignment={null}
          step="check"
          skipped="validation"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishTask: StoryObj = {
  name: "弹框/完成 Task，没核对",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="T358"
          kind="task"
          assignment={null}
          step="verify"
          skipped="check"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishTaskCheckFailed: StoryObj = {
  name: "弹框/完成 Task，核对没通过",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="T358"
          kind="task"
          assignment={{ assignee: "user", result: "failed" }}
          step="verify"
          skipped="failedCheck"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishTaskDirectly: StoryObj = {
  name: "弹框/直接完成，子 agent 正在做",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="T358"
          kind="task"
          assignment={subagent}
          step="implement"
          skipped="validation"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishTaskNoImplementation: StoryObj = {
  name: "弹框/完成 Task，没核对，缺少实施文档",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="T358"
          kind="task"
          assignment={null}
          step="verify"
          skipped="check"
          noImplementation
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const FinishTaskNoImplementationAnyway: StoryObj = {
  name: "弹框/仍要完成 Task，缺少实施文档",
  render: () => (
    <Opened>
      {(control) => (
        <FinishDialog
          control={control}
          id="T358"
          kind="task"
          assignment={{ assignee: "agent", result: null }}
          step="verify"
          skipped="check"
          noImplementation
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const Back: StoryObj = {
  name: "弹框/退回，两个去处",
  render: () => (
    <Opened>
      {(control) => (
        <BackDialog
          control={control}
          id="C118"
          kind="card"
          assignment={null}
          step="check"
          targets={back()}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const BackAnyway: StoryObj = {
  name: "弹框/退回，只有一个去处",
  render: () => (
    <Opened>
      {(control) => (
        <BackDialog
          control={control}
          id="T358"
          kind="task"
          assignment={subagent}
          step="verify"
          targets={[{ state: "doing", name: taskStateName("doing") }]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const BackWithWorkingTasks: StoryObj = {
  name: "弹框/退回，Task 正在做",
  render: () => (
    <Opened>
      {(control) => (
        <BackDialog
          control={control}
          id="C149"
          kind="card"
          assignment={null}
          step="check"
          targets={[{ state: "discussing", name: cardStateName("discussing") }]}
          workingTasks={workingTasks.slice(0, 1)}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const Delay: StoryObj = {
  name: "弹框/推迟",
  render: () => (
    <Opened>
      {(control) => (
        <DelayDialog
          control={control}
          id="C118"
          assignment={null}
          step="check"
          version="V2"
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const DelayWithWorkingTasks: StoryObj = {
  name: "弹框/推迟，Task 正在做",
  render: () => (
    <Opened result={{ changed: true }}>
      {(control) => (
        <DelayDialog
          control={control}
          id="C149"
          assignment={null}
          step="check"
          version="V2"
          workingTasks={workingTasks}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const DelayFromProductLayer: StoryObj = {
  name: "弹框/推迟，绑定产品层",
  render: () => (
    <Opened>
      {(control) => (
        <DelayDialog
          control={control}
          id="C143"
          assignment={null}
          step="check"
          version={null}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const DropCard: StoryObj = {
  name: "弹框/废弃",
  render: () => (
    <Opened>
      {(control) => (
        <DropCardDialog
          control={control}
          id="C001"
          assignment={null}
          step="check"
          cards={cards}
          impact={{
            tasks: [
              { kind: "task", id: "T001", title: "某个 Task 的标题", state: "todo" },
              { kind: "task", id: "T002", title: "某个 Task 的标题", state: "todo" },
            ],
            dependents: [{ kind: "card", id: "C002", title: "某张卡的标题", state: "refining" }],
          }}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const DropCardAlone: StoryObj = {
  name: "弹框/废弃，没有牵连的",
  render: () => (
    <Opened>
      {(control) => (
        <DropCardDialog
          control={control}
          id="C001"
          assignment={null}
          step="check"
          cards={cards}
          impact={{ tasks: [], dependents: [] }}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const DropTask: StoryObj = {
  name: "弹框/废弃 Task",
  render: () => (
    <Opened>
      {(control) => (
        <DropTaskDialog
          control={control}
          id="T358"
          assignment={null}
          step="implement"
          dependents={[]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const DropTaskWithDependents: StoryObj = {
  name: "弹框/废弃 Task，有依赖它的",
  render: () => (
    <Opened>
      {(control) => (
        <DropTaskDialog
          control={control}
          id="T358"
          assignment={null}
          step="implement"
          dependents={[todoTask]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const DropTaskAnyway: StoryObj = {
  name: "弹框/仍要废弃 Task",
  render: () => (
    <Opened>
      {(control) => (
        <DropTaskDialog
          control={control}
          id="T358"
          assignment={subagent}
          step="implement"
          dependents={[]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const Revert: StoryObj = {
  name: "弹框/撤销实现",
  render: () => (
    <Opened>
      {(control) => (
        <RevertDialog
          control={control}
          id="T358"
          assignment={null}
          step="implement"
          dependents={[]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const RevertWithDependents: StoryObj = {
  name: "弹框/撤销实现，有依赖它的开工了",
  render: () => (
    <Opened>
      {(control) => (
        <RevertDialog
          control={control}
          id="T357"
          assignment={null}
          step="implement"
          dependents={[startedTask]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const RevertAnyway: StoryObj = {
  name: "弹框/仍要撤销，子 agent 在实现",
  render: () => (
    <Opened>
      {(control) => (
        <RevertDialog
          control={control}
          id="T358"
          assignment={subagent}
          step="implement"
          dependents={[]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const RevertAnywayVerifying: StoryObj = {
  name: "弹框/仍要撤销，子 agent 在验证",
  render: () => (
    <Opened>
      {(control) => (
        <RevertDialog
          control={control}
          id="T358"
          assignment={subagent}
          step="verify"
          dependents={[]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const RemoveCard: StoryObj = {
  name: "弹框/删除卡片",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveCardDialog control={control} id="C15" dependents={[]} onConfirm={confirmed} />
      )}
    </Opened>
  ),
};

export const RemoveCardWithDependents: StoryObj = {
  name: "弹框/删除卡片，有依赖它的",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveCardDialog
          control={control}
          id="C001"
          dependents={[{ kind: "card", id: "C002", title: "某张卡的标题", state: "refining" }]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const RemoveTask: StoryObj = {
  name: "弹框/删除 Task",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveTaskDialog control={control} id="T358" dependents={[]} onConfirm={confirmed} />
      )}
    </Opened>
  ),
};

export const RemoveTaskWithDependents: StoryObj = {
  name: "弹框/删除 Task，有依赖它的",
  render: () => (
    <Opened>
      {(control) => (
        <RemoveTaskDialog
          control={control}
          id="T358"
          dependents={[todoTask]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};

export const Refused: StoryObj = {
  name: "规则不让做",
  render: () => (
    <Opened
      result={{
        refused: t("common.refusalFact.useTaskRm", {
          task: "T358",
          state: "todo",
          allowed: "doing | verifying",
        }),
      }}
    >
      {(control) => (
        <DropTaskDialog
          control={control}
          id="T358"
          assignment={null}
          step="implement"
          dependents={[]}
          onConfirm={confirmed}
        />
      )}
    </Opened>
  ),
};
