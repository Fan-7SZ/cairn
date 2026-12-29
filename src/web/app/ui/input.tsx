import { Input as InputPrimitive } from "@base-ui/react/input";
import type { Unstyled } from "./props.ts";

/** 画单行输入框 */
export function Input(props: Unstyled<InputPrimitive.Props>) {
  return (
    <InputPrimitive
      data-slot="input"
      {...props}
      className="h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-sm transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:bg-muted disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-muted dark:aria-invalid:ring-destructive/30"
    />
  );
}
