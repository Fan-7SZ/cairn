import { useEffect, useEffectEvent } from "react";
import { useFetchers, useRevalidator } from "react-router";
import { checkConnectionQuietly, isLeaving } from "./connection.tsx";

// 打开的页面自己取最新的, 手上有东西没做完时先停, 照样查连接

const INTERVAL = 2000;
const RECHECK = 200;

// 用着的时候才在页面里的几样; 下拉选择点过一次以后, 收起了也还在, 要另看 data-open
const IN_USE = [
  '[data-slot="dialog-content"]',
  '[data-slot="dropdown-menu-content"]',
  '[data-slot="select-content"][data-open]',
  '[data-slot="popover-content"]',
  '[data-slot="edit-form"]',
  "[data-dnd-dragging]",
].join();

/** 判断是不是正在用着弹框、菜单、输入框这几样, 这时不能换内容 */
export function isInUse(): boolean {
  return document.querySelector(IN_USE) !== null;
}

/** 返回没取成时多久以后再看, 正在用着的看得勤, 用完马上取 */
function nextWait(): number {
  return isInUse() ? RECHECK : INTERVAL;
}

/** 隔一会儿取一次最新的, 什么都不画; 整个页面只能有一个 */
export function AutoRefresh() {
  const { revalidate } = useRevalidator();
  const submitting = useFetchers().some(({ state }) => state !== "idle");
  // 跳转、提交完 React Router 自己会取
  const isBusy = useEffectEvent(() => submitting || isLeaving());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let running = false;
    let stopped = false;
    let checkedAt = Number.NEGATIVE_INFINITY;
    // 返回多久以后再来
    const refresh = async (): Promise<number> => {
      const checkedJustNow = performance.now() - checkedAt < INTERVAL;
      if (isBusy() || (isInUse() && checkedJustNow)) return nextWait();
      const connected = await checkConnectionQuietly();
      checkedAt = performance.now();
      // 等的时候可能点了别处、打开了弹框
      if (!connected || isBusy() || isInUse()) return nextWait();
      await revalidate();
      return INTERVAL;
    };
    const run = async () => {
      // 看不见时不再定下一次, 切回来由 visibilitychange 接上
      if (running || document.visibilityState === "hidden") return;
      clearTimeout(timer);
      running = true;
      const wait = await refresh();
      running = false;
      if (!stopped) timer = setTimeout(run, wait);
    };
    timer = setTimeout(run, INTERVAL);
    document.addEventListener("visibilitychange", run);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", run);
    };
  }, [revalidate]);
  return null;
}
