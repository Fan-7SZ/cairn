import { clsx } from "cn";
import { ChevronDownIcon, ChevronRightIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { Link, type LinkProps } from "react-router";
import { t } from "#core/utils/i18n.ts";
import { TextLink } from "./link.tsx";
import type { Unstyled } from "./props.ts";
import { Body } from "./text.tsx";

// 表格: 表头定每一列多宽, 行里的格子跟着

/** 列出表格有哪几种排法: 卡片列表, Task 按状态排, Task 按卡片排 */
type TableLayout = "cards" | "tasks" | "tasksByCard";

// 每一档的宽是看得到的各列加起来, 标题算 180px, 最后一列多 12px; 改了 widthClass 里的列宽要重新算
/** 取表格多宽时收起哪几档的列, 最后一档也放不下时左右滚动; 英文的列宽, 单独一套 */
function layoutClass(layout: TableLayout) {
  switch (layout) {
    case "cards":
      return clsx(
        "*:min-w-107 @max-[780px]:hide-columns-1 @max-[564px]:hide-columns-2 @max-[496px]:hide-columns-3 @max-[428px]:scroll-columns",
        "[&:lang(en)]:*:min-w-120 [&:lang(en)]:@max-[896px]:hide-columns-1 [&:lang(en)]:@max-[680px]:hide-columns-2 [&:lang(en)]:@max-[580px]:hide-columns-3 [&:lang(en)]:@max-[480px]:scroll-columns",
      );
    case "tasks":
      return clsx(
        "*:min-w-92 @max-[706px]:hide-columns-1 @max-[570px]:hide-columns-2 @max-[368px]:scroll-columns",
        "[&:lang(en)]:*:min-w-101 [&:lang(en)]:@max-[794px]:hide-columns-1 [&:lang(en)]:@max-[606px]:hide-columns-2 [&:lang(en)]:@max-[404px]:scroll-columns",
      );
    case "tasksByCard":
      return clsx(
        "*:min-w-117.5 @max-[606px]:hide-columns-1 @max-[470px]:scroll-columns",
        "[&:lang(en)]:*:min-w-126.5 [&:lang(en)]:@max-[694px]:hide-columns-1 [&:lang(en)]:@max-[506px]:scroll-columns",
      );
  }
}

/** 画表格的外框, 里面放 TableHeader 和 TableBody、TableGroup; 放不下时收起几列, 再放不下时自己左右滚动 */
export function Table({ layout, children }: { layout: TableLayout; children: ReactNode }) {
  return (
    <div className="@container">
      <div className={clsx("[--cell-end:0px]", layoutClass(layout))}>
        <table
          data-slot="table"
          className="w-full table-fixed border-separate border-spacing-0 text-left"
        >
          {children}
        </table>
      </div>
    </div>
  );
}

/** 画表头, 里面放 TableHead; pinned 是固定在 PageTop 下面, 表格左右滚动时不固定 */
export function TableHeader({
  pinned = false,
  children,
}: {
  pinned?: boolean;
  children: ReactNode;
}) {
  return (
    <thead className={clsx(pinned && "*:*:sticky *:*:top-35 *:*:z-10 *:*:bg-background")}>
      <tr>{children}</tr>
    </thead>
  );
}

type ColumnSize = "id" | "word" | "badge" | "ids" | "longBadge" | "phrase" | "badges" | "title";

/** 取一列多宽, 按里面放什么分, 都带上左边 12px 的间距, 是最后一列时再加右边的, 不给时占满剩下的; 英文的词长, 有几档要放宽 */
function widthClass(size: ColumnSize | undefined) {
  switch (size) {
    case undefined:
      return undefined;
    case "id":
      return "w-[calc(--spacing(15)+var(--cell-end))]";
    case "word":
      return "w-[calc(--spacing(17)+var(--cell-end))] [&:lang(en)]:w-[calc(--spacing(25)+var(--cell-end))]";
    case "badge":
      return "w-[calc(--spacing(25.5)+var(--cell-end))]";
    case "ids":
      return "w-[calc(--spacing(27)+var(--cell-end))]";
    case "longBadge":
      return "w-[calc(--spacing(29)+var(--cell-end))] [&:lang(en)]:w-[calc(--spacing(38)+var(--cell-end))]";
    case "phrase":
      return "w-[calc(--spacing(34)+var(--cell-end))] [&:lang(en)]:w-[calc(--spacing(47)+var(--cell-end))]";
    case "badges":
      return "w-[calc(--spacing(44)+var(--cell-end))] [&:lang(en)]:w-[calc(--spacing(57)+var(--cell-end))]";
    case "title":
      return "w-[calc(--spacing(50.5)+var(--cell-end))]";
  }
}

const cellClass =
  "border-b p-0 pr-(--cell-end) pl-3 last:[--cell-end:--spacing(3)] *:block *:truncate";

// app.css 的 hide-columns-* 按 data-hide 收
/** 列出一列第几个收 */
type HideStep = 1 | 2 | 3;

/** 画一列的名字; hide 是这一列第几个收, 不给时一直在, 这一列的格子也要写 */
export function TableHead({
  size,
  hide,
  children,
}: {
  size?: ColumnSize;
  hide?: HideStep;
  children: ReactNode;
}) {
  return (
    <th data-hide={hide} scope="col" className={clsx(cellClass, "h-10.25", widthClass(size))}>
      <Body as="span" strong>
        {children}
      </Body>
    </th>
  );
}

/** 画表格的内容 */
export function TableBody({ children }: { children: ReactNode }) {
  return <tbody>{children}</tbody>;
}

/** 画一行, 里面的 TableRowLink 标了 aria-current 时是选中的样子 */
export function TableRow({ children }: { children: ReactNode }) {
  return (
    <tr
      data-slot="table-row"
      className="relative not-has-aria-[current=true]:hover:bg-muted/50 has-aria-[current=true]:bg-accent"
    >
      {children}
    </tr>
  );
}

/** 画一格, 有标签的横着排成一行 */
export function TableCell({
  strong,
  tone,
  hide,
  children,
}: {
  strong?: boolean;
  tone?: "muted";
  hide?: HideStep;
  children?: ReactNode;
}) {
  return (
    <td
      data-hide={hide}
      className={clsx(
        cellClass,
        "h-11.25 has-data-[slot=badge]:*:flex has-data-[slot=badge]:*:items-center has-data-[slot=badge]:*:gap-2 has-data-[slot=table-cell-link]:*:overflow-visible has-data-[slot=table-cell-line]:py-3 has-data-[slot=table-row-link]:py-3 has-data-[slot=table-row-link]:*:flex-wrap has-data-[slot=table-row-link]:*:gap-y-1 has-data-[slot=table-cell-fill]:relative has-data-[slot=table-cell-fill]:z-1",
      )}
    >
      <Body as="span" strong={strong} tone={tone}>
        {children}
      </Body>
    </td>
  );
}

/** 画点得开的文字, 最多两行, 点这一行的哪里都算点它; 后面的标签挤得它不到 12 个字宽时换到下面 */
export function TableRowLink(props: Unstyled<ComponentProps<typeof Link>>) {
  return (
    <Link
      data-slot="table-row-link"
      {...props}
      className="line-clamp-2 max-w-max grow basis-42 whitespace-normal wrap-anywhere outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    />
  );
}

/** 画格子里另外点得开的链接, 点它不算点这一行; muted 是灰字、没有下划线的 */
export function TableCellLink({ muted, ...props }: Unstyled<LinkProps> & { muted?: boolean }) {
  return (
    <span data-slot="table-cell-link" className="relative z-1 flex w-fit">
      {muted ? (
        <Link
          {...props}
          className="rounded-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
        />
      ) : (
        <TextLink {...props} />
      )}
    </span>
  );
}

/** 画占满一格的灰字链接, 点这一格的哪里都算点它, 不算点这一行 */
export function TableCellFillLink(props: Unstyled<LinkProps>) {
  return (
    <Link
      data-slot="table-cell-fill"
      {...props}
      className="outline-none after:absolute after:inset-0 hover:text-foreground focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    />
  );
}

/** 画格子里的一行字, 有几行时格子变高 */
export function TableCellLine({ children }: { children: ReactNode }) {
  return (
    <span data-slot="table-cell-line" className="block truncate">
      {children}
    </span>
  );
}

/** 描述表格有几列: columns 是一直在的, hiddenColumns 是第 1、2、3 个收的各有几列 */
type GroupColumns = { columns: number; hiddenColumns: readonly number[] };

/** 画一组行的外框: 灰底的标题一行, 下面是展开时的行 */
function GroupFrame({
  columns,
  hiddenColumns,
  head,
  open,
  children,
}: GroupColumns & {
  head: ReactNode;
  open: boolean;
  children: ReactNode;
}) {
  return (
    <tbody>
      <tr className="relative">
        <th
          data-slot="table-group-head"
          scope="rowgroup"
          colSpan={columns}
          className="h-10.25 border-b bg-muted p-0"
        >
          {/* 标题用满一整行, 不只占这一格 */}
          <div className="absolute inset-0">{head}</div>
        </th>
        {/* 每一档收起的列各占一格, 不然收起以后 colSpan 会多撑出空列 */}
        {hiddenColumns.map((span, index) => {
          const step = index + 1;
          return (
            <td key={step} data-hide={step} colSpan={span} className="border-b bg-muted p-0" />
          );
        })}
      </tr>
      {open && children}
    </tbody>
  );
}

/** 画分组标题的箭头 */
function GroupArrow({ open }: { open: boolean }) {
  const Arrow = open ? ChevronDownIcon : ChevronRightIcon;
  return <Arrow className="size-4 shrink-0 text-muted-foreground" />;
}

/** 画能收起的一组行, 点标题那一行的哪里都行 */
export function TableGroup({
  columns,
  hiddenColumns,
  name,
  count,
  open,
  onOpenChange,
  children,
}: GroupColumns & {
  name: string;
  count: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <GroupFrame
      columns={columns}
      hiddenColumns={hiddenColumns}
      open={open}
      head={
        <button
          type="button"
          aria-expanded={open}
          className="flex h-10 w-full items-center gap-2 px-3 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
          onClick={() => onOpenChange(!open)}
        >
          <GroupArrow open={open} />
          <span className="flex min-w-0 *:truncate">
            <Body as="span" strong>
              {name}
            </Body>
          </span>
          <Body as="span" tone="muted">
            {count}
          </Body>
        </button>
      }
    >
      {children}
    </GroupFrame>
  );
}

/** 画标题是链接的一组行, 只有点箭头才收起; detail 是标题后面的标签和链接 */
export function TableLinkGroup({
  columns,
  hiddenColumns,
  name,
  to,
  detail,
  open,
  onOpenChange,
  children,
}: GroupColumns & {
  name: string;
  to: string;
  detail: ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <GroupFrame
      columns={columns}
      hiddenColumns={hiddenColumns}
      open={open}
      head={
        <div className="flex h-10 items-center gap-2 px-3 *:not-[a]:shrink-0">
          <button
            type="button"
            aria-expanded={open}
            aria-label={open ? t("web.list.collapse") : t("web.list.expand")}
            className="relative rounded-sm outline-none after:absolute after:-inset-2 focus-visible:ring-2 focus-visible:ring-ring/50 hover:*:text-foreground"
            onClick={() => onOpenChange(!open)}
          >
            <GroupArrow open={open} />
          </button>
          <Link
            to={to}
            className="z-1 flex min-w-0 rounded-xs outline-none *:truncate focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            <Body as="span" strong>
              {name}
            </Body>
          </Link>
          {detail}
        </div>
      }
    >
      {children}
    </GroupFrame>
  );
}
