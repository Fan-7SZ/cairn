import { Text, type TextProps, Transform } from "ink";

// 外观单元

/** 列表项前面的竖线 */
export const BAR_CHAR = "│";

/** 把编号画成蓝色 */
export function Id(props: TextProps) {
  return <Text color="blue" {...props} />;
}

export type BadgeProps = TextProps & {
  /** 徽章是反色还是带颜色的字 */
  variant?: "inverse" | "color";
};

/** 画出徽章 */
export function Badge({ variant = "inverse", children, ...props }: BadgeProps) {
  return (
    <Text inverse={variant === "inverse"} {...props}>
      {" "}
      {children}{" "}
    </Text>
  );
}

/** 画出段落前的暗色箭头 */
export function Arrow(props: TextProps) {
  return (
    <Text dimColor {...props}>
      {">"}
    </Text>
  );
}

/** 把路径行画成暗色 */
export function PathLine(props: TextProps) {
  return <Wrapped dimColor {...props} />;
}

/** 匹配一行开头的空格, 前面可能有颜色码 */
// biome-ignore lint/suspicious/noControlCharactersInRegex: 颜色码以 ESC 开头
const INDENT = /^((?:\u001b\[[0-9;]*m)*)([ \u00a0]+)/;

/** 处理折行文字的缩进(保留原文每一行缩进, 去掉续行开头的空格) */
export function Wrapped(props: TextProps) {
  // 里层在折行之前跑: 原文自己的缩进先换成不换行空格, 外层去掉折行带来的空格后再换回来
  const keep = (line: string) =>
    line.replace(INDENT, (_, color, indent) => color + indent.replaceAll(" ", "\u00a0"));
  const trim = (line: string) =>
    line.replace(
      INDENT,
      (_, color, indent) => color + indent.replaceAll(" ", "").replaceAll("\u00a0", " "),
    );
  return (
    <Transform transform={(line, i) => (i === 0 ? line : trim(line))}>
      <Transform transform={(line, i) => (i === 0 ? line : keep(line))}>
        <Text {...props} />
      </Transform>
    </Transform>
  );
}

/** 把 tag 画成暗色的 [tag] */
export function Tag({ children, ...props }: TextProps) {
  return (
    <Text dimColor {...props}>
      [{children}]
    </Text>
  );
}

export type FactProps = {
  name: string;
  value: string;
};

/** 画出一条事实: 暗色的名字加带下划线的值 */
export function Fact({ name, value }: FactProps) {
  return (
    <Text>
      <Text dimColor>{name}:</Text> <Text underline>{value}</Text>
    </Text>
  );
}
