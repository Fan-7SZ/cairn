import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { clsx } from "cn";
import type { ReactNode } from "react";
import { popupClass } from "./popup.ts";
import type { Unstyled } from "./props.ts";

// 点了按钮在旁边弹出的小框, 里面填一样东西

/** 管小框的开和关: 只认取消和 Esc, 点外面不关也不生效, 不然填好的就丢了 */
export function Popover({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <PopoverPrimitive.Root
      modal
      open={open}
      onOpenChange={(next, details) => {
        if (next || details.reason === "escape-key" || details.reason === "close-press") {
          onOpenChange(next);
        } else {
          details.cancel();
        }
      }}
    >
      {children}
    </PopoverPrimitive.Root>
  );
}

/** 指定点哪里打开小框, 按钮从 render 给 */
export function PopoverTrigger(props: Unstyled<PopoverPrimitive.Trigger.Props>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

/** 指定点哪里关掉小框, 按钮从 render 给 */
export function PopoverClose(props: Unstyled<PopoverPrimitive.Close.Props>) {
  return <PopoverPrimitive.Close data-slot="popover-close" {...props} />;
}

/** 画小框, 要写 aria-label */
export function PopoverContent({
  "aria-label": label,
  children,
}: {
  "aria-label": string;
  children: ReactNode;
}) {
  return (
    <PopoverPrimitive.Portal>
      {/* 自带的那层没写 z-index, 盖不住页面里写了 z-1 的 */}
      <PopoverPrimitive.Backdrop className="fixed inset-0 z-50 data-closed:pointer-events-none" />
      <PopoverPrimitive.Positioner
        className="isolate z-50 outline-none"
        align="end"
        sideOffset={4}
        collisionPadding={8}
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          aria-label={label}
          className={clsx(popupClass, "w-65")}
        >
          {children}
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

/** 画小框的内容, 几块竖着排 */
export function PopoverBody({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 p-3">{children}</div>;
}

/** 画小框底部靠右的按钮 */
export function PopoverFooter({ children }: { children: ReactNode }) {
  return <div className="flex justify-end gap-2">{children}</div>;
}
