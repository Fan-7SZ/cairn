import { type ObjectLabel, objectName, type Released } from "../../services/relations.ts";
import type { Started } from "../../services/tasks.ts";
import { t } from "../../utils/i18n.ts";
import { hint, success } from "./shared/badge.ts";

// 依赖和关联的字符串画法

export function blockedLine(label: ObjectLabel, id: string, by: string): string {
  return success(t("common.relations.blocked", { object: objectName(label), id, blocker: by }));
}

export function unblockedLine(label: ObjectLabel, id: string, by: string): string {
  return success(t("common.relations.unblocked", { object: objectName(label), id, blocker: by }));
}

export function linkedLine(label: ObjectLabel, id: string, target: string): string {
  return success(t("common.relations.linked", { object: objectName(label), id, target }));
}

export function unlinkedLine(label: ObjectLabel, id: string, target: string): string {
  return success(t("common.relations.unlinked", { object: objectName(label), id, target }));
}

/** 拼出废弃或删除之后不再被挡的提醒 */
export function releasedLines(released: Released[]): string[] {
  return released.map(({ by, ids }) =>
    hint(t("common.relations.released", { count: ids.length, ids: ids.join(", "), blocker: by })),
  );
}

/** 拼出被挡的工作已经开工的提醒 */
export function startedLines(by: string, started: Started[]): string[] {
  if (started.length === 0) return [];
  return [
    t("common.relations.started", { blocker: by }),
    ...started.map(({ id, state }) => `${id} (${state})`),
  ].map(hint);
}

/** 限定依赖列和关联列里最多显示几个编号 */
const SUMMARY_IDS = 2;

/** 拼出编号摘要 */
export function idSummary(ids: string[]): string {
  const rest = ids.length - SUMMARY_IDS;
  return [...ids.slice(0, SUMMARY_IDS), ...(rest > 0 ? [`+${rest}`] : [])].join(" ");
}
