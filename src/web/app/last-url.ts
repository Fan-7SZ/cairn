import { useEffect, useSyncExternalStore } from "react";
import { useLocation } from "react-router";

// 卡片列表页、Task 页在这个标签页里最后的网址, 侧栏的入口用

/** 生成存在 sessionStorage 里的键, path 带着项目的编号 */
function keyOf(path: string): string {
  return `cairn:search:${path}`;
}

// 只有 useLastUrl 会写, 写完换页面时总会重新画, 不用等通知
const neverChanges = () => () => {};

/** 返回 path 这一页最后的网址, 没打开过就是 path; 正在这一页时一直记着 */
export function useLastUrl(path: string): string {
  const { pathname, search } = useLocation();
  const here = pathname === path;
  useEffect(() => {
    if (here) sessionStorage.setItem(keyOf(path), search);
  }, [here, path, search]);
  const saved = useSyncExternalStore(
    neverChanges,
    () => sessionStorage.getItem(keyOf(path)) ?? "",
    () => "",
  );
  return path + (here ? search : saved);
}
