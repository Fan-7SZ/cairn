import type { CheckResult } from "#core/domain/assignee.ts";
import type { Seen } from "#core/services/unchanged.ts";

// 在 Task 页上做一步操作时提交什么

/** 描述一次提交, what 是做哪一步, seen 是页面看到的样子 */
export type TaskRequest =
  | { what: "start" | "verify"; seen: Seen }
  /** 标核对的结果, 需要人工操作是 null */
  | { what: "check"; seen: Seen; result: CheckResult | null }
  | { what: "finish" | "finishDirectly"; seen: Seen; conclusion: string }
  | { what: "back" | "revert" | "drop"; seen: Seen; reason: string }
  | { what: "remove"; seen: Seen };
