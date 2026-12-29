import { Field as FieldPrimitive } from "@base-ui/react/field";
import type { ReactNode } from "react";
import { t } from "#core/utils/i18n.ts";
import type { Unstyled } from "./props.ts";
import { Body, Caption } from "./text.tsx";

// 字段: 标签、输入框、说明、报错竖着排, 标签和报错自动对上里面的输入框

/** 画一个字段, 填错时给 invalid */
export function Field(props: Unstyled<FieldPrimitive.Root.Props>) {
  return (
    <FieldPrimitive.Root data-slot="field" {...props} className="flex w-full flex-col gap-2" />
  );
}

/** 画字段的标签, 能不填的给 optional */
export function FieldLabel({
  optional = false,
  children,
}: {
  optional?: boolean;
  children: ReactNode;
}) {
  return (
    <FieldPrimitive.Label data-slot="field-label" className="flex w-fit select-none">
      <Body as="span" strong>
        {children}
        {optional && (
          <Body as="span" tone="muted">
            {t("web.field.optional")}
          </Body>
        )}
      </Body>
    </FieldPrimitive.Label>
  );
}

/** 画一列东西的名称和数量, 放在标签的位置 */
export function FieldTitle({ count, children }: { count: number; children: ReactNode }) {
  return (
    <div data-slot="field-title" className="flex items-center gap-2">
      <Body as="span" strong>
        {children}
      </Body>
      <Body as="span" tone="muted">
        {count}
      </Body>
    </div>
  );
}

/** 画字段下面的说明 */
export function FieldDescription({ children }: { children: ReactNode }) {
  return (
    <FieldPrimitive.Description
      data-slot="field-description"
      render={<Body tone="muted">{children}</Body>}
    />
  );
}

/** 画字段下面的报错 */
export function FieldError({ children }: { children: ReactNode }) {
  return (
    <FieldPrimitive.Error match data-slot="field-error" className="text-destructive">
      <Caption>{children}</Caption>
    </FieldPrimitive.Error>
  );
}

/** 画标签和它右边的按钮, 排成一行 */
export function FieldHeader({ children }: { children: ReactNode }) {
  return (
    <div data-slot="field-header" className="flex items-center justify-between gap-2">
      {children}
    </div>
  );
}

/** 画并排的两个字段, 一样宽 */
export function FieldColumns({ children }: { children: ReactNode }) {
  return (
    <div data-slot="field-columns" className="grid grid-cols-2 gap-3">
      {children}
    </div>
  );
}

/** 画跟着上面那个字段才出现的几个字段, 左边一条竖线 */
export function FieldGroup({ children }: { children: ReactNode }) {
  return (
    <div data-slot="field-group" className="flex flex-col gap-4 border-l pl-3">
      {children}
    </div>
  );
}

/** 画输入框和它右边的按钮, 排成一行 */
export function FieldRow({ children }: { children: ReactNode }) {
  return (
    <div data-slot="field-row" className="flex gap-2">
      {children}
    </div>
  );
}
