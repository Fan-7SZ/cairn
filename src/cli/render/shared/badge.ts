import pc from "picocolors";
import { t } from "../../../utils/i18n.ts";

// 结果徽章和提醒的字符串版

/** 返回绿底的 Success 徽章 */
export function successBadge(): string {
  return pc.bgGreen(` ${t("common.badge.success")} `);
}

/** 在一句话前面加 Success 徽章 */
export function success(text: string): string {
  return `${successBadge()} ${text}`;
}

/** 在一句话前面加 Warn 徽章 */
export function warning(text: string): string {
  return `${pc.bgYellow(pc.black(` ${t("common.badge.warn")} `))} ${text}`;
}

/** 把一句提醒染成黄色 */
export function hint(text: string): string {
  return pc.yellow(text);
}

/** 在一句话前面加 Error 徽章, 整段染成红色 */
export function error(text: string): string {
  return pc.red(`${pc.bgRedBright(` ${t("common.badge.error")} `)} ${text}`);
}
