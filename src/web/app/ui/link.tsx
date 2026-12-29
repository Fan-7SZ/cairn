import { clsx } from "cn";
import { Link, type LinkProps } from "react-router";
import type { Unstyled } from "./props.ts";
import { Body } from "./text.tsx";

// 文字链接

const linkClass = "outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

/** 画单独放着的链接 */
export function TextLink({ children, ...props }: Unstyled<LinkProps>) {
  return (
    <Link
      {...props}
      className={clsx(linkClass, "inline-flex shrink-0 border-b border-foreground pb-px")}
    >
      <Body as="span" strong>
        {children}
      </Body>
    </Link>
  );
}

/** 画写在一句话中间的链接 */
export function InlineLink({ children, ...props }: Unstyled<LinkProps>) {
  return (
    <Link {...props} className={clsx(linkClass, "rounded-xs underline")}>
      <Body as="span" strong>
        {children}
      </Body>
    </Link>
  );
}
