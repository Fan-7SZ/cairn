import { type MouseEvent, useRef } from "react";

// 点一段还能选中的字

/** 返回一段字的鼠标事件, 点一下、用键盘按里面的按钮时调 onClick; 按住拖动只是选中 */
export function useTextClick(onClick: () => void) {
  const pressed = useRef({ x: 0, y: 0 });
  return {
    onMouseDown: ({ clientX, clientY }: MouseEvent) => {
      pressed.current = { x: clientX, y: clientY };
    },
    onClick: ({ clientX, clientY, detail }: MouseEvent) => {
      const { x, y } = pressed.current;
      // 点在已经选中的字上时选区还在, 所以还要看鼠标动没动; 键盘按的 detail 是 0, 没有位置
      const moved = detail > 0 && (clientX !== x || clientY !== y);
      if (moved && getSelection()?.isCollapsed === false) return;
      onClick();
    },
  };
}
