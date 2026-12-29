import { Field } from "@base-ui/react/field";
import { Radio } from "@base-ui/react/radio";
import { RadioGroup as RadioGroupPrimitive } from "@base-ui/react/radio-group";
import { clsx } from "cn";
import type { ReactNode } from "react";
import type { Unstyled } from "./props.ts";
import { Body } from "./text.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

// 单选

/** 画一组单选, 默认竖着排 */
export function RadioGroup<Value>({
  orientation = "vertical",
  ...props
}: Unstyled<RadioGroupPrimitive.Props<Value>> & { orientation?: "vertical" | "horizontal" }) {
  return (
    <RadioGroupPrimitive
      data-slot="radio-group"
      {...props}
      className={
        orientation === "vertical" ? "flex flex-col gap-3" : "flex flex-wrap gap-x-6 gap-y-3"
      }
    />
  );
}

/** 画单选的圆圈 */
function RadioCircle<Value>(props: Unstyled<Radio.Root.Props<Value>>) {
  return (
    <Radio.Root
      {...props}
      className="flex size-4 shrink-0 items-center justify-center rounded-full border border-input outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:border-primary data-checked:bg-primary dark:bg-input/30 dark:data-checked:bg-primary"
    >
      <Radio.Indicator className="size-2 rounded-full bg-primary-foreground" />
    </Radio.Root>
  );
}

/** 描述单选的一项, 给了 reason 就选不了 */
type RadioOptionProps<Value> = { value: Value; reason?: string; children: ReactNode };

/** 画圆圈和后面的内容, 点哪里都能选; 选不了的停上去、键盘移上去出现原因 */
function RadioOption<Value>({
  slot,
  className,
  value,
  reason,
  children,
}: RadioOptionProps<Value> & { slot: string; className: string }) {
  const blocked = reason !== undefined;
  return (
    <Tooltip disabled={!blocked}>
      <TooltipTrigger
        closeOnClick={false}
        render={
          // 单独套一层 Field, 不然放在字段里时每一项都叫字段的标签, 点字段的标签还会选中一项
          <Field.Root
            data-slot={slot}
            // biome-ignore lint/a11y/noLabelWithoutControl: 单选自己带着 input
            render={<label />}
            className={clsx("flex items-center", className, blocked && "opacity-50")}
          />
        }
      >
        {/* 用 readOnly 不用 disabled: 方向键会跳过 disabled 的, 键盘就看不到原因 */}
        <RadioCircle value={value} readOnly={blocked} aria-description={reason} />
        {children}
      </TooltipTrigger>
      <TooltipContent>{reason}</TooltipContent>
    </Tooltip>
  );
}

/** 画单选里的一项, 点文字也能选; hint 是后面的灰字, 给了 reason 就选不了, 停上去、键盘移上去出现原因 */
export function RadioGroupItem<Value>({
  hint,
  children,
  ...props
}: RadioOptionProps<Value> & { hint?: string }) {
  return (
    <RadioOption slot="radio-group-item" className="w-fit gap-2" {...props}>
      <Body as="span">{children}</Body>
      {hint && (
        <Body as="span" tone="muted">
          {hint}
        </Body>
      )}
    </RadioOption>
  );
}

/** 画一组卡片样子的单选, 里面放 RadioCard */
export function RadioCards<Value>(props: Unstyled<RadioGroupPrimitive.Props<Value>>) {
  return <RadioGroupPrimitive data-slot="radio-cards" {...props} className="flex flex-col gap-2" />;
}

/** 画一张能选的卡片, 点哪里都能选; 给了 reason 就选不了, 停上去、键盘移上去出现原因 */
export function RadioCard<Value>(props: RadioOptionProps<Value>) {
  return (
    <RadioOption
      slot="radio-card"
      className="gap-2.5 rounded-lg border p-2.5 has-data-checked:border-primary/30 has-data-checked:bg-primary/5"
      {...props}
    />
  );
}

/** 画卡片里占满剩下宽度的灰字, 放不下时省略 */
export function RadioCardText({ children }: { children: ReactNode }) {
  return (
    <span className="min-w-0 flex-1 *:block *:truncate">
      <Body as="span" tone="muted">
        {children}
      </Body>
    </span>
  );
}
