import { Menu } from "@base-ui/react/menu";
import { clsx, cn } from "cn";
import { CheckIcon } from "lucide-react";
import { Children, type ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { checkboxClass } from "./checkbox.tsx";
import {
  popupCheckClass,
  popupClass,
  popupGroupClass,
  popupItemClass,
  popupLabelClass,
} from "./popup.ts";
import type { Unstyled } from "./props.ts";
import { Caption } from "./text.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

// 点开的菜单: 每一项都放在分组里, 分组之间自动画线

/** 管菜单的开和关 */
export function DropdownMenu(props: Menu.Root.Props) {
  return <Menu.Root {...props} />;
}

/** 指定点哪里打开菜单, 按钮从 render 给 */
export function DropdownMenuTrigger(props: Unstyled<Menu.Trigger.Props>) {
  return <Menu.Trigger data-slot="dropdown-menu-trigger" {...props} />;
}

type MenuSize = "small" | "medium" | "large" | "xlarge";

/** 取菜单最窄多宽, 内容更宽时跟着撑开 */
function sizeClass(size: MenuSize) {
  switch (size) {
    case "small":
      return "min-w-34";
    case "medium":
      return "min-w-40";
    case "large":
      return "min-w-42";
    case "xlarge":
      return "min-w-64";
  }
}

/** 画菜单的外框, 默认是最窄的一档 */
export function DropdownMenuContent({
  size = "small",
  align = "start",
  children,
}: {
  size?: MenuSize;
  align?: Menu.Positioner.Props["align"];
  children: ReactNode;
}) {
  return (
    <Menu.Portal>
      <Menu.Positioner className="isolate z-50 outline-none" align={align} sideOffset={4}>
        <Menu.Popup
          data-slot="dropdown-menu-content"
          className={clsx(popupClass, "flex w-max flex-col", sizeClass(size))}
        >
          {children}
        </Menu.Popup>
      </Menu.Positioner>
    </Menu.Portal>
  );
}

/** 画菜单里的一组 */
export function DropdownMenuGroup({ children }: { children: ReactNode }) {
  return (
    <Menu.Group data-slot="dropdown-menu-group" className={popupGroupClass}>
      {children}
    </Menu.Group>
  );
}

/** 画项数不定的一组, 多了只有它自己滚动, 标题和别的组一直看得见 */
export function DropdownMenuScrollGroup({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  // 屏幕矮时缩到还看得见两项多; 本来就只有一两项的不撑高
  const shrinks = Children.toArray(children).length > 2;
  return (
    <Menu.Group
      data-slot="dropdown-menu-group"
      className={clsx(popupGroupClass, "flex flex-col", shrinks && "min-h-26")}
    >
      <DropdownMenuLabel>{label}</DropdownMenuLabel>
      <div className="max-h-52.5 overflow-y-auto">{children}</div>
    </Menu.Group>
  );
}

/** 画一项里的文字, 太长时省略 */
export function DropdownMenuText({ children }: { children: string }) {
  return <span className="max-w-80 truncate">{children}</span>;
}

/** 画一组的标题 */
export function DropdownMenuLabel({ children }: { children: ReactNode }) {
  return (
    <Menu.GroupLabel data-slot="dropdown-menu-label" className={popupLabelClass}>
      <Caption as="span" strong>
        {children}
      </Caption>
    </Menu.GroupLabel>
  );
}

type MenuItemVariant = "default" | "destructive";

/** 画点不了的一项, 下面一行小字写原因 */
function BlockedItem({ reason, children }: { reason: string; children: ReactNode }) {
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      disabled
      className={cn(
        popupItemClass,
        // 只有名称变淡, 原因要看得清
        "flex-col items-start gap-0 data-disabled:opacity-100",
        // 名称前面有图标时, 原因和名称对齐
        "has-[svg]:*:last:pl-5.5",
      )}
    >
      {/* 红色的一项点不了时也是灰的 */}
      <span className="flex items-center gap-1.5 opacity-50">{children}</span>
      <Caption as="span" tone="muted">
        {reason}
      </Caption>
    </Menu.Item>
  );
}

/** 画菜单里的一项, 图标直接写在文字前面; 给了 reason 就点不了, 原因写在下面 */
export function DropdownMenuItem({
  variant = "default",
  reason,
  ...props
}: Unstyled<Menu.Item.Props> & { variant?: MenuItemVariant; reason?: string }) {
  if (reason !== undefined) {
    return <BlockedItem reason={reason}>{props.children}</BlockedItem>;
  }
  return (
    <Menu.Item
      data-slot="dropdown-menu-item"
      {...props}
      className={clsx(
        popupItemClass,
        variant === "destructive" &&
          "text-destructive focus:bg-destructive/10 dark:focus:bg-destructive/20",
      )}
    />
  );
}

/** 画能打勾的一项, 一组里能勾几个 */
export function DropdownMenuCheckboxItem({
  children,
  ...props
}: Unstyled<Menu.CheckboxItem.Props>) {
  return (
    <Menu.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      {...props}
      className={popupItemClass}
    >
      {children}
      <span className={popupCheckClass}>
        <Menu.CheckboxItemIndicator>
          <CheckIcon />
        </Menu.CheckboxItemIndicator>
      </span>
    </Menu.CheckboxItem>
  );
}

/** 把一项和它右边的链接排成一行, 里面放 DropdownMenuBoxItem 和 DropdownMenuLink */
export function DropdownMenuRow({ children }: { children: ReactNode }) {
  return <div className="flex">{children}</div>;
}

/** 画左边是方框的一项, 占满这一行剩下的宽 */
export function DropdownMenuBoxItem({ children, ...props }: Unstyled<Menu.CheckboxItem.Props>) {
  return (
    <Menu.CheckboxItem
      data-slot="dropdown-menu-checkbox-item"
      {...props}
      className={cn(popupItemClass, "flex-1 gap-2")}
    >
      <Menu.CheckboxItemIndicator
        keepMounted
        className={clsx(checkboxClass, "data-unchecked:*:hidden")}
      >
        {/* 图标缩小以后线宽照旧是 1.33px */}
        <CheckIcon className="size-3.5! stroke-[2.29px]" />
      </Menu.CheckboxItemIndicator>
      {children}
    </Menu.CheckboxItem>
  );
}

/** 画一项右边的灰色链接, 点了菜单就关 */
export function DropdownMenuLink(props: Unstyled<LinkProps>) {
  return (
    <Menu.LinkItem
      data-slot="dropdown-menu-link"
      closeOnClick
      render={<Link {...props} />}
      className={cn(
        popupItemClass,
        "text-[0.8rem] leading-5 font-medium text-muted-foreground focus:text-foreground",
      )}
    />
  );
}

/** 画只能勾一个的一组, 里面放 DropdownMenuRadioItem */
export function DropdownMenuRadioGroup(props: Unstyled<Menu.RadioGroup.Props>) {
  return (
    <Menu.RadioGroup data-slot="dropdown-menu-radio-group" {...props} className={popupGroupClass} />
  );
}

/** 画只能勾一个的一组里的一项; 给了 reason 就选不了, 停上去、键盘移上去出现原因 */
export function DropdownMenuRadioItem({
  reason,
  children,
  ...props
}: Omit<Unstyled<Menu.RadioItem.Props>, "disabled"> & { reason?: string }) {
  const blocked = reason !== undefined;
  return (
    <Tooltip disabled={!blocked}>
      <TooltipTrigger
        closeOnClick={false}
        aria-description={reason}
        render={
          <Menu.RadioItem
            data-slot="dropdown-menu-radio-item"
            {...props}
            disabled={blocked}
            // 选不了的也要收得到鼠标, 才看得到原因
            className={cn(popupItemClass, "data-disabled:pointer-events-auto")}
          />
        }
      >
        {children}
        <span className={popupCheckClass}>
          <Menu.RadioItemIndicator>
            <CheckIcon />
          </Menu.RadioItemIndicator>
        </span>
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}
