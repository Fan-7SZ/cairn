import { Box, type BoxProps, Text } from "ink";
import {
  Children,
  createContext,
  Fragment,
  isValidElement,
  type PropsWithChildren,
  type ReactElement,
  type ReactNode,
  use,
} from "react";
import { Wrapped } from "./units.tsx";

// 无边框表格

type TableColumnProps = PropsWithChildren<{
  /** 放不下时能折行, 最少几格; 几列都能折行时先缩最前面那列, 不能折行的列不缩 */
  wrap?: number;
}>;

/** 描述一列: 格子的设置和本列的全部内容 */
type Column = {
  wrap?: number;
  shrink: number;
  /** 画表头时含表头的字 */
  contents: ReactNode[];
};

type TableData = {
  /** 有没有表头 */
  head: boolean;
  columns: Column[];
};

const TableContext = createContext<TableData | null>(null);

const TableColumnContext = createContext<number | null>(null);

/** 取表格收齐的各列 */
function useTable(): TableData {
  const table = use(TableContext);
  if (table === null) throw new Error("useTable must be used within a <Table />");
  return table;
}

/** 取格子在第几列 */
function useTableColumn(): number {
  const column = use(TableColumnContext);
  if (column === null) {
    throw new Error("useTableColumn must be used within a <TableRow /> or <TableColumns />");
  }
  return column;
}

/** 挑出 children 里某种标签的元素 */
function partsOf<P>(children: ReactNode, type: (props: P) => ReactNode): ReactElement<P>[] {
  return Children.toArray(children).filter(
    (child): child is ReactElement<P> => isValidElement(child) && child.type === type,
  );
}

/** 读调用方写的元素, 收齐每一列的设置和全部内容 */
function readTable(children: ReactNode): TableData {
  const settings = partsOf(children, TableColumns).flatMap((columns) =>
    partsOf(columns.props.children, TableColumn).map((column) => column.props),
  );
  const rows = partsOf(children, TableBody).flatMap((body) =>
    partsOf(body.props.children, TableRow).map((row) =>
      partsOf(row.props.children, TableCell).map((cell) => cell.props.children),
    ),
  );
  const head = settings.some((setting) => Children.toArray(setting.children).length > 0);
  const count = Math.max(settings.length, ...rows.map((row) => row.length));
  const wraps = settings.flatMap((setting, c) => (setting.wrap === undefined ? [] : [c]));
  const columns = Array.from({ length: count }, (_, c) => {
    const wrap = settings[c]?.wrap;
    const cells = rows.map((row) => row[c]);
    return {
      wrap,
      // 差这么多, 后面的列才一点不缩: 缩 0.01 格, 刚好占满的字也会折行
      shrink: wrap === undefined ? 0 : c === wraps[0] ? 1e9 : 1,
      contents: head ? [settings[c]?.children, ...cells] : cells,
    };
  });
  return { head, columns };
}

/** 把格子撑到一列里最宽那项的宽度, 自己不显示 */
function ColumnWidth({ items }: { items: ReactNode[] }) {
  return (
    <Box height={0} overflow="hidden">
      <Text>
        {items.map((item, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 同一列的格子 key 都一样, 只能按位置区分
          <Fragment key={i}>
            {i > 0 && "\n"}
            {item}
          </Fragment>
        ))}
      </Text>
    </Box>
  );
}

/** 画出一个格子: 自己的内容加本列全部内容的隐藏副本 */
function Cell({ children }: PropsWithChildren) {
  const column = useTable().columns[useTableColumn()];
  return (
    // 靠左的格子不撑满的话, Ink 按最长那行的宽度再折一次, 多出来的行会被下一行盖住
    <Box
      flexDirection="column"
      flexShrink={column.shrink}
      minWidth={column.wrap}
      alignItems="stretch"
    >
      <Wrapped>{children}</Wrapped>
      {/* 每行单独排, 靠它让同一列在各行一样宽 */}
      <ColumnWidth items={column.contents} />
    </Box>
  );
}

/** 画出无边框表格 */
export function Table({ children, ...props }: PropsWithChildren<BoxProps>) {
  return (
    <TableContext value={readTable(children)}>
      <Box flexDirection="column" gap={1} {...props}>
        {children}
      </Box>
    </TableContext>
  );
}

/** 画出表头那一行, 没有一列写了字就不画 */
export function TableColumns({ children }: PropsWithChildren) {
  if (!useTable().head) return null;
  return (
    <Box columnGap={2}>
      {partsOf(children, TableColumn).map((column, c) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 列按位置区分
        <TableColumnContext key={c} value={c}>
          {column}
        </TableColumnContext>
      ))}
    </Box>
  );
}

/** 画出一列的表头 */
export function TableColumn({ children }: TableColumnProps) {
  return <Cell>{children}</Cell>;
}

/** 画出表格的正文 */
export function TableBody({ children }: PropsWithChildren) {
  return <Box flexDirection="column">{children}</Box>;
}

/** 画出一行 */
export function TableRow({ children }: PropsWithChildren) {
  return (
    // 空的 Text 不占行, 整行都空时靠 minHeight 留一行
    <Box columnGap={2} minHeight={1}>
      {partsOf(children, TableCell).map((cell, c) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 格子按位置区分
        <TableColumnContext key={c} value={c}>
          {cell}
        </TableColumnContext>
      ))}
    </Box>
  );
}

/** 画出正文的一格 */
export function TableCell({ children }: PropsWithChildren) {
  return <Cell>{children}</Cell>;
}
