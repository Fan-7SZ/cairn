import { PlusIcon } from "lucide-react";
import type { ListedCheckRecord } from "#core/services/check-records.ts";
import { t } from "#core/utils/i18n.ts";
import { checkUrl } from "../files.ts";
import { LinkButton } from "../ui/button.tsx";
import { List, ListEmpty } from "../ui/list.tsx";
import { LockHint } from "../ui/lock-hint.tsx";
import {
  Section,
  SectionActions,
  SectionCount,
  SectionHeader,
  SectionTitle,
} from "../ui/section.tsx";
import { CheckRecordItem } from "./check-record-item.tsx";

// 核对记录一整节

/** 画核对记录, owner 是它们所属页面的地址 */
export function CheckRecordSection({
  owner,
  records,
  canAdd = false,
  lock,
}: {
  owner: string;
  records: ListedCheckRecord[];
  canAdd?: boolean;
  /** 锁上的原因 */
  lock?: string;
}) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.section.checkRecords")}</SectionTitle>
        {records.length > 0 && <SectionCount>{records.length}</SectionCount>}
        {lock && <LockHint reason={lock} />}
        {canAdd && (
          <SectionActions>
            <LinkButton variant="outline" size="sm" to={`${owner}/checks/new`}>
              <PlusIcon />
              {t("web.dialog.add")}
            </LinkButton>
          </SectionActions>
        )}
      </SectionHeader>
      <List>
        {records.map((record) => {
          const { path, file, ...shown } = record;
          return <CheckRecordItem key={path} to={checkUrl(owner, record)} {...shown} />;
        })}
        {records.length === 0 && <ListEmpty>{t("web.list.none")}</ListEmpty>}
      </List>
    </Section>
  );
}
