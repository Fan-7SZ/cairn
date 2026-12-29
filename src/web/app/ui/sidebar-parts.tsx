import { clsx, cn } from "cn";
import { ArrowUpRightIcon, ChevronsUpDownIcon } from "lucide-react";
import { type ComponentProps, createContext, type ReactNode, useContext, useEffect } from "react";
import { Link, type LinkProps, useLocation } from "react-router";
import { t } from "#core/utils/i18n.ts";
import { buttonVariants } from "./button.tsx";
import type { Unstyled } from "./props.ts";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuBadge,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from "./sidebar.tsx";
import { Body, Caption } from "./text.tsx";

// 项目侧栏的几块: SidebarTop 不滚, SidebarMain 放入口和一棵 Tree, 放不下时只有树滚, 最底部是 SidebarBottom

/** 画侧栏的外框; 浮在页面上面时, 换了一页、窗口变宽就关掉 */
export function SidebarFrame({ children }: { children: ReactNode }) {
  const { key } = useLocation();
  const { isMobile, setOpenMobile } = useSidebar();
  // biome-ignore lint/correctness/useExhaustiveDependencies: 换了一页、窗口变宽变窄就关掉
  useEffect(() => setOpenMobile(false), [key, isMobile, setOpenMobile]);
  return (
    <aside className="contents">
      <Sidebar className="border-sidebar-border bg-sidebar">{children}</Sidebar>
    </aside>
  );
}

/** 画最上面不滚的一段 */
export function SidebarTop({ children }: { children: ReactNode }) {
  return <SidebarHeader className="gap-3 p-3 pb-0">{children}</SidebarHeader>;
}

/** 画最上面一行: 左边 logo, 右边放按钮 */
export function SidebarBrand({ logo, children }: { logo: ReactNode; children: ReactNode }) {
  return (
    <div className="flex h-8 items-center gap-2 pt-1 pl-2.5 [&>svg]:h-4.5 [&>svg]:shrink-0">
      {logo}
      <span className="ml-auto flex">{children}</span>
    </div>
  );
}

/** 画收起侧栏的按钮 */
export function CollapseButton() {
  return <SidebarTrigger aria-label={t("web.sidebar.collapse")} />;
}

/** 画点开菜单的卡片, 里面放 SidebarCardText */
export function SidebarCard({ children, ...props }: Unstyled<ComponentProps<"button">>) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        buttonVariants({ variant: "outline", size: "default" }),
        "h-14 w-full justify-between gap-2 rounded-[12px] text-left shadow-sm",
      )}
    >
      {children}
      <ChevronsUpDownIcon className="text-muted-foreground" />
    </button>
  );
}

/** 画卡片里的两行字, 第二行没有时空着 */
export function SidebarCardText({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <span className="flex min-h-9.5 min-w-0 flex-col gap-0.5 *:truncate">
      <Body as="span" strong>
        {title}
      </Body>
      <Caption as="span" tone="muted">
        {children}
      </Caption>
    </span>
  );
}

/** 把搜索框和右边的按钮排成一行 */
export function SidebarActions({ children }: { children: ReactNode }) {
  return <div className="flex gap-2">{children}</div>;
}

/** 画中间占满剩下高度的一段 */
export function SidebarMain({ children }: { children: ReactNode }) {
  return <SidebarContent className="gap-3 p-3 *:shrink-0">{children}</SidebarContent>;
}

/** 画一组入口, 第二组起离上面远一点 */
export function SidebarNav({ children }: { children: ReactNode }) {
  return (
    <nav className="[nav+&]:pt-1">
      <SidebarMenu>{children}</SidebarMenu>
    </nav>
  );
}

/** 画一个入口, current 是正打开的那一页, 给 dot 时名称后面有个圆点, 读屏读 dot, count 写在右边 */
export function SidebarNavItem({
  current,
  dot,
  count,
  children,
  ...props
}: Unstyled<LinkProps> & { current: boolean; dot?: string; count?: number }) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        isActive={current}
        render={<Link aria-current={current ? "page" : undefined} {...props} />}
        className="px-2.5 ring-ring/50 hover:text-sidebar-foreground active:text-sidebar-foreground data-active:text-sidebar-foreground"
      >
        <Body as="span" strong={current}>
          {children}
        </Body>
        {dot && <span role="img" aria-label={dot} className="size-2 rounded-full bg-primary" />}
      </SidebarMenuButton>
      {count !== undefined && (
        <SidebarMenuBadge className="right-2.5 min-w-0 px-0 normal-nums peer-data-active/menu-button:text-sidebar-foreground">
          <Caption as="span" strong tone={current ? undefined : "muted"}>
            {count}
          </Caption>
        </SidebarMenuBadge>
      )}
    </SidebarMenuItem>
  );
}

/** 画入口和树中间的线 */
export function SidebarDivider() {
  return <SidebarSeparator className="mx-2.5 data-horizontal:w-auto" />;
}

/** 画最底部的一行, 上面有一条线 */
export function SidebarBottom({ children }: { children: ReactNode }) {
  return (
    <SidebarFooter className="gap-3 p-3 pt-0">
      <SidebarDivider />
      <div className="flex items-center gap-1">{children}</div>
    </SidebarFooter>
  );
}

/** 画另开标签页的入口, 占满这一行剩下的宽度, 右边有斜向上的箭头 */
export function SidebarNewTabItem({ children, ...props }: Unstyled<LinkProps>) {
  return (
    <Link
      target="_blank"
      {...props}
      className="flex h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2.5 outline-none hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <Body as="span">{children}</Body>
      <ArrowUpRightIcon className="ml-auto size-4 text-muted-foreground" />
    </Link>
  );
}

/** 决定里面的页头要不要带展开侧栏的按钮, 侧栏旁边的正文才带 */
export const ExpandButtonContext = createContext(false);

/** 取按钮占多高: 和旁边文字的第一行一样高, 折成几行时按钮还在第一行 */
function lineClass(line: "title" | "text") {
  switch (line) {
    case "title":
      return "h-8";
    case "text":
      return "h-5";
  }
}

function ExpandButtonBox({ line }: { line: "title" | "text" }) {
  const { open } = useSidebar();
  return (
    // 窗口窄时侧栏总是收着, 用样式判断, 服务端画的第一眼就是对的
    <span className={clsx("flex shrink-0 items-center", lineClass(line), open && "md:hidden")}>
      <SidebarTrigger aria-label={t("web.sidebar.expand")} />
    </span>
  );
}

/** 画页面左上角展开侧栏的按钮, 侧栏展开着时看不到; line 是旁边第一行字的大小 */
export function ExpandButton({ line }: { line: "title" | "text" }) {
  return useContext(ExpandButtonContext) && <ExpandButtonBox line={line} />;
}
