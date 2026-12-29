import type { Assignment, CheckResult } from "#core/domain/assignee.ts";
import { TERMINAL_STATES } from "#core/domain/card.ts";
import type { CardSeen, Seen, VersionState } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import { DropdownMenuGroup, DropdownMenuItem } from "../ui/dropdown-menu.tsx";
import { PageHeaderActions, PageHeaderReason } from "../ui/page-header.tsx";
import { CheckButton, checkStage } from "./check-button.tsx";
import { MoreMenu } from "./more-menu.tsx";
import { versionStateName } from "./state-badge.tsx";

// 版本每种情况能做哪几步, 和页头上的按钮

/** 描述页头上能做的一步 */
export type VersionStep = "check" | "verify" | "unverify" | "release" | "merge" | "remove";

/** 描述页头上的按钮要看的几样 */
export type VersionView = {
  state: VersionState;
  /** 谁在核的标记, 没标过是 null */
  assignment: Assignment | null;
  cards: Pick<CardSeen, "state">[];
};

/** 描述一个状态下的几步: buttons 从左到右; menu 是 ⋯ 里的 */
type VersionSteps = { buttons: VersionStep[]; menu: Exclude<VersionStep, "check">[] };

/** 说明为什么还不能核对、确认, 卡片都结束了时返回 undefined */
function cardsReason(cards: VersionView["cards"]): string | undefined {
  if (cards.length === 0) return t("web.gap.noCards");
  const open = cards.filter(({ state }) => !TERMINAL_STATES.includes(state)).length;
  return open > 0 ? t("web.gap.openCards", { count: open }) : undefined;
}

/** 列出一个状态下能做的几步 */
export function versionSteps(state: VersionState): VersionSteps {
  switch (state) {
    case "open":
      return { buttons: ["check", "verify"], menu: ["merge", "remove"] };
    case "verified":
      return { buttons: ["unverify", "release"], menu: ["merge", "remove"] };
    case "released":
      return { buttons: [], menu: [] };
  }
}

/** 判断是不是主按钮: 能核对时跟着核对走, 已确认的是发布 */
function isPrimary(step: VersionStep, assignment: Assignment | null): boolean {
  switch (step) {
    case "check":
      return checkStage(assignment).primary === "check";
    case "verify":
      return checkStage(assignment).primary === "finish";
    case "release":
      return true;
    case "unverify":
    case "merge":
    case "remove":
      return false;
  }
}

/** 返回一步现在点不了的原因, 能点时返回 undefined; hasOthers 是有别的没发布的版本 */
function stepReason(
  step: VersionStep,
  cards: VersionView["cards"],
  hasOthers: boolean,
): string | undefined {
  switch (step) {
    case "check":
    case "verify":
      return cardsReason(cards);
    case "merge":
      return hasOthers ? undefined : t("web.gap.noOtherVersions");
    case "remove":
      return cards.length > 0 ? t("web.gap.versionHasCards") : undefined;
    case "unverify":
    case "release":
      return undefined;
  }
}

/** 描述写原因要用的版本, hasOthers 是有别的没发布的版本 */
type NamedVersion = { id: string; hasOthers: boolean };

/** 现在已经不能做这一步时, 返回写给人看的现状: 按钮没了的写状态, 点不了的写原因 */
export function versionNotAllowed(
  { id, hasOthers }: NamedVersion,
  step: VersionStep,
  now: Seen,
): string | undefined {
  // 三种对象共用 Seen, 版本的一定带着这几样
  const view = now as VersionView;
  const { buttons, menu } = versionSteps(view.state);
  if (![...buttons, ...menu].includes(step))
    return t("web.toast.now", { id, state: versionStateName(view.state) });
  return stepReason(step, view.cards, hasOthers);
}

/** 判断状态、标记、历史变没变, 都没变就只是内容变了 */
export function versionStateChanged(before: Seen, now: Seen): boolean {
  return (
    before.state !== now.state ||
    before.historyId !== now.historyId ||
    before.assignment?.assignee !== now.assignment?.assignee ||
    before.assignment?.result !== now.assignment?.result
  );
}

/** 返回这一步没执行的原因: 不能做了写现状, 还能做时写变的是状态还是内容; before 是提交时页面看到的 */
export function versionNotDone(
  version: NamedVersion,
  step: VersionStep,
  before: Seen,
  now: Seen,
): string {
  const reason = versionNotAllowed(version, step, now);
  if (reason !== undefined) return reason;
  return versionStateChanged(before, now) ? t("web.toast.stateChanged") : t("web.toast.changed");
}

/** 返回一步显示成什么, 核对的按钮自己写 */
function stepName(step: Exclude<VersionStep, "check">): string {
  switch (step) {
    case "verify":
      return t("web.step.verifyVersion");
    case "unverify":
      return t("web.step.unverifyVersion");
    case "release":
      return t("web.step.release");
    case "merge":
      return t("web.step.merge");
    case "remove":
      return t("web.step.remove");
  }
}

/** 画版本页头右边: 点不了的原因、按钮和 ⋯ 菜单, 已发布的什么都没有 */
export function VersionActions({
  view,
  hasOthers,
  onStep,
  onCheck,
}: {
  view: VersionView;
  /** 有别的没发布的版本, 能合并过去 */
  hasOthers: boolean;
  onStep: (step: VersionStep) => void;
  /** 选了核对的结果, 需要人工操作是 null */
  onCheck: (result: CheckResult | null) => void;
}) {
  const { buttons, menu } = versionSteps(view.state);
  if (buttons.length === 0) return null;
  const reasonOf = (step: VersionStep) => stepReason(step, view.cards, hasOthers);
  // 几个按钮点不了都是同一个原因
  const reason = buttons.map(reasonOf).find((each) => each !== undefined);
  return (
    <PageHeaderActions>
      {reason && <PageHeaderReason>{reason}</PageHeaderReason>}
      {buttons.map((step) => {
        const variant = isPrimary(step, view.assignment) ? "default" : "outline";
        const disabled = reasonOf(step) !== undefined;
        return step === "check" ? (
          <CheckButton
            key={step}
            assignment={view.assignment}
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
      <MoreMenu>
        {menu.map((step) => (
          <DropdownMenuGroup key={step}>
            <DropdownMenuItem
              variant={step === "remove" ? "destructive" : "default"}
              disabled={reasonOf(step) !== undefined}
              // 有卡片不能删, 页面上看得到, 不写原因
              reason={step === "remove" ? undefined : reasonOf(step)}
              onClick={() => onStep(step)}
            >
              {stepName(step)}
            </DropdownMenuItem>
          </DropdownMenuGroup>
        ))}
      </MoreMenu>
    </PageHeaderActions>
  );
}
