import type { Assignment, CheckResult } from "#core/domain/assignee.ts";
import { type CardState, type CardType, cardStateName } from "#core/domain/card.ts";
import type { CardGaps } from "#core/services/cards.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import { DropdownMenuGroup, DropdownMenuItem } from "../ui/dropdown-menu.tsx";
import { PageHeaderActions, PageHeaderReason } from "../ui/page-header.tsx";
import { CheckButton, checkStage } from "./check-button.tsx";
import { MoreMenu } from "./more-menu.tsx";
import { blockedReason, joinReasons } from "./step-reasons.ts";

// 卡片每个状态能做哪几步, 和页头上的按钮

/** 描述页头上能做的一步 */
export type CardStep =
  | "refine"
  | "ready"
  | "pick"
  | "dev"
  | "validate"
  | "check"
  | "finish"
  | "finishDirectly"
  | "back"
  | "delay"
  | "drop";

/** 描述一个状态下的几步: buttons 从左到右; menu 是 ⋯ 里的 */
type CardSteps = { buttons: CardStep[]; menu: Exclude<CardStep, "check">[] };

/** 列出一个状态下能做的几步 */
export function cardSteps(state: CardState, type: CardType | null): CardSteps {
  switch (state) {
    case "pool":
      return { buttons: ["drop", type === "spike" ? "pick" : "refine"], menu: [] };
    case "refining":
      return { buttons: ["ready"], menu: ["back", "drop"] };
    case "ready":
      return { buttons: ["pick"], menu: ["back", "drop"] };
    case "exploring":
      return { buttons: ["finish"], menu: ["delay", "drop"] };
    case "discussing":
      return { buttons: ["dev"], menu: ["delay", "drop"] };
    case "developing":
      return { buttons: ["back", "validate"], menu: ["finishDirectly", "delay", "drop"] };
    case "validating":
      return { buttons: ["back", "check", "finish"], menu: ["delay", "drop"] };
    case "inbox":
    case "done":
    case "dropped":
      return { buttons: [], menu: [] };
  }
}

/** 判断一个状态下还能不能做这一步 */
export function canDoCardStep(step: CardStep, state: CardState, type: CardType | null): boolean {
  const { buttons, menu } = cardSteps(state, type);
  return [...buttons, ...menu].includes(step);
}

/** 返回哪一步是主按钮: 能核对时跟着核对走, 其他状态是最后一个 */
function primaryStep(buttons: CardStep[], assignment: Assignment | null): CardStep | undefined {
  return buttons.includes("check") ? checkStage(assignment).primary : buttons.at(-1);
}

/** 现在已经不能做这一步时, 返回写给人看的现状 */
export function cardNotAllowed(
  { id, type }: { id: string; type: CardType | null },
  step: CardStep,
  now: Seen,
): string | undefined {
  // 三种对象共用 Seen, 卡片的只会是卡片的状态
  const state = now.state as CardState;
  if (canDoCardStep(step, state, type)) return undefined;
  return t("web.toast.now", { id, state: cardStateName(state) });
}

/** 返回一步显示成什么, 核对的按钮自己写 */
function stepName(step: Exclude<CardStep, "check">, type: CardType | null): string {
  switch (step) {
    case "refine":
      return t("web.step.refine");
    case "ready":
      return t("web.step.ready");
    case "pick":
      return type === "spike" ? t("web.step.pick") : t("web.step.pickIntoVersion");
    case "dev":
      return t("web.step.dev");
    case "validate":
      return t("web.step.validate");
    case "finish":
      return t("web.step.finish");
    case "finishDirectly":
      return t("web.step.finishDirectly");
    case "back":
      return t("web.step.back");
    case "delay":
      return t("web.step.delay");
    case "drop":
      return t("web.step.drop");
  }
}

function noHandoffReason(ids: string[]): string | undefined {
  const [id, ...others] = ids;
  if (id === undefined) return undefined;
  return others.length === 0
    ? t("web.gap.noHandoff", { id })
    : t("web.gap.noHandoffMany", { count: ids.length });
}

