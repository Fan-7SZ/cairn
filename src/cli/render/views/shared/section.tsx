import { Box, type BoxProps, type TextProps } from "ink";
import type { PropsWithChildren } from "react";
import { Separator } from "./separator.tsx";
import { BAR_CHAR, Wrapped } from "./units.tsx";

// 一段: 段头和段的内容

/** 描述条目左边竖线的边框 */
export const BAR_BORDER = {
  topLeft: "",
  top: "",
  topRight: "",
  left: BAR_CHAR,
  bottomLeft: "",
  bottom: "",
  bottomRight: "",
  right: "",
};

/** 把条目画在左边一根暗色竖线下 */
export function Bars(props: PropsWithChildren<BoxProps>) {
  return (
    <Box
      flexDirection="column"
      borderStyle={BAR_BORDER}
      borderTop={false}
      borderRight={false}
      borderBottom={false}
      borderDimColor
      paddingLeft={2}
      {...props}
    />
  );
}

/** 画出一段的根 */
export function Section(props: PropsWithChildren<BoxProps>) {
  return <Box flexDirection="column" {...props} />;
}

export type SectionHeaderProps = PropsWithChildren<BoxProps> & {
  /** 在段头底下画一根虚线 */
  divider?: boolean;
};

/** 画出段头 */
export function SectionHeader({ divider = false, children, ...props }: SectionHeaderProps) {
  return (
    <Box flexDirection="column" {...props}>
      {children}
      {divider && <Separator maxWidth={80} />}
    </Box>
  );
}

/** 画出段标题 */
export function SectionTitle(props: TextProps) {
  return <Wrapped {...props} />;
}

/** 画出段头里的暗色说明 */
export function SectionDescription({ children, ...props }: PropsWithChildren<BoxProps>) {
  return (
    <Box flexDirection="column" {...props}>
      <Wrapped dimColor>{children}</Wrapped>
    </Box>
  );
}

export type SectionContentProps = PropsWithChildren<BoxProps> & {
  /** 把内容挂在左边一根暗色竖线下 */
  bars?: boolean;
};

/** 画出段的内容 */
export function SectionContent({ bars = false, ...props }: SectionContentProps) {
  return bars ? <Bars {...props} /> : <Box flexDirection="column" {...props} />;
}
