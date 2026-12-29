import { Box, type BoxProps, Text, type TextProps } from "ink";
import { createContext, type PropsWithChildren, useContext } from "react";

// tab 组件

const Current = createContext<string | undefined>(undefined);

export type TabProps = PropsWithChildren<BoxProps> & {
  /** 当前项的 value */
  value: string;
};

/** 画出 tab 的根容器 */
export function Tab({ value, ...props }: TabProps) {
  return (
    <Current value={value}>
      <Box flexDirection="column" gap={1} {...props} />
    </Current>
  );
}

/** 画出 tab 条 */
export function TabsList(props: PropsWithChildren<BoxProps>) {
  return <Box flexWrap="wrap" columnGap={2} {...props} />;
}

export type TabItemProps = TextProps & {
  value: string;
};

/** 画出一个 tab */
export function TabItem({ value, children, ...props }: TabItemProps) {
  return (
    <Text inverse={useContext(Current) === value} {...props}>
      {" "}
      {children}{" "}
    </Text>
  );
}

export type TabItemContentProps = PropsWithChildren<BoxProps> & {
  value: string;
};

/** 画出一个 tab 的正文 */
export function TabItemContent({ value, ...props }: TabItemContentProps) {
  if (useContext(Current) !== value) return null;
  return <Box flexDirection="column" {...props} />;
}