function openReason(tasks: CardGaps["validate"]): string | undefined {
  const [task, ...others] = tasks;
  if (task === undefined) return undefined;
  return others.length === 0
    ? t("web.gap.open", { id: task.id })
    : t("web.gap.openMany", { count: tasks.length });
}

function notTodoReason(tasks: CardGaps["drop"]): string | undefined {
  const [task, ...others] = tasks;
  if (task === undefined) return undefined;
  return others.length === 0
    ? t("web.gap.notTodo", { id: task.id })
    : t("web.gap.notTodoMany", { count: tasks.length });
}

/** 返回一步现在点不了的原因, 能点时返回 undefined */
function stepReason(step: CardStep, { dev, validate, drop }: CardGaps): string | undefined {
  switch (step) {
    case "dev":
      return joinReasons([
        dev.noTasks ? t("web.gap.noTasks") : undefined,
        noHandoffReason(dev.noHandoff),
        blockedReason(dev.blockedBy),
      ]);
    case "validate":
    case "finishDirectly":
      return openReason(validate);
    case "drop":
      return notTodoReason(drop);
    case "refine":
    case "ready":
    case "pick":
    case "check":
    case "finish":
    case "back":
    case "delay":
      return undefined;
  }
}

type StepProps = {
  type: CardType | null;
  gaps: CardGaps;
  onStep: (step: CardStep) => void;
};

/** 画 ⋯ 菜单里的几步, 废弃单独一组 */
function StepMenu({
  steps,
  type,
  gaps,
  onStep,
}: StepProps & { steps: Exclude<CardStep, "check">[] }) {
  return (
    <MoreMenu>
      <DropdownMenuGroup>
        {steps
          .filter((step) => step !== "drop")
          .map((step) => (
            // 直接完成点不了的原因和进入确认一样, 已经写在按钮旁边
            <DropdownMenuItem
              key={step}
              disabled={stepReason(step, gaps) !== undefined}
              onClick={() => onStep(step)}
            >
              {stepName(step, type)}
            </DropdownMenuItem>
          ))}
      </DropdownMenuGroup>
      <DropdownMenuGroup>
        <DropdownMenuItem
          variant="destructive"
          reason={stepReason("drop", gaps)}
          onClick={() => onStep("drop")}
        >
          {stepName("drop", type)}
        </DropdownMenuItem>
      </DropdownMenuGroup>
    </MoreMenu>
  );
}

/** 画卡片页头右边: 点不了的原因、按钮和 ⋯ 菜单, 结束了的什么都没有 */
export function CardActions({
  state,
  assignment,
  onCheck,
  ...props
}: StepProps & {
  state: CardState;
  /** 谁在核的标记, 没标过是 null */
  assignment: Assignment | null;
  /** 选了核对的结果, 需要人工操作是 null */
  onCheck: (result: CheckResult | null) => void;
}) {
  const { type, gaps, onStep } = props;
  const { buttons, menu } = cardSteps(state, type);
  if (buttons.length === 0) return null;
  const reason = joinReasons(buttons.map((step) => stepReason(step, gaps)));
  const primary = primaryStep(buttons, assignment);
  return (
    <PageHeaderActions>
      {reason && <PageHeaderReason>{reason}</PageHeaderReason>}
      {buttons.map((step) => {
        const variant = step === primary ? "default" : "outline";
        return step === "check" ? (
          <CheckButton
            key={step}
            assignment={assignment}
            variant={variant}
            onStart={() => onStep(step)}
            onSubmit={onCheck}
          />
        ) : (
          <Button
            key={step}
            variant={variant}
            disabled={stepReason(step, gaps) !== undefined}
            onClick={() => onStep(step)}
          >
            {stepName(step, type)}
          </Button>
        );
      })}
      {menu.length > 0 && <StepMenu steps={menu} {...props} />}
    </PageHeaderActions>
  );
}
