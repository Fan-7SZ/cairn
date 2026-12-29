import { clsx } from "cn";
import { type ReactNode, useEffect, useRef } from "react";
import { Link, type LinkProps } from "react-router";
import type { Unstyled } from "./props.ts";
import { Body, Caption } from "./text.tsx";

// 正文右边的本页目录

/** 画右边的一列, 正文滚动时留在原处, 太长时自己滚 */
export function Outline({ name, children }: { name: string; children: ReactNode }) {
  return (
    <aside className="w-60 shrink-0 border-l">
      <nav aria-label={name} className="sticky top-0 max-h-dvh overflow-y-auto px-5 py-7">
        <Caption tone="muted" strong>
          {name}
        </Caption>
        {children}
      </nav>
    </aside>
  );
}

/** 画一条标题, current 是正看到的一节, indented 是低一级的 */
export function OutlineLink({
  current,
  indented,
  children,
  ...props
}: Unstyled<LinkProps> & { current: boolean; indented: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (current) ref.current?.scrollIntoView({ block: "nearest" });
  }, [current]);
  return (
    <Link
      ref={ref}
      aria-current={current ? "location" : undefined}
      {...props}
      className={clsx(
        "block rounded-xs py-1 wrap-anywhere outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
        indented && "pl-3",
      )}
    >
      <Body as="span" strong={current} tone={current ? undefined : "muted"}>
        {children}
      </Body>
    </Link>
  );
}
