import type { LintResult } from "../../services/lint.ts";
import { t } from "../../utils/i18n.ts";
import { resultHeading, resultLine } from "./shared/result.ts";

// cairn lint 的画法

/** 返回一个编号检查结果的显示名 */
function resultName(result: LintResult["result"]): string {
  switch (result) {
    case "ok":
      return t("common.lint.result.ok");
    case "failed":
      return t("common.lint.result.failed");
    case "not found":
      return t("common.lint.result.notFound");
  }
}

/** 拼出 cairn lint 的结果 */
export function renderLint(results: LintResult[]): string {
  const lines = resultHeading();
  for (const r of results) {
    lines.push(resultLine(r.id, resultName(r.result), r.result === "ok"));
    for (const f of r.files) {
      lines.push(`│   ${f.file}`, ...f.problems.map((p) => `│   ${p}`));
    }
  }
  return lines.join("\n");
}
