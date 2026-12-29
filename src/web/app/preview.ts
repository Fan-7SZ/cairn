import { type MouseEvent, type Ref, useEffect, useEffectEvent, useRef } from "react";
import { isInUse } from "./auto-refresh.tsx";
import type { ChangeView } from "./list-view.ts";
import { fitsTwoColumns } from "./ui/page.tsx";

// 卡片列表页、Task 页右边的预览: 点一行打开、换一条, 点叉、按 Esc 关掉

/** 描述一行的链接要接的: 普通点一下是预览, 正在预览的标出来 */
export type PreviewLinkProps = {
  ref?: Ref<HTMLAnchorElement>;
  "aria-current"?: true;
  onClick: (event: MouseEvent) => void;
};

/** 判断是不是普通点一下, 按住 Cmd、Ctrl 这些点由浏览器处理 */
function isPlainClick({ button, metaKey, ctrlKey, shiftKey, altKey }: MouseEvent): boolean {
  return button === 0 && !(metaKey || ctrlKey || shiftKey || altKey);
}

/** 判断按下的 Esc 是不是要给别的用: 焦点在输入框里, 或者开着弹框、菜单 */
function isEscapeTaken({ target }: KeyboardEvent): boolean {
  return isInUse() || (target instanceof Element && target.matches("input, textarea"));
}

/** 管预览的打开和关掉, current 是正在预览的编号 */
export function usePreview(current: string | undefined, change: ChangeView) {
  const currentLink = useRef<HTMLAnchorElement>(null);
  const show = (id: string | undefined) => change((now) => ({ ...now, preview: id }));
  const close = () => {
    currentLink.current?.focus({ preventScroll: true });
    show(undefined);
  };
  const isOpen = current !== undefined;
  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    // 窗口窄, 预览藏着时, 看不见的不关
    if (event.key === "Escape" && !isEscapeTaken(event) && fitsTwoColumns()) close();
  });
  useEffect(() => {
    if (!isOpen) return;
    const listener = (event: KeyboardEvent) => onEscape(event);
    // 在弹框、输入框自己处理之前看, 不然看到的是已经关掉的
    window.addEventListener("keydown", listener, { capture: true });
    return () => window.removeEventListener("keydown", listener, { capture: true });
  }, [isOpen]);

  /** 返回一行的链接要接的, 两栏放不下时照旧进它的页面 */
  const linkProps = (id: string): PreviewLinkProps => ({
    ...(id === current && { ref: currentLink, "aria-current": true }),
    onClick: (event) => {
      if (!isPlainClick(event) || !fitsTwoColumns()) return;
      event.preventDefault();
      show(id);
    },
  });
  return { linkProps, close };
}
