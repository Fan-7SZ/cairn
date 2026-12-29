import { Box, type BoxProps } from "ink";

// 分隔符

export type SeparatorProps = BoxProps & {
  /** 横线的样子: dashed 是 -, solid 是暗色的 ─ */
  variant?: "dashed" | "solid";
};

/** 画一根和父容器一样宽的横线, solid 右边空 4 格 */
export function Separator({ variant = "dashed", ...props }: SeparatorProps) {
  const solid = variant === "solid";
  return (
    <Box paddingRight={solid ? 4 : 0}>
      <Box
        flexGrow={1}
        borderStyle={solid ? "single" : "classic"}
        borderDimColor={solid}
        borderLeft={false}
        borderRight={false}
        borderBottom={false}
        {...props}
      />
    </Box>
  );
}
