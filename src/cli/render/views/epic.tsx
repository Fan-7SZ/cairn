import type { EpicSummary } from "../../../services/epics.ts";
import { t } from "../../../utils/i18n.ts";
import { renderWidePage } from "./shared/page.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableColumns,
  TableRow,
} from "./shared/table.tsx";
import { Id } from "./shared/units.tsx";

// 分组的 Ink 视图

/** 把 epic ls 的表格画成字符串 */
export function renderEpicList(epics: EpicSummary[], columns: number | undefined): string {
  if (epics.length === 0) {
    return t("epic.empty");
  }
  return renderWidePage(
    <Table>
      <TableColumns>
        <TableColumn>{t("epic.column.id")}</TableColumn>
        <TableColumn>{t("epic.column.name")}</TableColumn>
        <TableColumn wrap={10}>{t("epic.column.description")}</TableColumn>
        <TableColumn>{t("epic.column.cards")}</TableColumn>
      </TableColumns>
      <TableBody>
        {epics.map((e) => (
          <TableRow key={e.id}>
            <TableCell>
              <Id>{e.id}</Id>
            </TableCell>
            <TableCell>{e.name}</TableCell>
            <TableCell>{e.description ?? ""}</TableCell>
            <TableCell>{e.cards}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>,
    columns,
  );
}
