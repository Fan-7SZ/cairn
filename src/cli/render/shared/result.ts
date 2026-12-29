import pc from "picocolors";
import { t } from "../../../utils/i18n.ts";

// Result 列表的排法: Result:、空一行, 每项一行 | <内容> (<结果>)

/** 返回 Result 列表开头的两行 */
export function resultHeading(): string[] {
  return [t("common.resultHeading"), ""];
}

/** 拼出 Result 列表的一项, 通过绿色、没通过红色 */
export function resultLine(content: string, result: string, passed: boolean): string {
  const color = passed ? pc.green : pc.red;
  return color(`| ${content} (${result})`);
}
