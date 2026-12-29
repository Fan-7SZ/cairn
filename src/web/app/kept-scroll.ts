import { type RefObject, useLayoutEffect, useRef } from "react";
import { useLocation } from "react-router";

// 卡片列表页、Task 页的列表离开时滚到哪, 读不出来换成错误页也算离开

/** 离开时记住滚到哪, 回来时滚回去; 返回的接到会滚动的那一层 */
export function useKeptScroll(): RefObject<HTMLDivElement | null> {
  const { pathname } = useLocation();
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const scroller = list.current;
    if (!scroller) return;
    const key = `cairn:scroll:${pathname}`;
    scroller.scrollTop = Number(sessionStorage.getItem(key));
    const keep = () => sessionStorage.setItem(key, String(scroller.scrollTop));
    // 刷新时 React 不会清理, 要自己听
    window.addEventListener("pagehide", keep);
    return () => {
      window.removeEventListener("pagehide", keep);
      // 这时候页面还没换掉, 读得到原来的位置
      keep();
    };
  }, [pathname]);
  return list;
}
