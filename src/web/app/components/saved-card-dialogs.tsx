import { useState } from "react";
import {
  type CardState,
  type CardType,
  cardBackOptions,
  cardStateName,
} from "#core/domain/card.ts";
import type { PickOption } from "#core/domain/version.ts";
import type { CardMove } from "#core/services/cards.ts";
import type { DropImpact } from "#core/services/related.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import type { CardRequest } from "../card-request.ts";
import { useCandidates } from "../edit.ts";
import { useHasMajor } from "../new-version.ts";
import { type DialogControl, useStepDialog } from "../submit.ts";
import { stateChangedText } from "./action-dialog.tsx";
import { type CardStep, cardNotAllowed } from "./card-actions.tsx";
import type { ListedObject } from "./object-list.tsx";
import { StartCheckDialog } from "./start-check-dialog.tsx";
import {
  BackDialog,
  type BackTarget,
  DelayDialog,
  DropCardDialog,
  FinishDialog,
  type Skipped,
  skippedCheck,
} from "./state-dialogs.tsx";
import type { CardVersion } from "./state-properties.tsx";
import type { ListedTask } from "./task-section.tsx";
import { NewVersionDialog, PickVersionDialog } from "./version-dialogs.tsx";

// 推进一张卡片之前的弹框: 写结论和原因, 选版本, 确认了就写进库

/** 描述弹框要用的一张卡片 */
export type DialogCard = {
  id: string;
  type: CardType | null;
  state: CardState;
  version: CardVersion;
  tasks: ListedTask[];
  impact: DropImpact;
  seen: Seen;
};

/** 描述一种弹框: card 是弹框里写的那张卡片的样子 */
export type CardDialog = {
  card: DialogCard;
  control: DialogControl;
  open: () => void;
  submit: (request: CardRequest) => void;
};

/** 管一种弹框的开关和提交, 已经不能做这一步时关掉 */
export function useCardDialog(
  card: DialogCard,
  step: CardStep,
  onDone?: (move: CardMove) => void,
): CardDialog {
  const { shown, ...dialog } = useStepDialog<DialogCard, CardMove, Seen>(card, {
    notAllowed: (now) => cardNotAllowed(card, step, now),
    onDone,
  });
  return { card: shown, ...dialog };
}

/** 判断完成时跳过了什么: 确认中的看核对的结果, 探索中的没有核对 */
export function skippedOf({ state, seen: { assignment } }: DialogCard): Skipped | undefined {
  return state === "validating" ? skippedCheck(assignment) : undefined;
}

/** 列出开发中的卡片下面, agent、子 agent 还在做的 Task */
export function workingTasksOf({ state, tasks }: DialogCard): ListedObject[] {
  if (state !== "developing") return [];
  return tasks
    .filter(({ assignment }) => assignment !== undefined && assignment.assignee !== "user")
    .map((task) => ({ kind: "task", ...task }));
}

/** 返回退回到这个状态是为了什么, 有几个去处可选时写在后面 */
function backHint(state: CardState): string | undefined {
  switch (state) {
    case "developing":
      return t("web.dialog.back.fixProblems");
    case "discussing":
      return t("web.dialog.back.changeApproach");
    case "refining":
      return t("web.dialog.back.changeRequirements");
    case "pool":
      return t("web.dialog.back.onHold");
    default:
      return undefined;
  }
}

/** 列出能退回到的状态; 点得了退回时至少有一个 */
function backTargets(state: CardState): [BackTarget, ...BackTarget[]] {
  return cardBackOptions(state)
    .filter(({ allowed }) => allowed)
    .map(({ state }) => ({ state, name: cardStateName(state), hint: backHint(state) })) as [
    BackTarget,
    ...BackTarget[],
  ];
}

