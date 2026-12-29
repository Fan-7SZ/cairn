import { ChevronRightIcon } from "lucide-react";
import { Children, isValidElement, type ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
} from "./breadcrumb.tsx";
import { LockHint } from "./lock-hint.tsx";
import type { Unstyled } from "./props.ts";
import { ExpandButton } from "./sidebar-parts.tsx";
import { Body, Title } from "./text.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

// 页头: 上面一行左边是编号、右边是按钮, 下面是标题; 展开侧栏的按钮在第一行的最左边

/** 画页头的外框 */
export function PageHeader({ children }: { children: ReactNode }) {
  const [first, ...rest] = Children.toArray(children);
  const hasBar = isValidElement(first) && first.type === PageHeaderBar;
  return (
    <header className="flex flex-col gap-3">
      {hasBar ? (
        first
      ) : (
        <div className="flex items-start gap-2">
          <ExpandButton line="title" />
          <div className="min-w-0 flex-1">{first}</div>
        </div>
      )}
      {rest}
    </header>
  );
}

/** 画页头上面的一行, 按钮放不下时整组换到编号、路径下面; 带着按钮不能点的原因时编号和第一行按钮对齐 */
export function PageHeaderBar({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-2 has-data-[slot=page-header-reason]:items-start">
      {children}
    </div>
  );
}

/** 画两级之间的箭头 */
function PageHeaderArrow() {
  return <ChevronRightIcon className="size-3.5 shrink-0 stroke-[2.29px] text-muted-foreground" />;
}

/** 画几级路径里的列表 */
function PageHeaderLevels({ children }: { children: ReactNode }) {
  // contents 让每一级直接排在外框里, 和列表后面的东西一起折行
  return <BreadcrumbList className="contents">{children}</BreadcrumbList>;
}

/** 画正打开的是哪一个, 它属于别的东西时 parent 放 PageHeaderParent */
export function PageHeaderId({ parent, children }: { parent?: ReactNode; children: ReactNode }) {
  if (!parent) {
    return (
      <div className="flex min-h-8 shrink-0 items-center gap-2">
        <ExpandButton line="text" />
        <Body as="span" tone="muted">
          {children}
        </Body>
      </div>
    );
  }
  return (
    <div className="flex min-h-8 shrink-0 items-center gap-2">
      <ExpandButton line="text" />
      <Breadcrumb className="flex items-center gap-2">
        <PageHeaderLevels>
          {parent}
          <PageHeaderStep current>{children}</PageHeaderStep>
        </PageHeaderLevels>
      </Breadcrumb>
    </div>
  );
}

/** 画它属于谁, 点了打开 */
export function PageHeaderParent({ children, ...props }: Unstyled<LinkProps>) {
  return (
    <BreadcrumbItem className="shrink-0">
      <BreadcrumbLink
        render={<Link {...props} />}
        className="flex rounded-xs text-muted-foreground outline-none transition-none focus-visible:ring-2 focus-visible:ring-ring/50"
      >
        <Body as="span">{children}</Body>
      </BreadcrumbLink>
    </BreadcrumbItem>
  );
}

/** 画正打开的是哪一份文件, 放不下时省略, 停上去、键盘移上去都出现完整路径; parent 放 PageHeaderParent */
export function PageHeaderFile({
  parent,
  path,
  children,
}: {
  parent: ReactNode;
  path: string;
  children: ReactNode;
}) {
  return (
    // 占满剩下的宽度, 名字再长也不把按钮挤到下一行
    <div className="flex min-w-0 flex-1 items-center gap-2">
      <ExpandButton line="text" />
      <Breadcrumb className="flex min-w-0 flex-1 items-center gap-2">
        <PageHeaderLevels>
          {parent}
          <BreadcrumbItem className="min-w-0 gap-2">
            <PageHeaderArrow />
            <Tooltip>
              <TooltipTrigger
                closeOnClick={false}
                render={
                  // 不用 BreadcrumbPage: 它念成链接, 这里是能停上去的按钮
                  <button
                    type="button"
                    aria-current="page"
                    className="flex min-w-0 cursor-default rounded-xs text-foreground outline-none *:truncate focus-visible:ring-2 focus-visible:ring-ring/50"
                  >
                    <Body as="span">{children}</Body>
                  </button>
                }
              />
              <TooltipContent side="bottom">{path}</TooltipContent>
            </Tooltip>
          </BreadcrumbItem>
        </PageHeaderLevels>
      </Breadcrumb>
    </div>
  );
}

