import { Button as ButtonPrimitive } from "@base-ui/react/button";
import { cva } from "class-variance-authority";
import { ChevronDownIcon, ChevronUpIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import type { Unstyled } from "./props.ts";
import { Body } from "./text.tsx";

// 按钮、图标按钮, 和长得一样的链接

/** 拼按钮的类名, 别人画的按钮要长成这样时用 */
export const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center border font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "border-transparent bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border bg-background hover:bg-muted aria-expanded:bg-muted dark:border-input dark:bg-input/30 dark:hover:bg-muted dark:focus-visible:border-ring dark:aria-expanded:bg-muted",
        ghost:
          "border-transparent hover:bg-muted aria-expanded:bg-muted aria-[current=page]:bg-muted",
        destructive:
          "border-transparent bg-destructive/10 text-destructive hover:bg-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30",
        link: "border-transparent text-muted-foreground hover:text-foreground",
      },
      size: {
        default: "h-8 gap-1.5 rounded-lg px-2.5 text-sm [&_svg]:size-4",
        // 图标缩小以后线宽照旧是 1.33px
        sm: "h-7 gap-1 rounded-md px-2.5 text-[0.8rem] leading-5 [&_svg]:size-3.5 [&_svg]:stroke-[2.29px]",
        icon: "size-8 rounded-lg [&_svg]:size-4",
        "icon-sm": "size-7 rounded-md [&_svg]:size-3.5 [&_svg]:stroke-[2.29px]",
      },
    },
  },
);

type ButtonStyle =
  | { variant?: "default" | "outline"; size?: "default" | "sm" }
  | { variant: "destructive" | "link"; size?: "default" };

/** 画按钮, 图标直接写在文字前面或后面 */
export function Button({
  variant = "default",
  size = "default",
  ...props
}: Unstyled<ButtonPrimitive.Props> & ButtonStyle) {
  return (
    <ButtonPrimitive data-slot="button" {...props} className={buttonVariants({ variant, size })} />
  );
}

type IconButtonProps = Unstyled<ButtonPrimitive.Props> & {
  variant: "outline" | "ghost";
  "aria-label": string;
};

/** 画只有图标的按钮: 描边的大一号, 没有底的小一号 */
export function IconButton({ variant, ...props }: IconButtonProps) {
  const size = variant === "outline" ? "icon" : "icon-sm";
  return (
    <ButtonPrimitive data-slot="button" {...props} className={buttonVariants({ variant, size })} />
  );
}

/** 画长得像按钮的链接 */
export function LinkButton({
  variant = "default",
  size = "default",
  ...props
}: Unstyled<LinkProps> & ButtonStyle) {
  return <Link data-slot="button" {...props} className={buttonVariants({ variant, size })} />;
}

/** 画长得像图标按钮的链接, current 是正打开的那一页, 去别的网站时不给 */
export function LinkIconButton({
  variant,
  current,
  ...props
}: Unstyled<LinkProps> & {
  variant: "outline" | "ghost";
  current?: boolean;
  "aria-label": string;
}) {
  const size = variant === "outline" ? "icon" : "icon-sm";
  return (
    <Link
      data-slot="button"
      aria-current={current ? "page" : undefined}
      {...props}
      className={buttonVariants({ variant, size })}
    />
  );
}

/** 画展开、收起用的灰色文字按钮 */
export function FoldButton({
  open,
  onClick,
  children,
}: {
  open: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const Icon = open ? ChevronUpIcon : ChevronDownIcon;
  return (
    <button
      type="button"
      aria-expanded={open}
      className="flex items-center gap-1 rounded-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
      onClick={onClick}
    >
      <Body as="span" strong>
        {children}
      </Body>
      <Icon className="size-3.5 stroke-[2.29px]" />
    </button>
  );
}
