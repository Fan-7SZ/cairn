import { Box, type BoxProps, Text, type TextProps } from "ink";
import { Children, createContext, type PropsWithChildren, type ReactNode, use } from "react";

// 树: 一层套一层的节点, 前缀线由容器画, 递归写在使用方

type TreeItemData = {
  /** 上面几层累计的前缀 */
  indent: string;
  /** 是不是同一层画出来的最后一个 */
  last: boolean;
};

const TreeItemContext = createContext<TreeItemData | null>(null);

/** 取节点在树里的位置 */
function useTreeItem(): TreeItemData {
  const item = use(TreeItemContext);
  if (item === null) throw new Error("useTreeItem must be used within a <Tree />");
  return item;
}

/** 给同一层的每个节点放上位置 */
function placeItems(children: ReactNode, indent: string): ReactNode {
  // 只数画出来的: false、null 不算
  const items = Children.toArray(children);
  return Children.map(items, (child, i) => (
    <TreeItemContext value={{ indent, last: i === items.length - 1 }}>{child}</TreeItemContext>
  ));
}

/** 画出树的根: 放最上面一层的节点 */
export function Tree({ children, ...props }: PropsWithChildren<BoxProps>) {
  return (
    <Box flexDirection="column" {...props}>
      {placeItems(children, "")}
    </Box>
  );
}

/** 画出一个节点: 那一行, 有下一层时接着下一层 */
export function TreeItem(props: PropsWithChildren<BoxProps>) {
  return <Box flexDirection="column" {...props} />;
}

/** 画出节点那一行: 前缀线接内容 */
export function TreeItemLabel({ children, ...props }: TextProps) {
  const { indent, last } = useTreeItem();
  // 前缀和内容在同一段字里: 放不下时续行从前缀那一列开始, 不缩到内容下面
  return (
    <Text {...props}>
      {indent}
      {last ? "└─ " : "├─ "}
      {children}
    </Text>
  );
}

/** 画出节点的下一层 */
export function TreeSub({ children, ...props }: PropsWithChildren<BoxProps>) {
  const { indent, last } = useTreeItem();
  return (
    <Box flexDirection="column" {...props}>
      {placeItems(children, indent + (last ? "   " : "│  "))}
    </Box>
  );
}
