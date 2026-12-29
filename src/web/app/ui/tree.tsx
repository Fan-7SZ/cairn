import { Collapsible } from "@base-ui/react/collapsible";
import { clsx } from "cn";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, type LinkProps } from "react-router";
import type { Unstyled } from "./props.ts";
import { Body, Caption } from "./text.tsx";

// 能收起、展开的树: 最上面一行不滚, 下面分组, 组里放一项一项

const itemClass =
  "flex shrink-0 items-center rounded-md px-2.5 outline-none focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset [&_svg]:shrink-0";

// 图标缩小以后线宽照旧是 1.33px
const arrowClass = "size-3.5 stroke-[2.29px] text-muted-foreground";

/** 画树的外框, 占满剩下的高度 */
export function Tree({ children }: { children: ReactNode }) {
  return <div className="flex min-h-0 flex-1 flex-col">{children}</div>;
}

/** 画树里会滚的一段, 下面还有内容时底边渐隐 */
export function TreeScroll({ children }: { children: ReactNode }) {
  return (
    <div className="no-scrollbar min-h-0 flex-1 scroll-fade-b scroll-fade-b-12 scroll-pb-12 overflow-y-auto">
      {children}
    </div>
  );
}

/** 画树最上面的一行, 编号和标题是一个链接 */
export function TreeRoot({
  current,
  name,
  children,
  ...props
}: Unstyled<LinkProps> & { current: boolean; name: string }) {
  return (
    <Link
      aria-current={current ? "page" : undefined}
      {...props}
      className={clsx(
        itemClass,
        "h-8 gap-2 hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent",
      )}
    >
      <Body as="span" strong>
        {name}
      </Body>
      <span className="flex min-w-0 *:truncate">
        <Body as="span" strong>
          {children}
        </Body>
      </span>
    </Link>
  );
}

/** 记住展开没有; current 是里面正打开的一项, 换了一项时展开 */
function useOpen(defaultOpen: boolean, current: string | undefined) {
  const [open, setOpen] = useState(defaultOpen || current !== undefined);
  const [shown, setShown] = useState(current);
  if (current !== shown) {
    setShown(current);
    if (current !== undefined) setOpen(true);
  }
  return [open, setOpen] as const;
}

type SectionProps = {
  defaultOpen?: boolean;
  /** 里面正打开的一项 */
  current: string | undefined;
  name: string;
  children: ReactNode;
};

/** 画收起、展开的箭头 */
function Arrow({ open }: { open: boolean }) {
  return open ? (
    <ChevronDownIcon className={arrowClass} />
  ) : (
    <ChevronRightIcon className={arrowClass} />
  );
}

/** 画一组, 标题右边写有几项 */
export function TreeGroup({
  defaultOpen = false,
  current,
  name,
  count,
  children,
}: SectionProps & { count: number }) {
  const [open, setOpen] = useOpen(defaultOpen, current);
  return (
    <Collapsible.Root open={open} onOpenChange={setOpen}>
      <Collapsible.Trigger className={clsx(itemClass, "h-8 w-full gap-1 text-muted-foreground")}>
        <Arrow open={open} />
        <Caption as="span" strong>
          {name}
        </Caption>
        <span className="ml-auto flex">
          <Caption as="span" strong>
            {count}
          </Caption>
        </span>
      </Collapsible.Trigger>
      <Collapsible.Panel>{count > 0 && <TreeNested>{children}</TreeNested>}</Collapsible.Panel>
    </Collapsible.Root>
  );
}

/** 画往里缩一层的几项, 左边有线 */
export function TreeNested({ children }: { children: ReactNode }) {
  return (
    <div className="ml-4 flex flex-col gap-1 border-l border-sidebar-border py-0.5 pl-2.5">
      {children}
    </div>
  );
}

/** 画收成一行的几项, 点了在下面展开 */
export function TreeFold({ current, name, children }: SectionProps) {
  const [open, setOpen] = useOpen(false, current);
  return (
    <Collapsible.Root className="flex flex-col gap-1" open={open} onOpenChange={setOpen}>
      <Collapsible.Trigger className={clsx(itemClass, "h-7 gap-1 hover:bg-sidebar-accent")}>
        <Arrow open={open} />
        <Body as="span">{name}</Body>
      </Collapsible.Trigger>
      <Collapsible.Panel className="flex flex-col gap-1 pl-4.5">{children}</Collapsible.Panel>
    </Collapsible.Root>
  );
}

/** 只画前几项, 点「查看全部」才画其余的 */
export function TreeMore({
  current,
  name,
  children,
}: {
  /** 藏起来的里面正打开的一项 */
  current: string | undefined;
  name: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useOpen(false, current);
  if (open) return children;
  return (
    <button
      type="button"
      className={clsx(itemClass, "h-7 gap-1 text-muted-foreground hover:text-foreground")}
      onClick={() => setOpen(true)}
    >
      <Body as="span" strong>
        {name}
      </Body>
      <ChevronDownIcon className={arrowClass} />
    </button>
  );
}

/** 画树里的一项, 图标直接写在文字前面; 正打开的一项会滚进看得见的地方 */
export function TreeItem({
  current = false,
  muted = false,
  icon,
  children,
  ...props
}: Unstyled<LinkProps> & { current?: boolean; muted?: boolean; icon?: ReactNode }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <Link
      ref={ref}
      aria-current={current ? "page" : undefined}
      {...props}
      className={clsx(
        itemClass,
        "h-7 gap-2 hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent [&_svg]:size-4 [&_svg]:text-muted-foreground",
      )}
    >
      {icon}
      <span className="flex min-w-0 *:truncate">
        <Body as="span" strong={current} tone={muted ? "muted" : undefined}>
          {children}
        </Body>
      </span>
    </Link>
  );
}

/** 画树读不出来时的说明 */
export function TreeMessage({ children }: { children: ReactNode }) {
  return (
    <div className="px-2.5 wrap-anywhere">
      <Body tone="muted">{children}</Body>
    </div>
  );
}
