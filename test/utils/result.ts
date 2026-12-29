import { t } from "../../src/utils/i18n.ts";
import type { Run } from "./cli.ts";

// 拼命令结果的预期: 徽章加一句话, 或者包成 stdout / stderr / 退出码

/** 在一句话前面加 Success 徽章, 不带换行 */
export function successLine(text: string): string {
  return ` ${t("common.badge.success")}  ${text}`;
}

/** 在一句话前面加 Error 徽章, 不带换行 */
export function errorLine(text: string): string {
  return ` ${t("common.badge.error")}  ${text}`;
}

/** 在一句话前面加 Warn 徽章, 不带换行 */
export function warnLine(text: string): string {
  return ` ${t("common.badge.warn")}  ${text}`;
}

/** 返回只打了 stdout 的成功结果 */
export function ok(stdout: string): Run {
  return { stdout, stderr: "", status: 0 };
}

/** 返回打了 Success 行的成功结果 */
export function success(text: string): Run {
  return ok(`${successLine(text)}\n`);
}

/** 返回打了 Error 行、退出码 1 的失败结果 */
export function failed(text: string): Run {
  return { stdout: "", stderr: `${errorLine(text)}\n`, status: 1 };
}
