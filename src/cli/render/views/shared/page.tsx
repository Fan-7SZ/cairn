import { Box, type BoxProps, renderToString } from "ink";
import { Children, type PropsWithChildren, type ReactNode } from "react";

// 整页的容器

/** 没有终端时用的宽度 */
// renderToString 不传宽度会按 80 折行, 给一个超大值让它不折
export const NO_WRAP = 10000;

/** 宽表格最少按这么宽排 */
const WIDE_COLUMNS = 120;

/** 把静态输出画成字符串, 没有终端宽度时不折行 */
export function renderPage(node: ReactNode, columns: number | undefined): string {
  return renderToString(node, { columns: columns ?? NO_WRAP });
}

/** 把宽表格画成字符串, 终端比固定宽度窄时按固定宽度排 */
export function renderWidePage(node: ReactNode, columns: number | undefined): string {
  return renderPage(node, columns === undefined ? undefined : Math.max(WIDE_COLUMNS, columns));
}

/** 画出整页的根容器 */
export function Page(props: PropsWithChildren<BoxProps>) {
  return <Box flexDirection="column" gap={1} {...props} />;
}

/** 画出页头 */
export function PageHeader(props: PropsWithChildren<BoxProps>) {
  if (Children.toArray(props.children).length === 0) return null;
  return <Box flexDirection="column" {...props} />;
}

/** 画出页面的内容区 */
export function PageContent(props: PropsWithChildren<BoxProps>) {
  if (Children.toArray(props.children).length === 0) return null;
  return <Box flexDirection="column" gap={1} {...props} />;
}

/** 画出页尾 */
export function PageFooter(props: PropsWithChildren<BoxProps>) {
  if (Children.toArray(props.children).length === 0) return null;
  return <Box flexDirection="column" {...props} />;
}
