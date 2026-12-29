import { useParams } from "react-router";
import type { RowVersion } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { TableCellLink } from "../ui/table.tsx";
import { Body } from "../ui/text.tsx";
import { openVersionLabel } from "../version-field.ts";

/** 画版本, 点编号、版本号到那个版本; 没有版本时不画 */
export function VersionName({ version }: { version: RowVersion }) {
  const { project } = useParams();
  switch (version?.kind) {
    case undefined:
      return null;
    case "product":
      return (
        <Body as="span" tone="muted">
          {t("web.property.productLayer")}
        </Body>
      );
    case "unreleased":
      return (
        <TableCellLink to={`/${project}/versions/${version.id}`}>
          {openVersionLabel(version)}
        </TableCellLink>
      );
    case "released":
      return (
        <TableCellLink muted to={`/${project}/versions/${version.id}`}>
          <Body as="span">{version.number}</Body>
        </TableCellLink>
      );
  }
}
