import { type Command, Option } from "commander";
import type { Assignee, Assignment } from "../../../domain/assignee.ts";
import { t } from "../../../utils/i18n.ts";

// 标记谁在做的几个命令共用的核对结果选项

export type CheckResultOptions = { passed?: boolean; failed?: boolean };

/** 给命令加上 --passed、--failed, 两个只能写一个 */
export function addCheckResultOptions(command: Command): Command {
  return command
    .addOption(new Option("--passed", t("common.checkResult.help.passed")).conflicts("failed"))
    .addOption(new Option("--failed", t("common.checkResult.help.failed")));
}

/** 把 <who> 和核对结果的选项整理成标记, 不是 user 却带了结果就抛错 */
export function toAssignment(who: Assignee, options: CheckResultOptions): Assignment {
  if (!options.passed && !options.failed) return { assignee: who, result: null };
  if (who !== "user") throw new Error(t("common.checkResult.needsUser"));
  return { assignee: who, result: options.passed ? "passed" : "failed" };
}
