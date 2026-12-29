import { useState } from "react";
import type { HistoryRow } from "#core/store/db/history.ts";
import { t } from "#core/utils/i18n.ts";
import { List, ListEmpty, ListMore } from "../ui/list.tsx";
import { Section, SectionCount, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { HistoryItem, type HistoryKind } from "./history-item.tsx";

// 状态历史一整节

const LIMIT = 3;

type Row = Pick<HistoryRow, "id" | "from_state" | "to_state" | "message" | "at">;

/** 画状态历史的列表, 最近的在前, 超过三条先收起; rows 照记下的先后给 */
export function HistoryList({ kind, rows }: { kind: HistoryKind; rows: Row[] }) {
  const [open, setOpen] = useState(false);
  const shown = rows.toReversed().slice(0, open ? rows.length : LIMIT);
  return (
    <List>
      {shown.map((row) => (
        <HistoryItem key={row.id} kind={kind} row={row} />
      ))}
      {rows.length === 0 && <ListEmpty>{t("web.list.none")}</ListEmpty>}
      {rows.length > LIMIT && <ListMore open={open} onClick={() => setOpen(!open)} />}
    </List>
  );
}

/** 画状态历史一整节 */
export function HistorySection({ kind, rows }: { kind: HistoryKind; rows: Row[] }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.section.history")}</SectionTitle>
        {rows.length > 0 && <SectionCount>{rows.length}</SectionCount>}
      </SectionHeader>
      <HistoryList kind={kind} rows={rows} />
    </Section>
  );
}
