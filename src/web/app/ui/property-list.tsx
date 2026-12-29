import { type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { Body, Code } from "./text.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip.tsx";

// 页面右侧的一列属性: 左边名称, 右边值

/** 画右侧的一列 */
export function PropertyAside({ children }: { children: ReactNode }) {
  return <aside className="w-66 shrink-0 border-l px-5 py-7.5">{children}</aside>;
}

/** 画一组属性, 名称一样宽, 有更长的名称时一起变宽 */
export function PropertyList({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-[minmax(3.25rem,max-content)_minmax(0,1fr)] gap-2">{children}</dl>
  );
}

/** 画一条属性, 值可以是文字、链接、标签; action 是改它的按钮 */
export function PropertyItem({
  name,
  action,
  children,
}: {
  name: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  // 值高 22px, 上下各留 3px 正好和名称一样高, 折行时名称才和第一行对齐
  return (
    <>
      <dt className="flex h-7 items-center">
        <Body as="span" tone="muted">
          {name}
        </Body>
      </dt>
      <dd className="flex min-h-7 flex-wrap items-center gap-x-2 wrap-anywhere *:my-0.75">
        {children}
        {action && (
          <span className="-mx-1.75 flex h-5.5 items-center text-muted-foreground">{action}</span>
        )}
      </dd>
    </>
  );
}

/** 画文字的值 */
export function PropertyText({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-0 py-px">
      <Body as="span">{children}</Body>
    </span>
  );
}

/** 放下拉选择, 它比一行高, 上下各伸出去一点, 名称才和它对齐 */
export function PropertyControl({ children }: { children: ReactNode }) {
  return <span className="flex h-5.5 w-40 max-w-full items-center">{children}</span>;
}

/** 画缩短的路径, 停上去、键盘移上去都出现完整的 */
export function PropertyPath({
  ref,
  path,
  children,
}: {
  ref?: Ref<HTMLElement>;
  path: string;
  children: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        closeOnClick={false}
        render={
          <button
            type="button"
            className="min-w-0 cursor-default rounded-xs py-px text-left outline-none *:block focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <Code ref={ref}>{children}</Code>
          </button>
        }
      />
      <TooltipContent>{path}</TooltipContent>
    </Tooltip>
  );
}

/** 画只占一行的编号、标签, 放不下时截断, 停上去、键盘移上去都出现完整的 */
export function PropertyLine({ children }: { children: string }) {
  const ref = useRef<HTMLElement>(null);
  const [cut, setCut] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 换了内容、画成另一种时要重新量
  useEffect(() => {
    const text = ref.current;
    if (!text) return;
    const observer = new ResizeObserver(() => setCut(text.scrollWidth > text.clientWidth));
    observer.observe(text);
    return () => observer.disconnect();
  }, [children, cut]);
  return (
    // 从 0 往外撑, 才不会把后面的按钮挤到下一行
    <span className="flex max-w-max min-w-0 flex-1 [&_code]:block [&_code]:truncate">
      {cut ? (
        <PropertyPath ref={ref} path={children}>
          {children}
        </PropertyPath>
      ) : (
        <Code ref={ref}>{children}</Code>
      )}
    </span>
  );
}

/** 把编号和它的状态连在一起, 折行时不拆开 */
export function PropertyPair({ children }: { children: ReactNode }) {
  return <span className="flex items-center gap-2">{children}</span>;
}

/** 画没有值时的说明 */
export function PropertyEmpty({ children }: { children: ReactNode }) {
  return (
    <Body as="span" tone="muted">
      {children}
    </Body>
  );
}
