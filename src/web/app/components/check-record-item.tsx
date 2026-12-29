import { t } from "#core/utils/i18n.ts";
import { Badge } from "../ui/badge.tsx";
import { ListItem, ListItemEnd, ListItemLink } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";

// 核对记录列表里的一行

/** 描述一份核对记录, 文件名认不出轮次和日期的只有 name */
type CheckRecordName = { round: number; date: string } | { name: string };

/** 画一份核对记录, 整行能点; from 是合并前它属于哪个版本 */
export function CheckRecordItem({
  to,
  from,
  ...record
}: { to: string; from?: string } & CheckRecordName) {
  return (
    <ListItem interactive>
      <ListItemLink to={to}>
        <Body as="span" strong>
          {"name" in record ? record.name : t("web.list.round", { round: record.round })}
        </Body>
      </ListItemLink>
      {from && <Badge variant="outline">{t("web.list.from", { version: from })}</Badge>}
      {"date" in record && (
        <ListItemEnd>
          <Body as="span" tone="muted">
            {record.date.slice(5)}
          </Body>
        </ListItemEnd>
      )}
    </ListItem>
  );
}
