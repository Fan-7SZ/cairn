import { Box, type BoxProps, Text, type TextProps } from "ink";
import type { PropsWithChildren } from "react";
import { Disabled } from "./disabled.tsx";

// 看板底部的按键提示

/** 画出一排按键提示 */
export function Hints(props: PropsWithChildren<BoxProps>) {
  return <Box flexWrap="wrap" columnGap={3} {...props} />;
}

export type HintProps = TextProps & {
  /** 这个键现在按不了 */
  disabled?: boolean;
};

/** 画出一条按键提示 */
export function Hint({ disabled = false, ...props }: HintProps) {
  return disabled ? <Disabled {...props} /> : <Text dimColor {...props} />;
}
