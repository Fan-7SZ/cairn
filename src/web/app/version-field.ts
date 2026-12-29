import { sortVersions, type VersionType, versionTypeRank } from "#core/domain/version.ts";
import type { RowVersion } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import type { Choice, ListField } from "./list-view.ts";

// 现状、卡片列表页、Task 页共用的版本写法, 两个列表页的先后和「版本」筛选

/** 返回没发布的版本在列表里的写法: 编号加类型的字母 */
export function openVersionLabel({ id, type }: { id: string; type: VersionType }): string {
  return `${id} ${type.toUpperCase()}`;
}

/** 返回一行按版本类型排在第几 */
export function versionRank(version: RowVersion): number {
  return versionTypeRank(version?.kind === "unreleased" ? version.type : null);
}

/** 返回一行的版本在筛选里是哪个值 */
function valueFrom(version: RowVersion): string {
  switch (version?.kind) {
    case undefined:
      return "none";
    case "product":
      return "product";
    case "unreleased":
    case "released":
      return version.id;
  }
}

/** 从行里取出已发布的版本, 按版本号从大到小 */
function releasedChoices(versions: RowVersion[]): Choice[] {
  const released = new Map(
    versions.flatMap((version) => (version?.kind === "released" ? [[version.id, version]] : [])),
  );
  return sortVersions([...released.values()]).map(({ id, number }) => ({
    value: id,
    label: number,
    ended: true,
  }));
}

/** 生成「版本」筛选; focused 是聚焦的版本从新到旧, 没聚焦的选不了 */
export function versionField<Row>(
  rows: Row[],
  focused: string[],
  versionOf: (row: Row) => RowVersion,
): ListField<Row> {
  return {
    key: "version",
    name: t("web.property.version"),
    choices: [
      ...focused.map((id) => ({ value: id, label: id })),
      { value: "product", label: t("web.property.productLayer") },
      { value: "none", label: t("web.lists.noVersion") },
      ...releasedChoices(rows.map(versionOf)),
    ],
    valueFrom: (row) => valueFrom(versionOf(row)),
  };
}
