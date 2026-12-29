import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import type { ReactNode } from "react";
import { Body } from "./text.tsx";

// 几段连在一起的按钮, 只能选中一段

/** 画外框, 里面放 ToggleGroupItem; label 是读屏时念的名称 */
export function ToggleGroup({
  label,
  value,
  onValueChange,
  children,
}: {
  label: string;
  value: string;
  onValueChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <ToggleGroupPrimitive
      data-slot="toggle-group"
      aria-label={label}
      value={[value]}
      // 再点一次选中的那段会给空的, 还是选着它
      onValueChange={([next]) => next !== undefined && onValueChange(next)}
      className="flex h-8 w-fit rounded-lg border border-input dark:bg-input/30"
    >
      {children}
    </ToggleGroupPrimitive>
  );
}

/** 画其中一段 */
export function ToggleGroupItem({ value, children }: { value: string; children: ReactNode }) {
  return (
    <Toggle
      data-slot="toggle-group-item"
      value={value}
      className="relative flex items-center px-3 text-muted-foreground outline-none select-none not-first:border-l not-first:border-input first:rounded-l-[calc(var(--radius-lg)-1px)] last:rounded-r-[calc(var(--radius-lg)-1px)] hover:text-foreground focus-visible:z-1 focus-visible:ring-3 focus-visible:ring-ring/50 data-pressed:bg-muted data-pressed:text-foreground"
    >
      <Body as="span" strong>
        {children}
      </Body>
    </Toggle>
  );
}
