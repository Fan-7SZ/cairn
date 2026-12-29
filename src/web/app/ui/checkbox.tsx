import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { clsx } from "cn";
import { CheckIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { Unstyled } from "./props.ts";
import { Body } from "./text.tsx";

/** 勾选框的样子, 菜单里的方框也用 */
export const checkboxClass =
  "flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-input data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground dark:bg-input/30 dark:data-checked:bg-primary";

/** 画不带文字的勾选框, 要写 aria-label */
export function CheckboxBox(props: Unstyled<CheckboxPrimitive.Root.Props>) {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      {...props}
      className={clsx(
        checkboxClass,
        "outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
      )}
    >
      <CheckboxPrimitive.Indicator>
        {/* 图标缩小以后线宽照旧是 1.33px */}
        <CheckIcon className="size-3.5 stroke-[2.29px]" />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

/** 画勾选框和它的文字, 点文字也能勾 */
export function Checkbox({
  children,
  ...props
}: Unstyled<CheckboxPrimitive.Root.Props> & { children: ReactNode }) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: 勾选框自己带着 input
    <label className="flex w-fit items-center gap-2 has-data-disabled:opacity-50">
      <CheckboxBox {...props} />
      <Body as="span">{children}</Body>
    </label>
  );
}
