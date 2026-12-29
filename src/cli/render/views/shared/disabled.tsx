import { Text, type TextProps } from "ink";

// 不能用的文字

/** 把不能用的文字画成暗色加删除线 */
export function Disabled(props: TextProps) {
  return <Text dimColor strikethrough {...props} />;
}
