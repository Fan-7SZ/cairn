import { t } from "../utils/i18n.ts";

// 谁在做的取值、核对的结果和标签名, Task 和卡片共用

/** 列出谁在做的取值 */
export const ASSIGNEES = ["agent", "subagent", "user"] as const;

/** 描述谁在做的一种取值 */
export type Assignee = (typeof ASSIGNEES)[number];

/** 描述核对的结果 */
export type CheckResult = "passed" | "failed";

/** 描述谁在做的标记 */
export type Assignment = {
  assignee: Assignee;
  /** 核对的结果, 只有 user 会带, 没带是 null */
  result: CheckResult | null;
};

/** 返回 user 的标签名, 按核对的结果分三种 */
function userName(result: CheckResult | null): string {
  switch (result) {
    case "passed":
      return t("common.assignee.passed");
    case "failed":
      return t("common.assignee.failed");
    case null:
      return t("common.assignee.user");
  }
}

/** 返回谁在做的标签名, user 按核对的结果分 */
export function assigneeName({ assignee, result }: Assignment): string {
  switch (assignee) {
    case "agent":
      return t("common.assignee.agent");
    case "subagent":
      return t("common.assignee.subagent");
    case "user":
      return userName(result);
  }
}
