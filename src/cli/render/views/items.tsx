import { Text } from "ink";
import type { ReactNode } from "react";
import type { Item } from "../../../domain/items.ts";
import type { Material } from "../../../domain/materials.ts";
import { t } from "../../../utils/i18n.ts";
import { ListItem, ListItemContent, ListItemTitle } from "./shared/list.tsx";
import { renderPage } from "./shared/page.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableColumns,
  TableRow,
} from "./shared/table.tsx";
import { Tag, Wrapped } from "./shared/units.tsx";

// 列表项、资料的 Ink 视图和列表命令的输出

/** 画出一截列表项的字: 有 tag 时前面带 [tag] */
export function ItemLabel({ item }: { item: Item }) {
  if (typeof item === "string") return <Text>{item}</Text>;
  return (
    <Text>
      <Tag>{item.tag}</Tag> {item.text}
    </Text>
  );
}

/** 画出一项资料的字: [tag]、来源、描述, 没有的不占位置 */
export function MaterialLabel({ material }: { material: Material }) {
  const { source, description, tag } = material;
  return (
    <Text>
      {tag !== undefined && (
        <>
          <Tag>{tag}</Tag>{" "}
        </>
      )}
      {source}
      {description !== undefined && (
        <>
          {" "}
          <Text dimColor>{description}</Text>
        </>
      )}
    </Text>
  );
}

/** 画出列表里的一项资料 */
export function MaterialItem({ material }: { material: Material }) {
  return (
    <ListItem>
      <ListItemContent>
        <ListItemTitle>
          <MaterialLabel material={material} />
        </ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出带序号的表格, 一行都没有时画出提示 */
function NumberedTable({ rows, empty }: { rows: ReactNode[]; empty: string }) {
  if (rows.length === 0) {
    return <Wrapped>{empty}</Wrapped>;
  }
  return (
    <Table>
      <TableColumns>
        <TableColumn />
        <TableColumn wrap={1} />
      </TableColumns>
      <TableBody>
        {rows.map((row, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: 条目可以重复, 只能按位置区分
          <TableRow key={i}>
            <TableCell>{i + 1}</TableCell>
            <TableCell>{row}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** 画出带序号的资料表格, 没有资料时画出提示 */
export function MaterialTable({ materials, empty }: { materials: Material[]; empty: string }) {
  // biome-ignore lint/suspicious/noArrayIndexKey: 同一份文档可以登记两次, 只能按位置区分
  const rows = materials.map((m, i) => <MaterialLabel key={i} material={m} />);
  return <NumberedTable rows={rows} empty={empty} />;
}

/** 把资料命令的列表画成字符串 */
export function renderMaterials(
  materials: Material[],
  addHint: string,
  columns: number | undefined,
): string {
  const empty = t("common.material.empty", { command: addHint });
  return renderPage(<MaterialTable materials={materials} empty={empty} />, columns);
}

/** 把验收标准、验证方式、怎样算达成的列表画成字符串 */
export function renderItems(items: Item[], addHint: string, columns: number | undefined): string {
  const empty = t("common.list.empty", { command: addHint });
  // biome-ignore lint/suspicious/noArrayIndexKey: 条目可以重复, 只能按位置区分
  const rows = items.map((item, i) => <ItemLabel key={i} item={item} />);
  return renderPage(<NumberedTable rows={rows} empty={empty} />, columns);
}
