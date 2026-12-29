import { clsx } from "cn";
import type { ComponentProps, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { CheckboxBox } from "./checkbox.tsx";
import type { Unstyled } from "./props.ts";
import { Body, Code, Title } from "./text.tsx";

// 排好版的 md 里的各种块

/** 画正文的外框, 各块从上往下排 */
export function MarkdownFrame({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-4 wrap-anywhere">{children}</div>;
}

type HeadingProps = { id?: string; children?: ReactNode };

/** 画标题, level 是几级, 三级以下的一个样子 */
export function MarkdownHeading({
  level,
  ...props
}: HeadingProps & { level: 1 | 2 | 3 | 4 | 5 | 6 }) {
  switch (level) {
    case 1:
      return (
        <div className="*:scroll-mt-7">
          <Title size="large" {...props} />
        </div>
      );
    case 2:
      return (
        <div className="pt-4 *:scroll-mt-7 first:pt-0">
          <Title size="medium" {...props} />
        </div>
      );
    default:
      return (
        <div className="pt-2 *:scroll-mt-7 first:pt-0">
          <Title as={`h${level}`} size="small" {...props} />
        </div>
      );
  }
}

/** 画圆点列表, 给了 start 时画编号列表 */
export function MarkdownList({ start, children }: { start?: number; children: ReactNode }) {
  if (start === undefined) {
    return <ul className="flex list-disc flex-col gap-1 pl-6">{children}</ul>;
  }
  return (
    <ol start={start} className="flex list-decimal flex-col gap-1 pl-6">
      {children}
    </ol>
  );
}

/** 画列表的一条, 里面还能放段落、列表、代码块 */
export function MarkdownListItem({ children, ...props }: Unstyled<ComponentProps<"li">>) {
  return (
    // 任务清单的一条前面是勾选框, 不画圆点
    <li
      {...props}
      className="has-[>*>[data-slot=markdown-check]]:list-none has-[>*>p>[data-slot=markdown-check]]:list-none [&>*>:is(ul,ol)]:mt-1 [&>*>div]:my-2 [&>*>p+p]:mt-2"
    >
      <Body as="div" size="large">
        {children}
      </Body>
    </li>
  );
}

/** 画任务清单行首的勾选框, 只能看 */
export function MarkdownCheck(props: Unstyled<ComponentProps<typeof CheckboxBox>>) {
  return (
    // 浮在左边, 后面的空格就不占宽度, 换行后的字和第一行对齐
    <span data-slot="markdown-check" className="float-left mt-1.5 mr-2 -ml-6 flex">
      <CheckboxBox disabled {...props} />
    </span>
  );
}

/** 画引用 */
export function MarkdownQuote({ children }: { children: ReactNode }) {
  return (
    <blockquote className="flex flex-col gap-4 border-l-2 pl-4 text-muted-foreground">
      {children}
    </blockquote>
  );
}

/** 画分隔线 */
export function MarkdownRule() {
  return <hr className="my-2" />;
}

/** 画表格的外框, 放不下时横着滚 */
export function MarkdownTable({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto rounded-lg border">
      <table className="w-full border-collapse">{children}</table>
    </div>
  );
}

/** 画表格的一行 */
export function MarkdownTableRow({ children }: { children: ReactNode }) {
  return <tr className="[tbody>&]:border-t">{children}</tr>;
}

type Align = "left" | "center" | "right";

function alignClass(align: Align | undefined) {
  switch (align) {
    case "center":
      return "text-center";
    case "right":
      return "text-right";
    default:
      return "text-left";
  }
}

// 列再多也留得下几个字, 不会一行只有一个字
const cellClass = "min-w-20 px-3 py-2.5 align-top";

/** 画表头的一格, width 是这一列放得下时多宽 */
export function MarkdownTableHead({
  align,
  width,
  children,
}: {
  align?: Align;
  width?: number;
  children?: ReactNode;
}) {
  return (
    <th style={{ width }} className={clsx(cellClass, "bg-muted/50", alignClass(align))}>
      <Body as="span" strong>
        {children}
      </Body>
    </th>
  );
}

/** 画表格的一格 */
export function MarkdownTableCell({ align, children }: { align?: Align; children?: ReactNode }) {
  return (
    <td className={clsx(cellClass, alignClass(align))}>
      <Body as="span">{children}</Body>
    </td>
  );
}

/** 画句子里的链接, 字号跟着里面的文字 */
export function MarkdownLink(props: Unstyled<LinkProps>) {
  return (
    <Link
      {...props}
      className="rounded-xs underline decoration-1 underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    />
  );
}

// 表格里不超过这么多个字符的词不断开, 把列撑到放得下; 更长的照旧能断
const MAX_UNBROKEN = 32;

/** 画代码里的一个词, 放得进一行就不在 - 后面换行; 带 / 的路径、网址随处能断 */
function CodeWord({ children }: { children: string }) {
  if (children.includes("/")) return <span className="wrap-anywhere">{children}</span>;
  const parts = children.split(/(?<=-)(?=.)/);
  const word = parts.map((part, index) =>
    index < parts.length - 1 ? (
      // 不让换行的字符放在伪元素里, 复制时不会带上
      // biome-ignore lint/suspicious/noArrayIndexKey: 同样的几个字可以出现两次
      <span key={index} className="after:content-['\2060']">
        {part}
      </span>
    ) : (
      part
    ),
  );
  if (children.length > MAX_UNBROKEN) return <span className="wrap-anywhere">{word}</span>;
  return word;
}

/** 画句子里的一段代码, 表格里的写 medium */
export function MarkdownCode({ size, children }: { size: "large" | "medium"; children: string }) {
  return (
    <span
      className={clsx(
        "rounded-sm bg-muted box-decoration-clone px-1 py-px",
        size === "medium" && "wrap-normal",
      )}
    >
      {/* 浏览器不在 - . : 这类字符前面换行, 先放一个看不见的字母, 才能和前面的字分到两行 */}
      {/^[!-~]/.test(children) && <span className="before:content-['\2063']" />}
      <Code size={size}>
        {children.split(/(\s+)/).map((part, index) =>
          // biome-ignore lint/suspicious/noArrayIndexKey: 同一个词可以出现两次
          part.trim() ? <CodeWord key={index}>{part}</CodeWord> : part,
        )}
      </Code>
    </span>
  );
}

/** 画一张图片, 比正文宽的缩到一样宽 */
export function MarkdownImage({ alt, ...props }: Unstyled<ComponentProps<"img">>) {
  return <img alt={alt} {...props} className="inline max-w-full" />;
}
