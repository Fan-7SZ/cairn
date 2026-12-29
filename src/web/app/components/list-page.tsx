import type { ReactNode } from "react";
import { useKeptScroll } from "../kept-scroll.ts";
import {
  filterRows,
  groupRows,
  type ListShape,
  type RowGroup,
  toggled,
  useListView,
  withoutFilters,
} from "../list-view.ts";
import { type PreviewLinkProps, usePreview } from "../preview.ts";
import { useDetailWidth } from "../saved-layout.ts";
import { List, ListEmpty } from "../ui/list.tsx";
import { PageColumns, PageDetail, PageList, PageTop } from "../ui/page.tsx";
import { PageHeader, PageHeaderTitle } from "../ui/page-header.tsx";
import { ClearFilters, ListToolbar } from "./list-toolbar.tsx";

/** 描述表格要画的: 按哪一项分的组, 哪些组收起了 */
export type GroupedRows<Row> = {
  by: string;
  groups: RowGroup<Row>[];
  closed: string[];
  onOpenChange: (group: string, open: boolean) => void;
  /** 返回一行的链接要接的, 点了在右边预览 */
  linkProps: (id: string) => PreviewLinkProps;
};

/** 画卡片列表、Task 这样的一页: 标题和筛选固定在上面, 下面是分好组的表格, 由 children 画; 右边是正在预览的一条, 由 renderPreview 画 */
export function ListPage<Row extends { id: string }, Previewed extends { id: string }>({
  title,
  shape,
  rows,
  empty,
  noMatch,
  preview,
  previewWidth,
  renderPreview,
  children,
}: {
  title: string;
  shape: ListShape<Row>;
  rows: Row[];
  /** 一行都没有时写的 */
  empty: string;
  /** 筛选以后没有时写的 */
  noMatch: string;
  /** 正在预览的一条 */
  preview: Previewed | undefined;
  /** 打开时预览占两栏的百分之几 */
  previewWidth: number;
  renderPreview: (previewed: Previewed, onClose: () => void) => ReactNode;
  children: (grouped: GroupedRows<Row>) => ReactNode;
}) {
  const scroller = useKeptScroll();
  const { view, change } = useListView(shape);
  const { linkProps, close } = usePreview(preview?.id, change);
  const [detailWidth, setDetailWidth] = useDetailWidth("preview", previewWidth);
  const groups = groupRows(filterRows(rows, shape, view), shape, view);
  const clear = <ClearFilters onClick={() => change(withoutFilters)} />;
  return (
    <PageColumns detailWidth={detailWidth} onDetailWidthChange={setDetailWidth} detailHides>
      <PageList scrollRef={scroller}>
        <title>{title}</title>
        <PageTop>
          <PageHeader>
            <PageHeaderTitle>{title}</PageHeaderTitle>
          </PageHeader>
          <ListToolbar shape={shape} rows={rows} view={view} onChange={change} />
        </PageTop>
        {groups.length > 0 ? (
          children({
            by: view.by,
            groups,
            closed: view.closed,
            onOpenChange: (group, open) =>
              change((now) => ({ ...now, closed: toggled(now.closed, group, !open) })),
            linkProps,
          })
        ) : (
          <List>
            {rows.length === 0 ? (
              <ListEmpty>{empty}</ListEmpty>
            ) : (
              <ListEmpty action={clear}>{noMatch}</ListEmpty>
            )}
          </List>
        )}
      </PageList>
      {preview && <PageDetail current={preview.id}>{renderPreview(preview, close)}</PageDetail>}
    </PageColumns>
  );
}
