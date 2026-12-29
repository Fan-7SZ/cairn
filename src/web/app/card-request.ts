import type { CheckResult } from "#core/domain/assignee.ts";
import type { CardState } from "#core/domain/card.ts";
import type { PickTarget } from "#core/services/cards.ts";
import type { Seen } from "#core/services/unchanged.ts";
import type { DropReason } from "./components/state-dialogs.tsx";

// 在卡片页上做一步操作时提交什么

/** 描述填好的一个 Task, 没填描述时是空串 */
export type FilledTask = { title: string; description: string };

/** 描述一次提交, what 是做哪一步, seen 是页面看到的样子 */
export type CardRequest =
  | { what: "addTask"; task: FilledTask }
  | { what: "refine" | "ready" | "dev" | "validate"; seen: Seen }
  /** 挑进已有的版本、当场新建的版本或产品层 */
  | { what: "pick"; seen: Seen; target: PickTarget }
  /** 标核对的结果, 需要人工操作是 null */
  | { what: "check"; seen: Seen; result: CheckResult | null }
  | { what: "finish" | "finishDirectly"; seen: Seen; conclusion: string }
  | { what: "back"; seen: Seen; to: CardState; reason: string }
  | { what: "delay"; seen: Seen; reason: string }
  | { what: "drop"; seen: Seen; drop: DropReason };
