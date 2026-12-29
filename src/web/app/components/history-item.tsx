import { type CardState, cardStateName } from "#core/domain/card.ts";
import { type TaskState, taskStateName } from "#core/domain/task.ts";
import type { HistoryRow } from "#core/store/db/history.ts";
import { ListFoldItem, ListItem, ListItemLabel } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";

// 状态历史里的一行

/** 描述是谁的状态历史 */
export type HistoryKind = "card" | "task";

/** 返回历史里记下的状态的名称 */
function stateName(kind: HistoryKind, state: string): string {
  switch (kind) {
    case "card":
      return cardStateName(state as CardState);
    case "task":
      return taskStateName(state as TaskState);
  }
}

/** 把时间写成本地的月日时分 */
function shortTime(iso: string): string {
  // 瑞典的写法正好是 2026-12-08 04:21:33
  return new Date(iso).toLocaleString("sv-SE").slice(5, 16);
}

/** 画一次状态变化, 原因放不下时点这一行展开 */
export function HistoryItem({
  kind,
  row: { from_state: from, to_state: to, message, at },
}: {
  kind: HistoryKind;
  row: Pick<HistoryRow, "from_state" | "to_state" | "message" | "at">;
}) {
  const change = from === null ? "" : `${stateName(kind, from)} → `;
  const label = (
    <>
      <ListItemLabel>
        <Body as="span" tone="muted">
          {shortTime(at)}
        </Body>
      </ListItemLabel>
      <ListItemLabel>
        <Body as="span" strong>
          {`${change}${stateName(kind, to)}`}
        </Body>
      </ListItemLabel>
    </>
  );
  if (!message) return <ListItem>{label}</ListItem>;
  return (
    <ListFoldItem label={label}>
      <Body as="span" tone="muted">
        {message}
      </Body>
    </ListFoldItem>
  );
}
