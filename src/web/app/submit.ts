import { useEffect, useEffectEvent, useRef, useState } from "react";
import { type SubmitTarget, useFetcher } from "react-router";
import { t } from "#core/utils/i18n.ts";
import { showNotDone } from "./components/toasts.tsx";
import { checkConnection } from "./connection.tsx";
import type { SubmitResult } from "./submit-result.ts";

// 页面怎么提交: 先探活, 再提交, 按结果收尾

/** 返回提交到 action 这个地址的函数, 不给就是这一页; 连不上时什么都不提交, 返回 false; 出了结果、页面数据也换成最新的以后调 onResult */
export function useSubmit<Value, Now>(
  onResult: (result: SubmitResult<Value, Now>) => void,
  action?: string,
): (payload: SubmitTarget) => Promise<boolean> {
  const fetcher = useFetcher<SubmitResult<Value, Now>>();
  const { state, data } = fetcher;
  const busy = useRef(false);
  const settle = useEffectEvent(onResult);
  useEffect(() => {
    if (state === "idle" && data) settle(data as SubmitResult<Value, Now>);
  }, [state, data]);
  const latest = useRef(fetcher);
  useEffect(() => {
    latest.current = fetcher;
  });
  useEffect(
    () => () => {
      const { state, data } = latest.current;
      // 点的那一行跟着最新的数据一起没了, 等不到 idle, 没执行的原因照样要说
      if (state === "loading" && data && data.kind !== "done") {
        settle(data as SubmitResult<Value, Now>);
      }
    },
    [],
  );
  return async (payload) => {
    // 连点两下只算一次, 不然第二次会说状态变了
    if (busy.current) return true;
    busy.current = true;
    try {
      const connected = await checkConnection();
      if (connected) {
        await fetcher.submit(payload, { method: "post", action, encType: "application/json" });
      }
      return connected;
    } finally {
      busy.current = false;
    }
  };
}

/** 描述改的是资料还是其他内容, 别处改过时说法不一样 */
export type Subject = "materials" | "content";

/** 说明别处改过, 这次没有执行 */
function changedText(subject: Subject): string {
  switch (subject) {
    case "materials":
      return t("web.toast.contentChanged");
    case "content":
      return t("web.toast.changed");
  }
}

/** 说明要改的东西已经不在了 */
export function goneText(id: string | undefined, subject: Subject): string {
  return id === undefined ? changedText(subject) : t("web.error.notFound", { id });
}

/** 改内容没执行时出一行提示, 写明原因 */
function showIfNotDone(result: SubmitResult, subject: Subject): void {
  switch (result.kind) {
    case "done":
      break;
    case "changed":
      showNotDone(changedText(subject));
      break;
    case "gone":
      showNotDone(goneText(result.id, subject));
      break;
    case "refused":
      showNotDone(result.reason);
      break;
  }
}

/** 管点了就执行的一步: 没执行时出一行提示, 写明原因; notAllowed 返回写给人看的原因, 没有的写状态已更新 */
export function useStepSubmit<Value, Now>({
  notAllowed,
  onDone,
}: {
  notAllowed: (now: Now) => string | undefined;
  onDone?: (value: Value) => void;
}) {
  return useSubmit<Value, Now>((result) => {
    switch (result.kind) {
      case "done":
        onDone?.(result.value);
        break;
      case "changed":
        showNotDone(notAllowed(result.now) ?? t("web.toast.stateChanged"));
        break;
      case "gone":
        showNotDone(goneText(result.id, "content"));
        break;
      case "refused":
        showNotDone(result.reason);
        break;
    }
  });
}

/** 描述弹框收到的开关和提交结果 */
export type DialogControl<Now = unknown> = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** 上次提交时已经被别处改过, 要再确认一次 */
  changed: boolean;
  /** 已经被别处改过时, 现在是什么样; 弹框要分变了哪一样才用 */
  now?: Now;
  /** 规则不让做的原因 */
  refused: string | undefined;
  /** 是做完了才关掉的, 不是取消 */
  done: boolean;
  /** 关掉以后焦点去哪, 返回 true 或者不给就回到打开它的地方 */
  finalFocus?: () => HTMLElement | null | true;
};

