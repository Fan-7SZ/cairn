import { useEffect, useState } from "react";
import { type Blocker, useBlocker } from "react-router";
import { t } from "#core/utils/i18n.ts";
import { DiscardDialog } from "./components/discard-dialog.tsx";
import { toast } from "./ui/sonner.tsx";
import { TextWithCode } from "./ui/text.tsx";

// 离开这一页、提交、取最新的之前, 先问 cairn web 还在不在; 离开时再看有没有没保存的内容

const TOAST_ID = "disconnected";

// 这次断线提示过没有, 连上以后重新算
let reported = false;
// 从点下去到换好页面都算, 包括先问 cairn web 的那一小段
let leaving = false;
// 打开的这一页有没有没保存的内容
let unsaved = false;

/** 出一行「无法连接」, 已经有了就换掉; 连上以后才自己消失 */
export function showDisconnected(): void {
  reported = true;
  toast.error(t("web.error.disconnected"), {
    id: TOAST_ID,
    description: <TextWithCode>{t("web.error.reconnect")}</TextWithCode>,
    duration: Number.POSITIVE_INFINITY,
    closeButton: true,
  });
}

/** 问 cairn web 还在不在, 在就收起提示 */
async function ping(): Promise<boolean> {
  try {
    await fetch("/ping");
  } catch {
    return false;
  }
  if (reported) toast.dismiss(TOAST_ID);
  reported = false;
  return true;
}

/** 检查能不能连上 cairn web, 连不上就出一行提示 */
export async function checkConnection(): Promise<boolean> {
  const connected = await ping();
  if (!connected) showDisconnected();
  return connected;
}

/** 检查能不能连上 cairn web, 一次断线只提示一次 */
export async function checkConnectionQuietly(): Promise<boolean> {
  const connected = await ping();
  if (!connected && !reported) showDisconnected();
  return connected;
}

/** 判断是不是正在跳转 */
export function isLeaving(): boolean {
  return leaving;
}

function warnUnsaved(event: BeforeUnloadEvent) {
  if (unsaved) event.preventDefault();
}

/** 登记这一页有没有没保存的内容, 有的时候离开、刷新、关标签页都先问 */
export function useUnsaved(value: boolean): void {
  useEffect(() => {
    if (!value) return;
    unsaved = true;
    window.addEventListener("beforeunload", warnUnsaved);
    return () => {
      unsaved = false;
      window.removeEventListener("beforeunload", warnUnsaved);
    };
  }, [value]);
}

/** 清掉登记, 接着离开时不问 */
export function clearUnsaved(): void {
  unsaved = false;
}

/** 描述问没问过要不要放弃: 问的是哪一次跳转, 点没点「放弃」 */
type Asked = { blocker: Blocker; discard: boolean };

/** 拦住每次跳转, 连得上、没有没保存的内容才放行; 整个页面只能有一个 */
export function NavigationGuard() {
  const blocker = useBlocker(true);
  const [asked, setAsked] = useState<Asked>();
  // 又点了别处就是另一次跳转, 重新问
  const answer = asked?.blocker === blocker ? asked : undefined;
  const asking = blocker.state === "blocked" && answer?.discard === false;
  useEffect(() => {
    leaving = blocker.state !== "unblocked";
  }, [blocker.state]);
  useEffect(() => {
    if (blocker.state !== "blocked" || asking) return;
    // 等的时候又点了别处, 只管最后一次
    let latest = true;
    // 点了「放弃」也要查: 弹框开着的时候可能断线
    checkConnection().then((connected) => {
      if (!latest) return;
      if (!connected) blocker.reset();
      else if (unsaved && !answer) setAsked({ blocker, discard: false });
      else {
        clearUnsaved();
        blocker.proceed();
      }
    });
    return () => {
      latest = false;
    };
  }, [blocker, answer, asking]);
  return (
    <DiscardDialog
      control={{
        open: asking,
        onOpenChange: () => blocker.reset?.(),
        changed: false,
        refused: undefined,
        done: false,
      }}
      onConfirm={() => setAsked({ blocker, discard: true })}
    />
  );
}
