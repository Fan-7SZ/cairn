import { clsx } from "cn";
import { type ReactNode, useEffect, useRef } from "react";
import { Link, type LinkProps } from "react-router";
import type { Unstyled } from "./props.ts";
import { Body, Display, Title } from "./text.tsx";

// 使用文档: 左边一列目录, 窗口窄于 1024 时收到正文上面; 右边正文, 各块之间的间距在这里定

/** 画左边一列, 页面滚动时留在原处; 最上面是 brand, 目录太长时自己滚 */
export function GuideAside({
  brand,
  name,
  children,
}: {
  brand: ReactNode;
  name: string;
  children: ReactNode;
}) {
  return (
    <aside className="sticky top-0 flex h-dvh w-64 shrink-0 flex-col border-r px-3 pt-5 max-lg:hidden">
      <div className="flex h-6 shrink-0 items-center pl-2.5">{brand}</div>
      <nav aria-label={name} className="min-h-0 flex-1 overflow-y-auto py-5">
        {children}
      </nav>
    </aside>
  );
}

/** 画正文上面能展开的目录框, 上面是 brand */
export function GuideTop({
  brand,
  name,
  children,
}: {
  brand: ReactNode;
  name: string;
  children: ReactNode;
}) {
  return (
    <div className="mb-8 lg:hidden">
      <div className="flex h-6 items-center">{brand}</div>
      <details className="mt-4 rounded-lg border">
        <summary className="rounded-lg px-4.5 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
          <Body as="span" strong>
            {name}
          </Body>
        </summary>
        <nav aria-label={name} className="px-1.5 pb-2">
          {children}
        </nav>
      </details>
    </div>
  );
}

/** 画目录里的一条, current 是正看到的一节, indented 是小节; follow 是标到它时让它露出来 */
export function GuideLink({
  current,
  indented,
  follow = false,
  children,
  ...props
}: Unstyled<LinkProps> & { current: boolean; indented: boolean; follow?: boolean }) {
  const ref = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    if (follow && current) ref.current?.scrollIntoView({ block: "nearest" });
  }, [follow, current]);
  return (
    <Link
      ref={ref}
      aria-current={current ? "location" : undefined}
      {...props}
      className={clsx(
        "block rounded-md py-1 pr-2.5 text-sm wrap-anywhere outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:ring-inset aria-[current=location]:bg-muted",
        indented ? "pl-5.5" : "pl-2.5 not-first:mt-3",
      )}
    >
      <Body as="span" strong={!indented} tone={indented && !current ? "muted" : undefined}>
        {children}
      </Body>
    </Link>
  );
}

/** 画右边的正文区, 上面可以放 GuideTop */
export function GuidePage({ top, children }: { top: ReactNode; children: ReactNode }) {
  return (
    <main className="min-w-0 flex-1 px-6 pt-7 pb-14 lg:pt-14">
      <div className="mx-auto max-w-180">
        {top}
        <article className="wrap-anywhere *:[p]:my-4">{children}</article>
      </div>
    </main>
  );
}

/** 画整页的标题 */
export function GuideTitle({ children }: { children: ReactNode }) {
  return (
    <div className="mb-4">
      <Display as="h1">{children}</Display>
    </div>
  );
}

/** 画一节的标题, 大节上面有一条线 */
export function GuideHeading({
  level,
  id,
  children,
}: {
  level: 2 | 3;
  id: string;
  children: ReactNode;
}) {
  if (level === 3) {
    return (
      <div className="mt-10 mb-4 *:scroll-mt-7">
        <Title as="h3" size="medium" id={id}>
          {children}
        </Title>
      </div>
    );
  }
  return (
    <>
      <hr className="mt-17 mb-10" />
      <div className="mb-4 *:scroll-mt-7">
        <Title as="h2" size="large" id={id}>
          {children}
        </Title>
      </div>
    </>
  );
}

/** 画一节里的小标题, 不进目录, 下面接着表格 */
export function GuideSubheading({ children }: { children: ReactNode }) {
  return (
    <div className="mt-7 mb-4">
      <Body as="h4" strong>
        {children}
      </Body>
    </div>
  );
}

/** 画正文里的一块: 截图、提示卡片、对话、代码块, 离上下的段落远一点 */
export function GuideBlock({ children }: { children: ReactNode }) {
  return <div className="my-5">{children}</div>;
}

/** 画正文里的表格, 上面接着段落或标题 */
export function GuideTableBlock({ children }: { children: ReactNode }) {
  return <div className="mt-4 mb-5">{children}</div>;
}

/** 画正文里的示意图, 图的四周没有框, 离上下的文字再远一点 */
export function GuideDiagramBlock({ children }: { children: ReactNode }) {
  return <div className="mt-6 mb-5 pb-2">{children}</div>;
}

/** 描述一张图: 浅色、深色各一份, 宽和高用来在图片出来之前占好位置 */
export type ThemedImage = { light: string; dark: string; width: number; height: number };

/** 画跟着深浅色换的图, 不用的那张不显示, 读屏也不念 */
export function GuideImage({
  image: { light, dark, width, height },
  alt,
}: {
  image: ThemedImage;
  alt: string;
}) {
  const size = { width, height };
  return (
    <>
      <img {...size} src={light} alt={alt} className="w-full dark:hidden" />
      <img {...size} src={dark} alt={alt} className="hidden w-full dark:block" />
    </>
  );
}