/** 管一个弹框的开关和提交, action 是提交到哪: 做完了、已经不能做时关掉, 其他情况留着; notAllowed 在不能做时返回写给人看的现状 */
export function useDialogSubmit<Value, Now>({
  action,
  subject = "content",
  notAllowed = () => undefined,
  onDone,
  onChanged,
}: {
  action?: string;
  subject?: Subject;
  notAllowed?: (now: Now) => string | undefined;
  onDone?: (value: Value) => void;
  /** 状态变过、弹框留着时调, 这时页面数据已经是最新的 */
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(false);
  const [result, setResult] = useState<SubmitResult<Value, Now>>();
  const giveUp = (reason: string) => {
    setOpen(false);
    showNotDone(reason);
  };
  const submit = useSubmit<Value, Now>((settled) => {
    // 要关掉时不动提醒, 不然弹框会先变矮再消失
    switch (settled.kind) {
      case "done":
        setDone(true);
        setOpen(false);
        onDone?.(settled.value);
        break;
      case "gone":
        giveUp(goneText(settled.id, subject));
        break;
      case "changed": {
        const reason = notAllowed(settled.now);
        if (reason === undefined) {
          setResult(settled);
          onChanged?.();
        } else giveUp(reason);
        break;
      }
      case "refused":
        setResult(settled);
        break;
    }
  }, action);
  const onOpenChange = (next: boolean) => {
    if (next) {
      setResult(undefined);
      setDone(false);
    }
    setOpen(next);
  };
  const dialog: DialogControl<Now> = {
    open,
    onOpenChange,
    changed: result?.kind === "changed",
    now: result?.kind === "changed" ? result.now : undefined,
    refused: result?.kind === "refused" ? result.reason : undefined,
    done,
  };
  return { dialog, submit };
}

/** 管推进之前的弹框, 弹框里照 shown 写: 打开时、状态变过要再确认时才换成 latest; before 是上次没执行时弹框里写的 */
export function useStepDialog<Shown, Value, Now>(
  latest: Shown,
  options: { notAllowed: (now: Now) => string | undefined; onDone?: (value: Value) => void },
) {
  // 做完后不跟着页面变, 不然收起的动画里内容会先变
  const [shown, setShown] = useState(latest);
  const [before, setBefore] = useState(latest);
  const { dialog, submit } = useDialogSubmit<Value, Now>({
    ...options,
    onChanged: () => {
      setBefore(shown);
      setShown(latest);
    },
  });
  const open = () => {
    setShown(latest);
    dialog.onOpenChange(true);
  };
  return { shown, before, control: dialog, open, submit };
}

/** 管拖动排序的提交, action 是提交到哪: 放下后先换成新顺序, 没执行时换回页面上最新的列表 */
export function useSortSubmit<Item, Now>(
  items: Item[],
  payloadOf: (move: { from: number; to: number }) => SubmitTarget,
  { action, subject = "content" }: { action?: string; subject?: Subject } = {},
) {
  const [sorted, setSorted] = useState<Item[]>();
  const submit = useSubmit<unknown, Now>((result) => {
    setSorted(undefined);
    showIfNotDone(result, subject);
  }, action);
  const onMove = async (from: number, to: number) => {
    // 上一次还没出结果, 顺序还会变
    if (sorted) return;
    setSorted(items.toSpliced(from, 1).toSpliced(to, 0, items[from] as Item));
    if (!(await submit(payloadOf({ from, to })))) setSorted(undefined);
  };
  return { items: sorted ?? items, onMove };
}

/** 管点了就换的一个值, Empty 是还没选过时的值, action 是提交到哪: 先换成新的, 没执行时换回页面上最新的; 执行了调 onDone, 给的是换成的值 */
export function useValueSubmit<Value, Empty = never>(
  value: Value | Empty,
  payloadOf: (next: Value) => SubmitTarget,
  { action, onDone }: { action?: string; onDone?: (value: Value) => void } = {},
) {
  const [chosen, setChosen] = useState<Value>();
  const submit = useSubmit((result) => {
    if (result.kind === "done" && chosen !== undefined) onDone?.(chosen);
    setChosen(undefined);
    showIfNotDone(result, "content");
  }, action);
  const onChange = async (next: Value) => {
    // 上一次还没出结果
    if (chosen !== undefined) return;
    setChosen(next);
    if (!(await submit(payloadOf(next)))) setChosen(undefined);
  };
  return { value: chosen ?? value, onChange };
}
