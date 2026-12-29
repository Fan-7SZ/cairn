import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";
import type { ReactNode } from "react";
import type { Unstyled } from "./props.ts";
import { Caption } from "./text.tsx";

// 停上去出现的提示说明

/** 管提示的开和关 */
export function Tooltip(props: TooltipPrimitive.Root.Props) {
  // 提示会盖住旁边的行, 接住鼠标的话那一行就点不到
  return <TooltipPrimitive.Root disableHoverablePopup {...props} />;
}

/** 指定停在哪里出提示, 默认马上出 */
export function TooltipTrigger(props: Unstyled<TooltipPrimitive.Trigger.Props>) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" delay={0} {...props} />;
}

/** 画提示的框和箭头, 默认在上面 */
export function TooltipContent({
  side = "top",
  children,
}: {
  side?: "top" | "bottom" | "left" | "right";
  children: ReactNode;
}) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner className="isolate z-50" side={side} sideOffset={6}>
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className="w-fit max-w-xs origin-(--transform-origin) rounded-md bg-foreground px-3 py-1.5 text-background data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
        >
          <Caption>{children}</Caption>
          <TooltipPrimitive.Arrow className="data-[side=bottom]:-top-1.25 data-[side=bottom]:rotate-180 data-[side=left]:-right-1.75 data-[side=left]:-rotate-90 data-[side=right]:-left-1.75 data-[side=right]:rotate-90 data-[side=top]:-bottom-1.25">
            <svg aria-hidden="true" width="10" height="6" className="block fill-foreground">
              <path d="M0 0H10L5 6Z" />
            </svg>
          </TooltipPrimitive.Arrow>
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}
