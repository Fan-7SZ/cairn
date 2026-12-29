import { Text } from "ink";
import { assigneeName } from "../../../domain/assignee.ts";
import { cardStateName, cardTypeName } from "../../../domain/card.ts";
import type { EpicHead } from "../../../services/epics.ts";
import type { PoolGroup, PoolRow } from "../../../services/pool.ts";
import { currentLanguage, t } from "../../../utils/i18n.ts";
import { idSummary } from "../relations.ts";
import { Page, renderWidePage } from "./shared/page.tsx";
import {
  Section,
  SectionContent,
  SectionDescription,
  SectionHeader,
  SectionTitle,
} from "./shared/section.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableColumns,
  TableRow,
} from "./shared/table.tsx";
import { Arrow, Badge, Id } from "./shared/units.tsx";

// 待办池的 Ink 视图

/** 画出一个分组里的卡片表格 */
function PoolTable({ rows }: { rows: PoolRow[] }) {
  return (
    <Table>
      <TableColumns>
        <TableColumn>{t("pool.column.id")}</TableColumn>
        <TableColumn>{t("pool.column.type")}</TableColumn>
        <TableColumn wrap={5}>{t("pool.column.title")}</TableColumn>
        <TableColumn>{t("pool.column.state")}</TableColumn>
        <TableColumn>{t("pool.column.version")}</TableColumn>
        <TableColumn wrap={5}>{t("pool.column.blockedBy")}</TableColumn>
        <TableColumn wrap={5}>{t("pool.column.links")}</TableColumn>
      </TableColumns>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell>
              <Id>{row.id}</Id>
            </TableCell>
            <TableCell>
              {row.type === null ? "—" : cardTypeName(row.type, currentLanguage())}
            </TableCell>
            <TableCell>{row.title}</TableCell>
            <TableCell>
              <Text>
                <Badge>{cardStateName(row.state)}</Badge>
                {row.assignment !== null && (
                  <>
                    {" "}
                    <Badge>{assigneeName(row.assignment)}</Badge>
                  </>
                )}
              </Text>
            </TableCell>
            <TableCell>{row.version ?? ""}</TableCell>
            <TableCell>{idSummary(row.blockers)}</TableCell>
            <TableCell>{idSummary(row.links)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** 画出一个分组段 */
function EpicSection({ epic, rows }: { epic: NonNullable<EpicHead>; rows: PoolRow[] }) {
  return (
    <Section gap={1}>
      <SectionHeader>
        <SectionTitle>
          <Arrow />
          {"  "}
          <Id bold>{epic.id}</Id> <Text bold>{epic.name}</Text>
        </SectionTitle>
        {epic.description != null && (
          <SectionDescription paddingLeft={3}>{epic.description}</SectionDescription>
        )}
      </SectionHeader>
      <SectionContent bars>
        <PoolTable rows={rows} />
      </SectionContent>
    </Section>
  );
}

/** 把待办池画成字符串 */
export function renderPool(groups: PoolGroup[], columns: number | undefined): string {
  //排除掉无rows的分组
  const shown = groups.filter((g) => g.rows.length > 0);

  if (shown.length === 0) {
    return t("pool.empty");
  }
  return renderWidePage(
    <Page>
      {shown.map(({ epic, rows }) =>
        epic === null ? (
          <Section key="">
            <SectionHeader divider />
            <SectionContent>
              <PoolTable rows={rows} />
            </SectionContent>
          </Section>
        ) : (
          <EpicSection key={epic.id} epic={epic} rows={rows} />
        ),
      )}
    </Page>,
    columns,
  );
}
