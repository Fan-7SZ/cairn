import { tasksCan } from "../../domain/task.ts";
import type { Refusal } from "../../services/errors.ts";
import { objectName } from "../../services/relations.ts";
import { t } from "../../utils/i18n.ts";

// 用例层拒绝时的整句

/** 按种类拼出终端上的整句 */
export function refusalText(r: Refusal): string {
  switch (r.kind) {
    case "spikeUsePick":
      return t("common.refusal.spikeUsePick", { card: r.card, step: r.step });
    case "unverifyVersionFirst":
      return t("common.refusal.unverifyVersionFirst", { number: r.number });
    case "reassignVersionFirst":
      return r.checker === "agent"
        ? t("common.refusal.versionCheckedByAgent", { number: r.number })
        : t("common.refusal.versionCheckedBySubagent", { number: r.number });
    case "verifyVersionFirst":
      return t("common.refusal.verifyVersionFirst", { number: r.number });
    case "validateCardFirst":
      return t("common.refusal.validateCardFirst", { card: r.card });
    case "useCardRm":
      return t("common.refusal.useCardRm", { card: r.card });
    case "useCardDelayOrDrop":
      return t("common.refusal.useCardDelayOrDrop", { card: r.card, state: r.state });
    case "useCardDrop":
      return t("common.refusal.useCardDrop", { card: r.card, state: r.state });
    case "useCardDelay":
      return r.allowed.length === 0
        ? t("common.refusal.useCardDelay", { card: r.card, state: r.state })
        : t("common.refusal.useCardDelayAllowed", {
            card: r.card,
            state: r.state,
            allowed: r.allowed.join(" | "),
          });
    case "devCardFirst": {
      const values = { card: r.card, state: r.state, can: tasksCan(r.step) };
      // card dev 只能从技术讨论进开发中, 别的状态不提示它
      return r.state === "discussing"
        ? t("common.refusal.devCardFirstDiscussing", values)
        : t("common.refusal.devCardFirst", values);
    }
    case "verifyTaskFirst":
      return t("common.refusal.verifyTaskFirst", { task: r.task });
    case "backCardFirst":
      return t("common.refusal.backCardFirst", { card: r.card });
    case "useTaskRm":
      return t("common.refusal.useTaskRm", {
        task: r.task,
        state: r.state,
        allowed: r.allowed.join(" | "),
      });
    case "useTaskDrop":
      return t("common.refusal.useTaskDrop", {
        task: r.task,
        state: r.state,
        allowed: r.allowed.join(" | "),
      });
    case "onlyMaterialAdd":
      return t("common.refusal.onlyMaterialAdd", {
        object: objectName(r.label),
        id: r.id,
        state: r.state,
        command: `${r.label.toLowerCase()} material add`,
      });
  }
}
