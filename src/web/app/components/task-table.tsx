import { useParams } from "react-router";
import type { TaskListRow } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { briefIds } from "../list-view.ts";
import { cardLabel } from "../task-list.ts";
import {
  Table,
  TableCell,
  TableCellFillLink,
  TableCellLine,
  TableGroup,
  TableHead,
  TableHeader,
  TableLinkGroup,
  TableRow,
  TableRowLink,
} from "../ui/table.tsx";
import type { GroupedRows } from "./list-page.tsx";
import {
  AssignmentBadge,
  CardStateBadge,
  MarkBadge,
  TaskFlagBadge,
  TaskStateBadge,
} from "./state-badge.tsx";
import { VersionName } from "./version-cell.tsx";

// Task 页的表格, 按卡片排时「卡片」一列换成「状态」

/** 取这种排法有几列: 先收「依赖」, 再收「卡片」, 「状态」不收 */
function groupColumns(byCard: boolean) {
  return byCard ? { columns: 4, hiddenColumns: [1] } : { columns: 3, hiddenColumns: [1, 1] };
}

/** 画现在为什么开始不了, 两样原因都有时分两行 */
function StartGapsCell({ task: { card, startGaps } }: { task: TaskListRow }) {
  if (startGaps === undefined) return <TableCell hide={1} />;
  const { blockedBy, cardNotDeveloping } = startGaps;
  return (
    <TableCell hide={1} tone="muted">
      {blockedBy.length > 0 && <TableCellLine>{briefIds(blockedBy)}</TableCellLine>}
      {cardNotDeveloping && (
        <TableCellLine>{t("web.gap.cardNotDeveloping", { id: card.id })}</TableCellLine>
      )}
    </TableCell>
  );
}

/** 画谁在做、核得怎样, 验证中还没标过的写未核对 */
function AssigneeCell({ task: { state, assignment } }: { task: TaskListRow }) {
  return (
    <TableCell>
      {assignment && <AssignmentBadge assignment={assignment} />}
      {!assignment && state === "verifying" && <MarkBadge mark="unchecked" />}
    </TableCell>
  );
}

/** 画一个 Task */
function TaskRow({
  task,
  byCard,
  linkProps,
}: {
  task: TaskListRow;
  byCard: boolean;
  linkProps: GroupedRows<TaskListRow>["linkProps"];
}) {
  const { project } = useParams();
  const { id, title, state, flag, card } = task;
  const url = `/${project}/tasks/${id}`;
  return (
    <TableRow>
      <TableCell strong>{id}</TableCell>
      <TableCell>
        <TableRowLink to={url} {...linkProps(id)}>
          {title}
        </TableRowLink>
        {flag && <TaskFlagBadge flag={flag} to={url} />}
      </TableCell>
      {byCard ? (
        <TableCell>
          <TaskStateBadge state={state} />
        </TableCell>
      ) : (
        <TableCell hide={2} tone="muted">
          <TableCellFillLink to={`/${project}/cards/${card.id}`}>
            {cardLabel(card)}
          </TableCellFillLink>
        </TableCell>
      )}
      <StartGapsCell task={task} />
      <AssigneeCell task={task} />
    </TableRow>
  );
}

/** 画 Task 的表格 */
export function TaskTable({
  by,
  groups,
  closed,
  onOpenChange,
  linkProps,
}: GroupedRows<TaskListRow>) {
  const { project } = useParams();
  const byCard = by === "card";
  return (
    <Table layout={byCard ? "tasksByCard" : "tasks"}>
      <TableHeader pinned>
        <TableHead size="id">{t("web.lists.id")}</TableHead>
        <TableHead>{t("web.text.title")}</TableHead>
        {byCard ? (
          <TableHead size="badge">{t("web.property.state")}</TableHead>
        ) : (
          <TableHead hide={2} size="title">
            {t("web.property.card")}
          </TableHead>
        )}
        <TableHead hide={1} size="phrase">
          {t("web.lists.blockedBy")}
        </TableHead>
        <TableHead size="longBadge">{t("web.lists.assignee")}</TableHead>
      </TableHeader>
      {groups.map(({ value, label, rows }) => {
        const group = {
          ...groupColumns(byCard),
          name: label,
          open: !closed.includes(value),
          onOpenChange: (open: boolean) => onOpenChange(value, open),
          children: rows.map((task) => (
            <TaskRow key={task.id} task={task} byCard={byCard} linkProps={linkProps} />
          )),
        };
        if (!byCard) return <TableGroup key={value} {...group} count={rows.length} />;
        const { card } = rows[0];
        return (
          <TableLinkGroup
            key={value}
            {...group}
            to={`/${project}/cards/${card.id}`}
            detail={
              <>
                <CardStateBadge state={card.state} />
                <VersionName version={card.version} />
              </>
            }
          />
        );
      })}
    </Table>
  );
}
