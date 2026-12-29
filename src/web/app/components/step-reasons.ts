import { t } from "#core/utils/i18n.ts";

// 推进状态的按钮点不了时写的原因, 卡片和 Task 共用

/** 把几种原因连成一句, 都没有时返回 undefined */
export function joinReasons(reasons: (string | undefined)[]): string | undefined {
  const shown = reasons.filter((reason) => reason !== undefined);
  return shown.length > 0 ? shown.join(t("web.gap.separator")) : undefined;
}

/** 说明被哪些卡片和 Task 挡住, 没有就返回 undefined */
export function blockedReason(ids: string[]): string | undefined {
  if (ids.length === 0) return undefined;
  return t("web.gap.blockedBy", { ids: ids.join(t("web.gap.idSeparator")) });
}
