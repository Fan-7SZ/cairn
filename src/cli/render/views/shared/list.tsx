import { Box, type BoxProps, type TextProps } from "ink";
import { Children, type PropsWithChildren } from "react";
import { Bars } from "./section.tsx";
import { Separator } from "./separator.tsx";
import { Wrapped } from "./units.tsx";

// 列表: 一串项, 每项是前面的东西加内容

export type ListProps = PropsWithChildren<BoxProps> & {
  /** 把各项挂在左边一根暗色竖线下 */
  bars?: boolean;
  /** 项之间画一根分隔线 */
  separator?: boolean;
};

/** 画出项和项之间的分隔线 */
function ListSeparator() {
  return <Separator maxWidth={40} borderDimColor />;
}

/** 画出一串列表项 */
export function List({ bars = false, separator = false, children, ...props }: ListProps) {
  const items = separator
    ? Children.toArray(children).flatMap((child, i) =>
        // biome-ignore lint/suspicious/noArrayIndexKey: 分隔线跟着它后面那项的位置
        i === 0 ? [child] : [<ListSeparator key={`separator ${i}`} />, child],
      )
    : children;
  return bars ? (
    <Bars {...props}>{items}</Bars>
  ) : (
    <Box flexDirection="column" {...props}>
      {items}
    </Box>
  );
}

export type ListItemProps = PropsWithChildren<Omit<BoxProps, "gap">> & {
  /** 各块之间空几格 */
  gap?: number;
};

/** 画出一项: 横排, 放不下就换行 */
export function ListItem({ gap = 1, ...props }: ListItemProps) {
  return <Box flexWrap="wrap" columnGap={gap} {...props} />;
}

/** 画出一项的内容: 竖排, 占满剩下的宽 */
export function ListItemContent(props: PropsWithChildren<BoxProps>) {
  return <Box flexDirection="column" flexGrow={1} flexBasis={0} {...props} />;
}

/** 画出内容里的一行字 */
export function ListItemTitle(props: TextProps) {
  return <Wrapped {...props} />;
}
