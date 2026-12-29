import type { ToCheck } from "#core/services/check-records.ts";
import type { HistoryKind } from "#core/store/db/history.ts";
import { t } from "#core/utils/i18n.ts";
import { PageAside } from "../ui/page.tsx";
import { Section, SectionHeader, SectionPlainText, SectionTitle } from "../ui/section.tsx";
import { Body } from "../ui/text.tsx";
import type { ItemKind } from "./content-dialogs.tsx";
import { ItemSection } from "./content-sections.tsx";

// 核对记录右边的一列: 核对时对照的内容

function itemKind(kind: HistoryKind): ItemKind {
  switch (kind) {
    case "card":
      return "acceptance";
    case "task":
      return "verification";
    case "version":
      return "criteria";
  }
}

function GoalSection({ goal }: { goal: string }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.text.goal")}</SectionTitle>
      </SectionHeader>
      <SectionPlainText>
        <Body tone={goal === "" ? "muted" : undefined}>
          {goal === "" ? t("web.text.noGoal") : goal}
        </Body>
      </SectionPlainText>
    </Section>
  );
}

/** 画要核的条目或目标, owner 是所属页面的地址, files 是里面写到的真有的文件, newTab 时文件开新标签页 */
export function CheckRecordAside({
  kind,
  owner,
  files,
  newTab,
  toCheck,
}: {
  kind: HistoryKind;
  owner: string;
  files: string[];
  newTab?: boolean;
  toCheck: ToCheck;
}) {
  return (
    <PageAside>
      {"items" in toCheck ? (
        <ItemSection
          kind={itemKind(kind)}
          owner={owner}
          files={files}
          newTab={newTab}
          items={toCheck.items}
        />
      ) : (
        <GoalSection goal={toCheck.goal} />
      )}
    </PageAside>
  );
}
