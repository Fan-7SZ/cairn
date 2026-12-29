import type { HistoryRow } from "#core/store/db/history.ts";
import { t } from "#core/utils/i18n.ts";
import { Section, SectionHeader, SectionText, SectionTitle } from "../ui/section.tsx";

// 结束时写的结论、废弃原因一整节

function endingTitle(state: string): string | undefined {
  switch (state) {
    case "done":
      return t("web.section.conclusion");
    case "dropped":
      return t("web.section.dropReason");
  }
}

/** 画卡片、Task 的结论或废弃原因, 没结束的不画; rows 是它的状态历史, 最后一条就是怎么结束的 */
export function ConclusionSection({
  state,
  rows,
}: {
  state: string;
  rows: Pick<HistoryRow, "message">[];
}) {
  const title = endingTitle(state);
  const message = rows.at(-1)?.message;
  if (!title || !message) return null;
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{title}</SectionTitle>
      </SectionHeader>
      <SectionText>{message}</SectionText>
    </Section>
  );
}
