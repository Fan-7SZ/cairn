import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { type CardState, type CardType, cardStateName } from "#core/domain/card.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import { showDone, showNotDone } from "./components/toasts.tsx";
import { useStepDialog, useSubmit } from "./submit.ts";

// 收件箱页: 选中的不在了换哪一张, 接收、删除怎么提交

/** 找 gone 不在了以后换成哪一张: 照 before 的顺序往下找第一张还在的, 没有再往上找; before 里没有 gone 就是第一张 */
export function nextCard(gone: string, before: string[], now: string[]): string | undefined {
  const at = before.indexOf(gone);
  if (at === -1) return now[0];
  const isHere = (id: string) => now.includes(id);
  return before.slice(at + 1).find(isHere) ?? before.slice(0, at).findLast(isHere);
}

/** 管选中的卡片: 不在了就换一张, 换好之前右边还是原来那张; order 是列表里的全部编号 */
export function useCurrentCard<Card extends { id: string }>(
  card: Card | undefined,
  order: string[],
): { shown: Card | undefined; current: string | undefined } {
  const { project, card: wanted } = useParams();
  const navigate = useNavigate();
  const [last, setLast] = useState<{ card: Card; order: string[] }>();
  if (card && card !== last?.card) setLast({ card, order });

  const gone = card === undefined ? wanted : undefined;
  const next = gone === undefined ? undefined : nextCard(gone, last?.order ?? [], order);
  useEffect(() => {
    if (gone === undefined) return;
    const inbox = `/${project}/inbox`;
    navigate(next === undefined ? inbox : `${inbox}/${next}`, { replace: true });
  }, [gone, next, project, navigate]);
  return { shown: card ?? last?.card, current: card?.id ?? next };
}

/** 描述一次提交, what 是接收还是删除, seen 是页面看到的样子 */
export type InboxRequest = { id: string; seen: Seen } & (
  | { what: "accept"; type: CardType }
  | { what: "remove" }
);

/** 说明一张卡片现在是什么状态 */
function nowText(id: string, now: Seen): string {
  return t("web.toast.now", { id, state: cardStateName(now.state as CardState) });
}

/** 返回接收一张卡片的函数, 结果出一行提示 */
export function useAccept(): (card: { id: string; type: CardType; seen: Seen }) => void {
  const { project } = useParams();
  const navigate = useNavigate();
  const submitted = useRef("");
  const submit = useSubmit<unknown, Seen>((result) => {
    const id = submitted.current;
    switch (result.kind) {
      case "done":
        showDone(t("web.toast.accepted", { id }), () => navigate(`/${project}/cards/${id}`));
        break;
      case "changed":
        showNotDone(nowText(id, result.now));
        break;
      case "gone":
        showNotDone(t("web.error.notFound", { id }));
        break;
      case "refused":
        showNotDone(result.reason);
        break;
    }
  });
  return (card) => {
    submitted.current = card.id;
    submit({ what: "accept", ...card } satisfies InboxRequest);
  };
}

/** 管删除的弹框, 已经不在收件箱时关掉; card 是右边那张, 返回的 card 是弹框里写的那张 */
export function useRemoval<Card extends { id: string; seen: Seen }>(card: Card | undefined) {
  const { shown, control, open, submit } = useStepDialog<Card | undefined, { id: string }, Seen>(
    card,
    {
      notAllowed: (now) => (card && now.state !== "inbox" ? nowText(card.id, now) : undefined),
      onDone: ({ id }) => showDone(t("web.toast.removed", { id })),
    },
  );
  const onConfirm = () =>
    shown && submit({ what: "remove", id: shown.id, seen: shown.seen } satisfies InboxRequest);
  return { card: shown, control, open, onConfirm };
}
