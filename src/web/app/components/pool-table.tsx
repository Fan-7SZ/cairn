import { useParams } from "react-router";
import { cardTypeName } from "#core/domain/card.ts";
import type { PoolListRow } from "#core/services/web-lists.ts";
import { currentLanguage, t } from "#core/utils/i18n.ts";
import { briefIds } from "../list-view.ts";
import { epicLabel } from "../pool-list.ts";
import {
  Table,
  TableCell,
  TableGroup,
  TableHead,
  TableHeader,
  TableRow,
  TableRowLink,
} from "../ui/table.tsx";
import type { GroupedRows } from "./list-page.tsx";
import { AssignmentBadge, CardStateBadge, MarkBadge } from "./state-badge.tsx";
import { VersionName } from "./version-cell.tsx";

// 卡片列表页的表格, 按状态排时「状态」一列换成「分组」

const COLUMNS = 3;
/** 先收「依赖」「关联」, 再收「类型」, 最后收「版本」 */
const HIDDEN_COLUMNS = [2, 1, 1];

/** 画确认中的卡片核得怎样, 别的状态不画 */
function CheckBadge({ card: { state, assignment } }: { card: PoolListRow }) {
  if (state !== "validating") return null;
  if (assignment === null) return <MarkBadge mark="unchecked" />;
  return <AssignmentBadge assignment={assignment} />;
}

/** 画状态之外的标签: 推迟过的, 确认中的核得怎样 */
function CardMarks({ card }: { card: PoolListRow }) {
  return (
    <>
      {card.delayed && <MarkBadge mark="delayed" />}
      <CheckBadge card={card} />
    </>
  );
}

/** 画一张卡片 */
function PoolRow({
  card,
  byState,
  linkProps,
}: {
  card: PoolListRow;
  byState: boolean;
  linkProps: GroupedRows<PoolListRow>["linkProps"];
}) {
  const { project } = useParams();
  return (
    <TableRow>
      <TableCell strong>{card.id}</TableCell>
      <TableCell>
        <TableRowLink to={`/${project}/cards/${card.id}`} {...linkProps(card.id)}>
          {card.title}
        </TableRowLink>
        {byState && <CardMarks card={card} />}
      </TableCell>
      <TableCell hide={2} tone="muted">
        {card.type && cardTypeName(card.type, currentLanguage())}
      </TableCell>
      {byState ? (
        <TableCell tone="muted">{epicLabel(card.epic)}</TableCell>
      ) : (
        <TableCell>
          <CardStateBadge state={card.state} />
          <CardMarks card={card} />
        </TableCell>
      )}
      <TableCell hide={3}>
        <VersionName version={card.version} />
      </TableCell>
      <TableCell hide={1} tone="muted">
        {briefIds(card.blockers)}
      </TableCell>
      <TableCell hide={1} tone="muted">
        {briefIds(card.links)}
      </TableCell>
    </TableRow>
  );
}

/** 画卡片列表页的表格 */
export function PoolTable({
  by,
  groups,
  closed,
  onOpenChange,
  linkProps,
}: GroupedRows<PoolListRow>) {
  const byState = by === "state";
  return (
    <Table layout="cards">
      <TableHeader pinned>
        <TableHead size="id">{t("web.lists.id")}</TableHead>
        <TableHead>{t("web.text.title")}</TableHead>
        <TableHead hide={2} size="word">
          {t("web.property.type")}
        </TableHead>
        <TableHead size="badges">
          {byState ? t("web.property.epic") : t("web.property.state")}
        </TableHead>
        <TableHead hide={3} size="word">
          {t("web.property.version")}
        </TableHead>
        <TableHead hide={1} size="ids">
          {t("web.lists.blockedBy")}
        </TableHead>
        <TableHead hide={1} size="ids">
          {t("web.property.links")}
        </TableHead>
      </TableHeader>
      {groups.map(({ value, label, rows }) => (
        <TableGroup
          key={value}
          columns={COLUMNS}
          hiddenColumns={HIDDEN_COLUMNS}
          name={label}
          count={rows.length}
          open={!closed.includes(value)}
          onOpenChange={(open) => onOpenChange(value, open)}
        >
          {rows.map((card) => (
            <PoolRow key={card.id} card={card} byState={byState} linkProps={linkProps} />
          ))}
        </TableGroup>
      ))}
    </Table>
  );
}
