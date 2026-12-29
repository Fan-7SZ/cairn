import { Command } from "commander";
import { projectLanguage, projectPlatform } from "../../services/config.ts";
import type { Ctx } from "../../services/context.ts";
import { commitSkillSync, countSyncItems, planSkillSync } from "../../services/skills.ts";
import { t } from "../../utils/i18n.ts";
import { projectRoot } from "../context.ts";
import { confirmSync } from "../prompts/skill.ts";
import { success } from "../render/shared/badge.ts";

// skill 命令: 管理项目里的 cairn skill 和说明文件

/** 把项目里的 skill 和说明文件同步成选的平台、项目语言的模板: 列出改动, 问过再写 */
export async function syncSkills(project: Pick<Ctx, "root" | "home">): Promise<void> {
  const plan = planSkillSync(project.root, projectLanguage(project), projectPlatform(project));
  if (plan.platform === null) {
    console.log(t("skill.noPlatform"));
    return;
  }
  const count = countSyncItems(plan.platforms);
  if (count === 0) {
    console.log(t("skill.upToDate", { root: plan.root }));
    return;
  }
  const { renderSyncTree } = await import("../render/views/skill.tsx");
  console.log(renderSyncTree(plan.root, plan.platforms, process.stdout.columns));
  await confirmSync();
  commitSkillSync(plan);
  console.log(success(t("skill.synced", { count })));
}

/** 建出 skill 命令 */
export function skillCommand(home: string): Command {
  const command = new Command("skill");
  command.description(t("skill.help.description"));

  /** 同步项目里的 cairn skill 和说明文件 */
  command
    .command("sync")
    .description(t("skill.help.sync"))
    .action(async () => {
      await syncSkills({ root: projectRoot(), home });
    });

  return command;
}
