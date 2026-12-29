import { t } from "#core/utils/i18n.ts";

/** 取本地的日期, 写成 2026-12-25 */
function dayOf(date: Date): string {
  return date.toLocaleDateString("sv-SE");
}

/** 写哪天打开的: 今天、昨天, 再早写日期 */
export function openedDay(iso: string, now = new Date()): string {
  const day = dayOf(new Date(iso));
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  switch (day) {
    case dayOf(now):
      return t("web.openProject.today");
    case dayOf(yesterday):
      return t("web.openProject.yesterday");
    default:
      return day;
  }
}
