import { Select as SelectPrimitive } from "@base-ui/react/select";
import { clsx } from "cn";
import { CheckIcon, ChevronDownIcon } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "#core/utils/i18n.ts";
import { popupCheckClass, popupClass, popupGroupClass, popupItemClass } from "./popup.ts";
import type { Unstyled } from "./props.ts";

// 下拉选择, 展开以后和菜单一个样子

/** 管选了哪个、开和关, items 给每个值显示的文字 */
export function Select<Value>(props: SelectPrimitive.Root.Props<Value>) {
  return <SelectPrimitive.Root {...props} />;
}

/** 画收起时的框, 没选时写「未选择」 */
export function SelectTrigger(props: Unstyled<Omit<SelectPrimitive.Trigger.Props, "children">>) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      {...props}
      className="flex h-8 w-full items-center justify-between gap-2 rounded-lg border border-input bg-transparent pr-2 pl-2.5 text-sm whitespace-nowrap transition-colors outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:bg-muted disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground dark:bg-input/30 dark:disabled:bg-muted dark:aria-invalid:ring-destructive/30"
    >
      <SelectPrimitive.Value className="truncate" placeholder={t("web.select.placeholder")} />
      <SelectPrimitive.Icon
        render={<ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />}
      />
    </SelectPrimitive.Trigger>
  );
}

/** 画展开的框, 和收起时一样宽 */
export function SelectContent({ children }: { children: ReactNode }) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        className="isolate z-50 outline-none"
        sideOffset={4}
        alignItemWithTrigger={false}
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          className={clsx(popupClass, "w-(--anchor-width)")}
        >
          <SelectPrimitive.List>{children}</SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  );
}

/** 画一组选项 */
export function SelectGroup({ children }: { children: ReactNode }) {
  return (
    <SelectPrimitive.Group data-slot="select-group" className={popupGroupClass}>
      {children}
    </SelectPrimitive.Group>
  );
}

/** 画一个选项, 选中的右边打勾, icon 画在文字左边 */
export function SelectItem({
  icon,
  children,
  ...props
}: Unstyled<SelectPrimitive.Item.Props> & { icon?: ReactNode }) {
  return (
    <SelectPrimitive.Item data-slot="select-item" {...props} className={popupItemClass}>
      {icon}
      <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      <span className={popupCheckClass}>
        <SelectPrimitive.ItemIndicator>
          <CheckIcon />
        </SelectPrimitive.ItemIndicator>
      </span>
    </SelectPrimitive.Item>
  );
}
