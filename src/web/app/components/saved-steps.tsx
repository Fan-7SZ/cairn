import { cardStateName } from "#core/domain/card.ts";
import type { PickOption } from "#core/domain/version.ts";
import type { CardGaps, CardMove } from "#core/services/cards.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import type { CardRequest } from "../card-request.ts";
import { useStepSubmit } from "../submit.ts";
import { CardActions, type CardStep, cardNotAllowed } from "./card-actions.tsx";
import {
  BackCard,
  DelayCard,
  type DialogCard,
  DropCard,
  FinishCard,
  FinishCardDirectly,
  PickCard,
  StartCardCheck,
  useCardDialog,
  useDropDialog,
  usePickDialog,
} from "./saved-card-dialogs.tsx";
import { showDone, useMoveBanner } from "./toasts.tsx";

// 推进卡片的状态、标核对的结果, 点了就写进库

/** 画卡片页头上的按钮; 结束了也要留在页面上, 不然提示出不来 */
export function SavedCardActions({
  gaps,
  pickOptions,
  ...card
}: DialogCard & {
  gaps: CardGaps;
  /** 能挑进哪里, 现在不能挑是 null */
  pickOptions: PickOption[] | null;
}) {
  const { id, type, state, seen } = card;
  const showMoved = useMoveBanner(id, state);
  const banner = ({ from, to }: CardMove, skill: string, target?: string) =>
    showMoved({ from: cardStateName(from), to: cardStateName(to), skill, target });
  const refine = useStepSubmit<CardMove, Seen>({
    notAllowed: (now) => cardNotAllowed(card, "refine", now),
    onDone: (move) => banner(move, "cairn-refine"),
  });
  const ready = useStepSubmit<CardMove, Seen>({
    notAllowed: (now) => cardNotAllowed(card, "ready", now),
    onDone: () => showDone(t("web.toast.ready", { id })),
  });
  const pick = usePickDialog(card, pickOptions, (move) =>
    banner(move, type === "spike" ? "cairn-spike" : "cairn-plan"),
  );
  const dev = useStepSubmit<CardMove, Seen>({
    notAllowed: (now) => cardNotAllowed(card, "dev", now),
    // 做哪个 Task 由用户挑, 这里只写占位符
    onDone: (move) => banner(move, "cairn-implement", t("web.toast.anyTask")),
  });
  const validate = useStepSubmit<CardMove, Seen>({
    notAllowed: (now) => cardNotAllowed(card, "validate", now),
  });
  const startCheck = useCardDialog(card, "check");
  const submitCheck = useStepSubmit<unknown, Seen>({
    notAllowed: (now) => cardNotAllowed(card, "check", now),
  });
  const showFinished = () => showDone(t("web.toast.finished", { id }));
  const finish = useCardDialog(card, "finish", showFinished);
  const finishDirectly = useCardDialog(card, "finishDirectly", showFinished);
  const back = useCardDialog(card, "back", (move) => {
    switch (move.to) {
      case "pool":
        return showDone(t("web.toast.backToPool", { id }));
      case "refining":
        return banner(move, "cairn-refine");
      default:
        return banner(move, "cairn-plan");
    }
  });
  const delay = useCardDialog(card, "delay", () => showDone(t("web.toast.delayed", { id })));
  const drop = useDropDialog(card, () => showDone(t("web.toast.dropped", { id })));
  const onStep = (step: CardStep) => {
    switch (step) {
      case "refine":
        return refine({ what: "refine", seen } satisfies CardRequest);
      case "ready":
        return ready({ what: "ready", seen } satisfies CardRequest);
      case "pick":
        return pick.open();
      case "dev":
        return dev({ what: "dev", seen } satisfies CardRequest);
      case "validate":
        return validate({ what: "validate", seen } satisfies CardRequest);
      case "check":
        return startCheck.open();
      case "finish":
        return finish.open();
      case "finishDirectly":
        return finishDirectly.open();
      case "back":
        return back.open();
      case "delay":
        return delay.open();
      case "drop":
        return drop.open();
    }
  };
  return (
    <>
      <CardActions
        state={state}
        type={type}
        assignment={seen.assignment}
        gaps={gaps}
        onStep={onStep}
        onCheck={(result) => submitCheck({ what: "check", seen, result } satisfies CardRequest)}
      />
      <StartCardCheck dialog={startCheck} />
      <PickCard dialog={pick} />
      <FinishCard dialog={finish} />
      <FinishCardDirectly dialog={finishDirectly} />
      <BackCard dialog={back} />
      <DelayCard dialog={delay} />
      <DropCard dialog={drop} />
    </>
  );
}
