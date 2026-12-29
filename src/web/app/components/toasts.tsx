import { useEffect, useRef } from "react";
import { t } from "#core/utils/i18n.ts";
import { toast } from "../ui/sonner.tsx";
import { TextWithCode } from "../ui/text.tsx";

// 操作做完、没做成以后页面右下角的提示

/** 描述一次状态推进, from、to 是状态的显示名; target 是 skill 后面写什么, 不给就写推进的这个的编号 */
export type Move = { from: string; to: string; skill: string; target?: string };

/** 返回出横幅的函数, command 是接着在 agent 里用什么; 横幅不自己消失, 换了一页或 until 变了才收起 */
function useBanner(id: string, until: string): (title: string, command: string) => void {
  const shown = useRef<string | number>(undefined);
  const hide = () => {
    if (shown.current !== undefined) toast.dismiss(shown.current);
    shown.current = undefined;
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: 编号、until 变了就收起
  useEffect(() => hide, [id, until]);
  return (title, command) => {
    // 连着点两次也只留一条
    hide();
    shown.current = toast(title, {
      description: <TextWithCode>{t("web.toast.next", { command })}</TextWithCode>,
      duration: Number.POSITIVE_INFINITY,
      closeButton: true,
    });
  };
}

/** 返回推进状态以后出横幅的函数, 状态又变了就收起 */
export function useMoveBanner(id: string, state: string): (move: Move) => void {
  const show = useBanner(id, state);
  return ({ from, to, skill, target = id }) =>
    show(t("web.toast.moved", { id, from, to }), `/${skill} ${target}`);
}

/** 出一行「做完了」, 东西不在这一页时给 onView, 右边多一个「查看」 */
export function showDone(message: string, onView?: () => void): void {
  toast.success(message, {
    action: onView && { label: t("web.toast.view"), onClick: onView },
  });
}

/** 出一行「操作未执行」, reason 写现在是什么样 */
export function showNotDone(reason: string): void {
  toast.error(t("web.toast.notDone"), { description: reason, closeButton: true });
}
