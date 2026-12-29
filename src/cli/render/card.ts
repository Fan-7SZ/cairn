import type { Assignment } from "../../domain/assignee.ts";
import type { CardMove } from "../../services/cards.ts";
import { t } from "../../utils/i18n.ts";
import { success } from "./shared/badge.ts";

// 卡片的字符串画法

/** 复述卡片的一次状态变化 */
export function cardMoved(m: CardMove, extra = ""): string {
  return success(`${t("card.moved", { id: m.id, from: m.from, to: m.to })}${extra}`);
}

/** 说出卡片标记成谁在核 */
function assignedText(id: string, { assignee, result }: Assignment): string {
  switch (assignee) {
    case "agent":
      return t("card.assigned.agent", { id });
    case "subagent":
      return t("card.assigned.subagent", { id });
    case "user":
      if (result === "passed") return t("card.assigned.passed", { id });
      if (result === "failed") return t("card.assigned.failed", { id });
      return t("card.assigned.user", { id });
  }
}

/** 复述卡片上谁在核的标记 */
export function cardAssigned(id: string, assignment: Assignment): string {
  return success(assignedText(id, assignment));
}
