import {
  CARD_STATES,
  CARD_TYPES,
  cardStateName,
  cardTypeName,
  TERMINAL_STATES,
} from "#core/domain/card.ts";
import type { PoolListRow } from "#core/services/web-lists.ts";
import { currentLanguage, t } from "#core/utils/i18n.ts";
import type { ListField, ListShape } from "./list-view.ts";
import { versionField, versionRank } from "./version-field.ts";

// 卡片列表页能怎么排、怎么筛

/** 描述卡片列表页读到的数据 */
export type PoolData = {
  rows: PoolListRow[];
  /** 全部的分组, 按显示的先后 */
  epics: { id: string; name: string }[];
  /** 聚焦的版本, 从新到旧 */
  focused: string[];
};

/** 返回分组显示的名称, 未分组是 null */
export function epicLabel(epic: PoolListRow["epic"]): string {
  return epic === null ? t("web.dialog.epic.none") : `${epic.id} ${epic.name}`;
}

/** 生成「分组」这一项, 未分组的在最后 */
function epicField(epics: PoolData["epics"]): ListField<PoolListRow> {
  return {
    key: "epic",
    name: t("web.property.epic"),
    choices: [
      ...epics.map((epic) => ({ value: epic.id, label: epicLabel(epic) })),
      { value: "none", label: epicLabel(null) },
    ],
    valueFrom: ({ epic }) => epic?.id ?? "none",
  };
}

/** 生成「状态」这一项: 快做完的在前, 已结束的在最后 */
function stateField(): ListField<PoolListRow> {
  const open = CARD_STATES.filter((state) => !TERMINAL_STATES.includes(state)).toReversed();
  return {
    key: "state",
    name: t("web.property.state"),
    choices: [
      ...open.map((state) => ({ value: state, label: cardStateName(state) })),
      ...TERMINAL_STATES.map((state) => ({
        value: state,
        label: cardStateName(state),
        ended: true,
      })),
    ],
    valueFrom: ({ state }) => state,
  };
}

/** 生成「类型」这一项 */
function typeField(): ListField<PoolListRow> {
  return {
    key: "type",
    name: t("web.property.type"),
    choices: CARD_TYPES.map((type) => ({
      value: type,
      label: cardTypeName(type, currentLanguage()),
    })),
    valueFrom: ({ type }) => type ?? "",
  };
}

/** 生成卡片列表页的排法和筛选 */
export function poolShape({ rows, epics, focused }: PoolData): ListShape<PoolListRow> {
  const epic = epicField(epics);
  const state = stateField();
  return {
    groupings: [
      { name: t("web.lists.byEpic"), field: epic },
      { name: t("web.lists.byState"), field: state },
    ],
    filters: [epic, state, typeField(), versionField(rows, focused, ({ version }) => version)],
    order: state,
    rankOf: ({ version }) => versionRank(version),
  };
}
