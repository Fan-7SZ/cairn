import type { CardState } from "../domain/card.ts";
import { type DevCardStep, type TaskState, tasksCan } from "../domain/task.ts";
import type { VersionChecker } from "../domain/version.ts";
import { t } from "../utils/i18n.ts";
import { type ObjectLabel, objectName } from "./relations.ts";

// 用例层拒绝时带下一步命令的报错

/** 列出拒绝的种类和拼句子要的数据 */
export type Refusal =
  /** Spike 不经过梳理和可以开工 (refining / ready), 从待办池直接 pick */
  | { kind: "spikeUsePick"; card: string; step: "refining" | "ready" }
  /** 版本已经 verified, 不再收卡 */
  | { kind: "unverifyVersionFirst"; number: string }
  /** agent 或子 agent 正在核版本, 不收卡 */
  | { kind: "reassignVersionFirst"; number: string; checker: VersionChecker }
  /** 版本还没 verified, 不能发布 */
  | { kind: "verifyVersionFirst"; number: string }
  /** 卡片还在开发中, 完成之前先进确认中 */
  | { kind: "validateCardFirst"; card: string }
  /** 收件箱里的卡不废弃, 删除 */
  | { kind: "useCardRm"; card: string }
  /** 版本内的卡不能删, 推迟或废弃 */
  | { kind: "useCardDelayOrDrop"; card: string; state: CardState }
  /** 待办池里的卡不能删, 废弃 */
  | { kind: "useCardDrop"; card: string; state: CardState }
  /** 卡片不能退到版本外, 推迟 */
  | { kind: "useCardDelay"; card: string; state: CardState; allowed: readonly CardState[] }
  /** 卡片不在开发中, Task 不能开始、标记谁在做、验证、完成 */
  | { kind: "devCardFirst"; card: string; state: CardState; step: DevCardStep }
  /** Task 还在实现中, 完成之前先进验证中 */
  | { kind: "verifyTaskFirst"; task: string }
  /** 卡片在确认中, Task 退回前先退卡片 */
  | { kind: "backCardFirst"; card: string }
  /** 待开始的 Task 不废弃, 删除 */
  | { kind: "useTaskRm"; task: string; state: TaskState; allowed: readonly TaskState[] }
  /** 开工了的 Task 不能删, 废弃 */
  | { kind: "useTaskDrop"; task: string; state: TaskState; allowed: readonly TaskState[] }
  /** 卡片或 Task 已结束, 只能补资料 */
  | { kind: "onlyMaterialAdd"; label: ObjectLabel; id: string; state: CardState | TaskState };

/** 按拒绝的种类拼出只有事实的报错文案 */
function factOf(r: Refusal): string {
  switch (r.kind) {
    case "spikeUsePick":
      return t("common.refusalFact.spikeUsePick", { card: r.card, step: r.step });
    case "unverifyVersionFirst":
      return t("common.refusalFact.unverifyVersionFirst", { number: r.number });
    case "reassignVersionFirst":
      return r.checker === "agent"
        ? t("common.refusalFact.versionCheckedByAgent", { number: r.number })
        : t("common.refusalFact.versionCheckedBySubagent", { number: r.number });
    case "verifyVersionFirst":
      return t("common.refusalFact.verifyVersionFirst", { number: r.number });
    case "validateCardFirst":
      return t("common.refusalFact.validateCardFirst", { card: r.card });
    case "useCardRm":
      return t("common.refusalFact.useCardRm", { card: r.card });
    case "useCardDelayOrDrop":
    case "useCardDrop":
      return t("common.refusalFact.cannotRemoveCard", { card: r.card, state: r.state });
    case "useCardDelay":
      return r.allowed.length === 0
        ? t("common.refusalFact.useCardDelay", { card: r.card, state: r.state })
        : t("common.refusalFact.useCardDelayAllowed", {
            card: r.card,
            state: r.state,
            allowed: r.allowed.join(" | "),
          });
    case "devCardFirst":
      return t("common.refusalFact.devCardFirst", {
        card: r.card,
        state: r.state,
        can: tasksCan(r.step),
      });
    case "verifyTaskFirst":
      return t("common.refusalFact.verifyTaskFirst", { task: r.task });
    case "backCardFirst":
      return t("common.refusalFact.backCardFirst", { card: r.card });
    case "useTaskRm":
      return t("common.refusalFact.useTaskRm", {
        task: r.task,
        state: r.state,
        allowed: r.allowed.join(" | "),
      });
    case "useTaskDrop":
      return t("common.refusalFact.useTaskDrop", {
        task: r.task,
        state: r.state,
        allowed: r.allowed.join(" | "),
      });
    case "onlyMaterialAdd":
      return t("common.refusalFact.onlyMaterialAdd", {
        object: objectName(r.label),
        id: r.id,
        state: r.state,
      });
  }
}

/** 描述下一步有该执行命令的拒绝 */
export class RefusedError extends Error {
  readonly refusal: Refusal;

  constructor(refusal: Refusal) {
    super(factOf(refusal));
    this.name = "RefusedError";
    this.refusal = refusal;
  }
}
