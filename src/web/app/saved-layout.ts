import { useState } from "react";

// 页面怎么排: 侧栏收没收起、右边一栏多宽, 一改就存, 所有项目共用

/** 描述一次保存, what 是存哪一项 */
export type LayoutRequest =
  | { what: "sidebar"; collapsed: boolean }
  | { what: "preview" | "inbox"; width: number };

/** 存下来, 没存成不提示: 这一页已经是新的样子 */
function saveLayout(request: LayoutRequest): void {
  // 不用 useSubmit: 它提交完会重取整页, 连不上时会提示
  fetch("/save-layout", { method: "POST", body: JSON.stringify(request) }).catch(() => {});
}

/** 管侧栏收没收起, 存着的只当初始值: 别的标签页改了, 这一页不跟着变 */
export function useSidebarOpen(collapsed: boolean) {
  const [open, setOpen] = useState(!collapsed);
  const change = (next: boolean) => {
    setOpen(next);
    saveLayout({ what: "sidebar", collapsed: !next });
  };
  return [open, change] as const;
}

/** 管右边一栏占两栏的百分之几, 存着的只当初始值; preview 是卡片、Task 列表共用的预览 */
export function useDetailWidth(what: "preview" | "inbox", saved: number) {
  const [width, setWidth] = useState(saved);
  const change = (next: number) => {
    setWidth(next);
    saveLayout({ what, width: next });
  };
  return [width, change] as const;
}