/** 画一级一级到正打开的这一个, 第一级放 PageHeaderParent, 后面的放 PageHeaderStep, 其他的排在几级后面; 一整行还放不下时折行 */
export function PageHeaderPath({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  const isLevel = (item: ReactNode) =>
    isValidElement(item) && (item.type === PageHeaderParent || item.type === PageHeaderStep);
  return (
    <div className="flex min-w-0 flex-auto items-start gap-2">
      <ExpandButton line="text" />
      <Breadcrumb className="flex min-w-0 flex-auto flex-wrap items-center gap-x-2">
        <PageHeaderLevels>{items.filter(isLevel)}</PageHeaderLevels>
        {items.filter((item) => !isLevel(item))}
      </Breadcrumb>
    </div>
  );
}

/** 画下一级, 前面带箭头; 正打开的写 current */
export function PageHeaderStep({
  current = false,
  children,
}: {
  current?: boolean;
  children: ReactNode;
}) {
  const text = <Body as="span">{children}</Body>;
  return (
    // 箭头不用 BreadcrumbSeparator: 它自己占一项, 折行时会和后面的字分开
    <BreadcrumbItem className="min-w-0 gap-2 wrap-anywhere">
      <PageHeaderArrow />
      {current ? <BreadcrumbPage>{text}</BreadcrumbPage> : text}
    </BreadcrumbItem>
  );
}

/** 画上面一行下面的说明 */
export function PageHeaderNote({ children }: { children: ReactNode }) {
  return (
    <div className="-mt-2 wrap-anywhere">
      <Body tone="muted">{children}</Body>
    </div>
  );
}

/** 画靠右的一段: 按钮, 和按钮不能点的原因; 一行放不下所有按钮时折行, 按钮挤得原因不到 12 个字宽时, 原因换到按钮下面 */
export function PageHeaderActions({ children }: { children: ReactNode }) {
  const items = Children.toArray(children);
  const isReason = (item: ReactNode) => isValidElement(item) && item.type === PageHeaderReason;
  return (
    // 几行从下往上排: 原因写在按钮前面, 换行后在下面
    <div className="ml-auto flex min-w-0 flex-wrap-reverse items-end justify-end gap-x-3 has-data-[slot=page-header-reason]:grow">
      {items.filter(isReason)}
      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2">
        {items.filter((item) => !isReason(item))}
      </div>
    </div>
  );
}

/** 画按钮不能点的原因, 第一行和按钮对齐 */
export function PageHeaderReason({ children }: { children: ReactNode }) {
  return (
    // w-0 和 -ml-3 让它和间隔都不算进按钮放不放得下, 占多宽由 basis 和 grow 定; 里面的 pl-3 补回 -ml-3
    <div
      data-slot="page-header-reason"
      className="-ml-3 w-0 max-w-max grow basis-45 pt-1.5 text-right wrap-anywhere"
    >
      <div className="pl-3">
        <Body tone="muted">{children}</Body>
      </div>
    </div>
  );
}

/** 画标题, 放不下时折行; size 用 medium 的是两栏里右边一栏的, note 是后面的灰字, lock 是不能改的原因, 锁跟在最后 */
export function PageHeaderTitle({
  size = "large",
  note,
  lock,
  children,
}: {
  size?: "large" | "medium";
  note?: string;
  lock?: string;
  children: ReactNode;
}) {
  return (
    <div className="wrap-anywhere *:inline">
      <Title size={size}>{children}</Title>
      {note && (
        <span className="ml-3">
          <Body as="span" tone="muted">
            {note}
          </Body>
        </span>
      )}
      {lock && (
        // U+2060 让锁和最后一个字折在同一行
        <span className="ml-2 whitespace-nowrap">
          {"\u2060"}
          <LockHint reason={lock} />
        </span>
      )}
    </div>
  );
}
