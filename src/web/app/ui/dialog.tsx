import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { clsx } from "cn";
import { XIcon } from "lucide-react";
import { type ReactNode, useId } from "react";
import { t } from "#core/utils/i18n.ts";
import { IconButton } from "./button.tsx";
import type { Unstyled } from "./props.ts";
import { Body, Title } from "./text.tsx";

// 弹框的外壳: DialogContent 里依次放标题、内容、底部按钮

/** 管弹框的开和关 */
export function Dialog(props: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root {...props} />;
}

/** 指定点哪里打开弹框, 按钮从 render 给 */
export function DialogTrigger(props: Unstyled<DialogPrimitive.Trigger.Props>) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

/** 指定点哪里关掉弹框, 按钮从 render 给 */
export function DialogClose(props: Unstyled<DialogPrimitive.Close.Props>) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

/** 描述弹框的四档宽 */
export type DialogSize = "small" | "medium" | "large" | "xlarge";

/** 取弹框多宽 */
function sizeClass(size: DialogSize) {
  switch (size) {
    case "small":
      return "w-96";
    case "medium":
      return "w-106";
    case "large":
      return "w-112";
    case "xlarge":
      return "w-128";
  }
}

/** 画遮罩、框和右上角的叉, 默认是最窄的一档 */
export function DialogContent({
  size = "small",
  children,
  ...props
}: Unstyled<DialogPrimitive.Popup.Props> & { size?: DialogSize }) {
  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Backdrop className="fixed inset-0 z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0" />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        {...props}
        className={clsx(
          "fixed top-1/2 left-1/2 z-50 max-h-[calc(100%-2rem)] max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl bg-popover text-popover-foreground ring-1 ring-foreground/10 duration-100 outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95",
          sizeClass(size),
        )}
      >
        {children}
        {/* 放在最后: 打开时焦点落在内容里, 不落在叉上 */}
        <div className="absolute top-2 right-2">
          <DialogClose
            render={
              <IconButton variant="ghost" aria-label={t("web.dialog.close")}>
                <XIcon />
              </IconButton>
            }
          />
        </div>
      </DialogPrimitive.Popup>
    </DialogPrimitive.Portal>
  );
}

/** 画弹框的标题, detail 是下面的灰字 */
export function DialogTitle({ detail, children }: { detail?: string; children: ReactNode }) {
  return (
    <div className="pt-4 pr-10 pl-4 wrap-anywhere">
      <DialogPrimitive.Title
        data-slot="dialog-title"
        render={
          <Title as="h2" size="small">
            {children}
          </Title>
        }
      />
      {detail && (
        <div className="mt-1">
          <DialogDescription>{detail}</DialogDescription>
        </div>
      )}
    </div>
  );
}

/** 画弹框的内容, 几块竖着排 */
export function DialogBody({ children }: { children: ReactNode }) {
  return (
    <div data-slot="dialog-body" className="flex flex-col gap-4 p-4 wrap-anywhere">
      {children}
    </div>
  );
}

/** 画弹框里可能很长的几块, 太长时只滚这一段, 提醒和按钮一直看得到 */
export function DialogScroll({ children }: { children: ReactNode }) {
  return (
    <div className="flex max-h-[50vh] flex-col gap-4 overflow-y-auto *:shrink-0">{children}</div>
  );
}

/** 画弹框里挨着的一组: 小标题或者提醒, 和它说的列表 */
export function DialogGroup({ label, children }: { label?: ReactNode; children: ReactNode }) {
  const labelId = useId();
  return (
    // biome-ignore lint/a11y/useSemanticElements: 里面没有要填的, 不是 fieldset
    <div
      role="group"
      data-slot="dialog-group"
      aria-labelledby={label ? labelId : undefined}
      className="flex flex-col gap-2"
    >
      {label && (
        <Body id={labelId} strong>
          {label}
        </Body>
      )}
      {children}
    </div>
  );
}

/** 画弹框里的几条信息, 名称一样宽, 里面放 DialogFact */
export function DialogFacts({ children }: { children: ReactNode }) {
  return (
    <dl
      data-slot="dialog-facts"
      className="grid grid-cols-[minmax(3.5rem,max-content)_minmax(0,1fr)] gap-x-3 gap-y-1.5"
    >
      {children}
    </dl>
  );
}

/** 画弹框里的一条信息, note 是值后面的灰字 */
export function DialogFact({
  name,
  note,
  children,
}: {
  name: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <>
      <Body as="dt" tone="muted">
        {name}
      </Body>
      <Body as="dd">
        {children}
        {note && (
          <Body as="span" tone="muted">
            {note}
          </Body>
        )}
      </Body>
    </>
  );
}

/** 画弹框里的一句说明 */
export function DialogDescription({ children }: { children: ReactNode }) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      render={<Body tone="muted">{children}</Body>}
    />
  );
}

/** 画弹框里引用的一段内容, 换行照原样 */
export function DialogQuote({ children }: { children: ReactNode }) {
  return (
    <div data-slot="dialog-quote" className="whitespace-pre-wrap wrap-anywhere">
      <Body>{children}</Body>
    </div>
  );
}

/** 画弹框底部的一排按钮 */
export function DialogFooter({ children }: { children: ReactNode }) {
  return (
    <div
      data-slot="dialog-footer"
      // 下面也空出边框的 1px, 按钮才在正中
      className="flex h-16 items-center justify-end gap-2 border-t bg-muted/50 px-4 pb-px"
    >
      {children}
    </div>
  );
}
