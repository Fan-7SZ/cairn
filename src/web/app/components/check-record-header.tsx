import type { ListedCheckRecord } from "#core/services/check-records.ts";
import { t } from "#core/utils/i18n.ts";
import { checkUrl } from "../files.ts";
import { Badge } from "../ui/badge.tsx";
import { LinkButton } from "../ui/button.tsx";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderBar,
  PageHeaderParent,
  PageHeaderPath,
  PageHeaderStep,
} from "../ui/page-header.tsx";
import { Body } from "../ui/text.tsx";
import { OpenInEditorButton } from "./open-in-editor-button.tsx";

// 看一轮核对记录的页头

/** 返回一份核对记录的名字, 文件名认不出轮次的写文件名 */
export function checkRecordName(record: ListedCheckRecord): string {
  return "round" in record ? t("web.list.round", { round: record.round }) : record.name;
}

/** 画属于谁、第几轮和按钮, owner 是所属页面的地址和名字 */
export function CheckRecordHeader({
  owner,
  record,
  editable,
}: {
  owner: { url: string; name: string };
  record: ListedCheckRecord;
  editable: boolean;
}) {
  return (
    <PageHeader>
      <PageHeaderBar>
        <PageHeaderPath>
          <PageHeaderParent to={owner.url}>{owner.name}</PageHeaderParent>
          <PageHeaderStep>{t("web.page.check")}</PageHeaderStep>
          <PageHeaderStep current>{checkRecordName(record)}</PageHeaderStep>
          {"date" in record && (
            <Body as="span" tone="muted">
              {record.date}
            </Body>
          )}
          {record.from && (
            <Badge variant="outline">{t("web.list.from", { version: record.from })}</Badge>
          )}
        </PageHeaderPath>
        <PageHeaderActions>
          <OpenInEditorButton path={record.path} />
          {editable && (
            <LinkButton variant="outline" to={`${checkUrl(owner.url, record)}/edit`}>
              {t("web.list.edit")}
            </LinkButton>
          )}
        </PageHeaderActions>
      </PageHeaderBar>
    </PageHeader>
  );
}