/** 画开始核对的弹框 */
export function StartCardCheck({
  dialog: {
    card: { id, seen },
    control,
    submit,
  },
}: {
  dialog: CardDialog;
}) {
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
export function FinishCard({ dialog: { card, control, submit } }: { dialog: CardDialog }) {
  const { id, seen } = card;
  return (
    <FinishDialog
      control={control}
      id={id}
      kind="card"
      assignment={seen.assignment}
      step="check"
      skipped={skippedOf(card)}
      onConfirm={(conclusion) => submit({ what: "finish", seen, conclusion })}
    />
  );
}

/** 画直接完成的弹框 */
export function FinishCardDirectly({
  dialog: {
    card: { id, seen },
    control,
    submit,
  },
}: {
  dialog: CardDialog;
}) {
  return (
    <FinishDialog
      control={control}
      id={id}
      kind="card"
      assignment={seen.assignment}
      step="check"
      skipped="validation"
      onConfirm={(conclusion) => submit({ what: "finishDirectly", seen, conclusion })}
    />
  );
}

/** 画退回的弹框 */
export function BackCard({ dialog: { card, control, submit } }: { dialog: CardDialog }) {
  const { id, state, seen } = card;
  return (
    <BackDialog
      control={control}
      id={id}
      kind="card"
      assignment={seen.assignment}
      step="check"
      targets={backTargets(state)}
      workingTasks={workingTasksOf(card)}
      onConfirm={({ to, reason }) => submit({ what: "back", seen, to: to as CardState, reason })}
    />
  );
}

/** 画推迟的弹框 */
export function DelayCard({ dialog: { card, control, submit } }: { dialog: CardDialog }) {
  const { id, version, seen } = card;
  return (
    <DelayDialog
      control={control}
      id={id}
      assignment={seen.assignment}
      step="check"
      version={version === "product" ? null : (version?.label ?? null)}
      workingTasks={workingTasksOf(card)}
      onConfirm={(reason) => submit({ what: "delay", seen, reason })}
    />
  );
}

/** 管废弃的弹框, 打开前先读能选作重复的卡片 */
export function useDropDialog(card: DialogCard, onDone: (move: CardMove) => void) {
  const dialog = useCardDialog(card, "drop", onDone);
  const { candidates, load } = useCandidates(card.id, "links");
  return {
    ...dialog,
    cards: candidates.filter(({ kind }) => kind === "card"),
    open: async () => {
      if (await load()) dialog.open();
    },
  };
}

/** 画废弃的弹框 */
export function DropCard({
  dialog: {
    card: { id, impact, seen },
    control,
    submit,
    cards,
  },
}: {
  dialog: ReturnType<typeof useDropDialog>;
}) {
  return (
    <DropCardDialog
      control={control}
      id={id}
      assignment={seen.assignment}
      step="check"
      cards={cards}
      impact={impact}
      onConfirm={(drop) => submit({ what: "drop", seen, drop })}
    />
  );
}

/** 管选择版本的弹框, 和从它换过去的新建版本的弹框; options 是能挑进哪里, 不能挑是 null */
export function usePickDialog(
  card: DialogCard,
  options: PickOption[] | null,
  onDone: (move: CardMove) => void,
) {
  const pick = useCardDialog(card, "pick", onDone);
  const create = useCardDialog(card, "pick", onDone);
  const { hasMajor, load } = useHasMajor();
  // 换到新建版本再回来, 选中的还在
  const [picked, setPicked] = useState<string | null>(null);
  // 挑完以后留着原来的选项, 不然收起的动画里列表会先空掉
  const [shown, setShown] = useState(options ?? []);
  if (options !== null && options !== shown) setShown(options);
  return {
    pick,
    create: {
      ...create,
      control: {
        ...create.control,
        // 只有取消、叉、Esc 会走到这里, 做完了是直接关掉
        onOpenChange: (open: boolean) => {
          create.control.onOpenChange(open);
          if (!open) pick.open();
        },
      },
    },
    options: shown,
    picked,
    hasMajor,
    onPick: setPicked,
    open: () => {
      setPicked(null);
      pick.open();
    },
    openNew: async () => {
      if (!(await load())) return;
      pick.control.onOpenChange(false);
      create.open();
    },
  };
}

/** 画选择版本和新建版本的弹框, 一次只开一个 */
export function PickCard({
  dialog: { pick, create, options, picked, hasMajor, onPick, openNew },
}: {
  dialog: ReturnType<typeof usePickDialog>;
}) {
  const { id, type } = create.card;
  return (
    <>
      <PickVersionDialog
        control={pick.control}
        options={options}
        picked={picked}
        onPick={onPick}
        onNew={openNew}
        onConfirm={(target) => pick.submit({ what: "pick", seen: pick.card.seen, target })}
      />
      <NewVersionDialog
        control={create.control}
        hasMajor={hasMajor}
        card={{ id, type }}
        onConfirm={(version) =>
          create.submit({
            what: "pick",
            seen: create.card.seen,
            target: { kind: "new", ...version },
          })
        }
      />
    </>
  );
}
