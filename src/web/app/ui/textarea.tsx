import { Field } from "@base-ui/react/field";
import { clsx } from "cn";
import type { ComponentProps } from "react";
import type { Unstyled } from "./props.ts";

/** 画多行输入框, 跟着内容变高; fill 时占满剩下的高度, 内容在里面滚 */
export function Textarea({
  fill = false,
  ...props
}: Unstyled<ComponentProps<"textarea">> & { fill?: boolean }) {
  return (
    <Field.Control
      render={<textarea data-slot="textarea" {...props} />}
      className={clsx(
        fill ? "flex-1" : "field-sizing-content",
        "block min-h-16 w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:bg-muted disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-muted dark:aria-invalid:ring-destructive/30",
      )}
    />
  );
}
