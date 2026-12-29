import type { Assignment, CheckResult } from "#core/domain/assignee.ts";
import { type CardState, cardStateName, TERMINAL_STATES } from "#core/domain/card.ts";
import { type TaskState, taskStateName } from "#core/domain/task.ts";
import type { TaskGaps } from "#core/services/tasks.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import { DropdownMenuGroup, DropdownMenuItem } from "../ui/dropdown-menu.tsx";
import { PageHeaderActions, PageHeaderReason } from "../ui/page-header.tsx";
import { CheckButton, checkStage } from "./check-button.tsx";
import { MoreMenu } from "./more-menu.tsx";
import { blockedReason, joinReasons } from "./step-reasons.ts";

// Task 每个状态能做哪几步, 和页头上的按钮

/** 描述页头上能做的一步 */
export type TaskStep =
  | "start"
  | "verify"
  | "check"
  | "finish"
  | "finishDirectly"
  | "back"
  | "revert"
  | "drop"
  | "remove";

/** 描述一个状态下的几步: buttons 从左到右; menu 是 ⋯ 里的 */
type TaskSteps = { buttons: TaskStep[]; menu: Exclude<TaskStep, "check">[] };

/** 列出一个状态下能做的几步, cardState 是所属卡片的状态 */
export function taskSteps(state: TaskState, cardState: CardState): TaskSteps {
  switch (state) {
    case "todo":
      return { buttons: ["remove", "start"], menu: [] };
    case "doing":
      return { buttons: ["verify"], menu: ["finishDirectly", "revert", "drop"] };
    case "verifying":
      return { buttons: ["back", "check", "finish"], menu: ["revert", "drop"] };
    case "done":
      return { buttons: TERMINAL_STATES.includes(cardState) ? [] : ["revert"], menu: [] };
    case "dropped":
      return { buttons: [], menu: [] };
  }
}

/** 判断一个状态下还有没有这一步 */
export function canDoTaskStep(step: TaskStep, state: TaskState, cardState: CardState): boolean {
  const { buttons, menu } = taskSteps(state, cardState);
  return [...buttons, ...menu].includes(step);
}

/** 返回一步显示成什么, 核对的按钮自己写 */
function stepName(step: Exclude<TaskStep, "check">): string {
  switch (step) {
    case "start":
      return t("web.step.start");
    case "verify":
      return t("web.step.verify");
    case "finish":
      return t("web.step.finish");
    case "finishDirectly":
      return t("web.step.finishDirectly");
    case "back":
      return t("web.step.back");
    case "revert":
      return t("web.step.revert");
    case "drop":
      return t("web.step.drop");
    case "remove":
      return t("web.step.remove");
  }
}

function notDevelopingReason(card: TaskGaps["card"]): string | undefined {
  return card.state === "developing" ? undefined : t("web.gap.cardNotDeveloping", { id: card.id });
}

/** 列出一步现在点不了的几种原因, 没有的是 undefined */
function reasonsOf(step: TaskStep, { card, blockedBy }: TaskGaps): (string | undefined)[] {
  switch (step) {
    case "start":
      return [blockedReason(blockedBy), notDevelopingReason(card)];
    case "verify":
    case "check":
    case "finish":
    case "finishDirectly":
      return [notDevelopingReason(card)];
    case "revert":
      return [
        card.state === "validating" ? t("web.gap.cardValidating", { id: card.id }) : undefined,
      ];
    case "back":
    case "drop":
    case "remove":
      return [];
  }
}

/** 返回一步现在点不了的原因, 能点时返回 undefined */
function stepReason(step: TaskStep, gaps: TaskGaps): string | undefined {
  return joinReasons(reasonsOf(step, gaps));
}

/** 现在已经不能做这一步时, 返回写给人看的现状: 按钮没了的写状态, 点不了的写原因 */
export function taskNotAllowed(
  { id, gaps }: { id: string; gaps: TaskGaps },
  step: TaskStep,
  now: Seen,
): string | undefined {
  // 三种对象共用 Seen, Task 的一定带着这几样
  const { state, cardState, blockedBy } = now as {
    state: TaskState;
    cardState: CardState;
    blockedBy: string[];
  };
  const card = { id: gaps.card.id, state: cardState };
  if (canDoTaskStep(step, state, cardState)) {
    return stepReason(step, { ...gaps, card, blockedBy });
  }
  // 还是完成, 撤销实现却没了, 是因为卡片结束了
  if (step === "revert" && state === "done") {
    return t("web.toast.now", { id: card.id, state: cardStateName(cardState) });
  }
  return t("web.toast.now", { id, state: taskStateName(state) });
}

type StepProps = { gaps: TaskGaps; onStep: (step: TaskStep) => void };

/** 画菜单里的一项, 点不了的下面写原因 */
function StepItem({ step, gaps, onStep }: StepProps & { step: Exclude<TaskStep, "check"> }) {
  return (
    <DropdownMenuItem
      variant={step === "drop" ? "destructive" : "default"}
      reason={stepReason(step, gaps)}
      onClick={() => onStep(step)}
    >
      {stepName(step)}
    </DropdownMenuItem>
  );
}

/** 判断是不是主按钮: 往前推进的一步, 能核对时跟着核对走 */
function isPrimary(step: TaskStep, assignment: Assignment | null): boolean {
  switch (step) {
    case "start":
    case "verify":
      return true;
    case "check":
    case "finish":
      return step === checkStage(assignment).primary;
    case "finishDirectly":
    case "back":
    case "revert":
    case "drop":
    case "remove":
      return false;
  }
}

/** 画 Task 页头右边: 点不了的原因、按钮和 ⋯ 菜单, 没有能做的就什么都没有 */
export function TaskActions({
  state,
  assignment,
  onCheck,
  ...props
}: StepProps & {
  state: TaskState;
  /** 谁在核的标记, 没标过是 null */
  assignment: Assignment | null;
  /** 选了核对的结果, 需要人工操作是 null */
  onCheck: (result: CheckResult | null) => void;
}) {
  const { gaps, onStep } = props;
  const { buttons, menu } = taskSteps(state, gaps.card.state);
  if (buttons.length === 0) return null;
  // 几个按钮原因一样时只写一次
  const reason = joinReasons([...new Set(buttons.flatMap((step) => reasonsOf(step, gaps)))]);
  return (
    <PageHeaderActions>
      {reason && <PageHeaderReason>{reason}</PageHeaderReason>}
      {buttons.map((step) => {
        const variant = isPrimary(step, assignment) ? "default" : "outline";
        const disabled = stepReason(step, gaps) !== undefined;
        return step === "check" ? (
          <CheckButton
            key={step}
            assignment={assignment}
            variant={variant}
            disabled={disabled}
            onStart={() => onStep(step)}
            onSubmit={onCheck}
          />
        ) : (
          <Button key={step} variant={variant} disabled={disabled} onClick={() => onStep(step)}>
            {stepName(step)}
          </Button>
        );
      })}
      {menu.length > 0 && (
        <MoreMenu>
          <DropdownMenuGroup>
            {menu
              .filter((step) => step !== "drop")
              .map((step) => (
                <StepItem key={step} step={step} {...props} />
              ))}
          </DropdownMenuGroup>
          <DropdownMenuGroup>
            <StepItem step="drop" {...props} />
          </DropdownMenuGroup>
        </MoreMenu>
      )}
    </PageHeaderActions>
  );
}
