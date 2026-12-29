import { clsx } from "cn";
import type { ComponentProps, ElementType } from "react";

// 文字组件: 字号、行高、字重只在这里写, 名字和档位照 Figma 的文字样式

type Tone = "muted" | "primary" | "success" | "warning" | "destructive";

/** 描述文字组件共有的属性, 其余的跟着换成的标签走 */
type TextProps<Tag extends ElementType, Own = unknown> = Own & {
  as?: Tag;
  tone?: Tone;
} & Omit<ComponentProps<Tag>, "as" | "tone" | "size" | "strong" | "className" | "style">;

/** 取语气对应的颜色类, 不给时跟着外层的颜色 */
function toneClass(tone: Tone | undefined) {
  switch (tone) {
    case undefined:
      return undefined;
    case "muted":
      return "text-muted-foreground";
    case "primary":
      return "text-primary-text";
    case "success":
      return "text-success-text";
    case "warning":
      return "text-warning-text";
    case "destructive":
      return "text-destructive-text";
  }
}

/** 合起文字样式和语气 */
function textClass(style: string, tone: Tone | undefined) {
  // 不用 cn: 它把 text-code-medium 当成颜色, 后面再接颜色类时会把字号去掉
  return clsx(style, toneClass(tone));
}

/** 画统计数字 */
export function Display<Tag extends ElementType = "p">({ as, tone, ...props }: TextProps<Tag>) {
  const Component: ElementType = as ?? "p";
  return <Component {...props} className={textClass("text-3xl font-semibold", tone)} />;
}

type TitleSize = "large" | "medium" | "small";

type TitleStyle =
  | { size: "large" | "medium"; strong?: undefined }
  | { size: "small"; strong?: boolean };

function titleStyle(size: TitleSize, strong: boolean) {
  switch (size) {
    case "large":
      return "text-2xl font-semibold";
    case "medium":
      return "text-xl font-semibold";
    case "small":
      return clsx("text-base leading-snug", strong ? "font-semibold" : "font-medium");
  }
}

function titleTag(size: TitleSize) {
  switch (size) {
    case "large":
      return "h1";
    case "medium":
      return "h2";
    case "small":
      return "h3";
  }
}

/** 画标题, 三档默认是 h1、h2、h3 */
export function Title<Tag extends ElementType = "h1">({
  as,
  tone,
  size,
  strong = false,
  ...props
}: TextProps<Tag, TitleStyle>) {
  const Component: ElementType = as ?? titleTag(size);
  return <Component {...props} className={textClass(titleStyle(size, strong), tone)} />;
}

type BodyStyle =
  | { size?: "large" | "medium"; strong?: boolean }
  | { size: "small"; strong?: undefined };

function bodyStyle(size: "large" | "medium" | "small", strong: boolean) {
  const weight = strong ? "font-medium" : "font-normal";
  switch (size) {
    case "large":
      return clsx("text-base leading-7", weight);
    case "medium":
      return clsx("text-sm", weight);
    case "small":
      return clsx("text-xs leading-5", weight);
  }
}

/** 画正文, 默认是 medium 一档 */
export function Body<Tag extends ElementType = "p">({
  as,
  tone,
  size = "medium",
  strong = false,
  ...props
}: TextProps<Tag, BodyStyle>) {
  const Component: ElementType = as ?? "p";
  return <Component {...props} className={textClass(bodyStyle(size, strong), tone)} />;
}

/** 画单行的小字 */
export function Caption<Tag extends ElementType = "p">({
  as,
  tone,
  strong = false,
  ...props
}: TextProps<Tag, { strong?: boolean }>) {
  const Component: ElementType = as ?? "p";
  const style = strong ? "text-xs font-medium" : "text-xs font-normal";
  return <Component {...props} className={textClass(style, tone)} />;
}

type CodeSize = "large" | "medium" | "small";

// 等宽字体会把 --、-< 连成一个符号, 关掉
const codeFont = "font-mono [font-variant-ligatures:none]";

function codeStyle(size: CodeSize) {
  switch (size) {
    case "large":
      return clsx(codeFont, "text-code-large leading-7 font-normal");
    case "medium":
      return clsx(codeFont, "text-code-medium leading-5 font-normal");
    case "small":
      return clsx(codeFont, "text-xs font-normal");
  }
}

/** 画命令、路径、编号, 默认是 medium 一档 */
export function Code<Tag extends ElementType = "code">({
  as,
  tone,
  size = "medium",
  ...props
}: TextProps<Tag, { size?: CodeSize }>) {
  const Component: ElementType = as ?? "code";
  return <Component {...props} className={textClass(codeStyle(size), tone)} />;
}

/** 画一句话, 反引号里的画成命令; tone 只管命令以外的字 */
export function TextWithCode({ tone, children }: { tone?: Tone; children: string }) {
  return children.split("`").map((part, index) =>
    index % 2 === 1 ? (
      <Code key={part}>{part}</Code>
    ) : (
      <span key={part} className={toneClass(tone)}>
        {part}
      </span>
    ),
  );
}
