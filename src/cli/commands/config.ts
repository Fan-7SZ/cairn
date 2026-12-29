import { Command } from "commander";
import { changeSettings, loadConfig, loadSettings } from "../../services/config.ts";
import { cairnPaths } from "../../store/paths.ts";
import { readProject } from "../../store/schemas/project.ts";
import { t } from "../../utils/i18n.ts";
import { isAgent } from "../agent.ts";
import { projectRoot } from "../context.ts";
import { applyLanguage } from "../prompts/common.ts";
import { renderChanges } from "../render/config.ts";
import { success } from "../render/shared/badge.ts";
import { page } from "./shared/pager.ts";
import { isInteractive } from "./shared/tty.ts";
import { syncSkills } from "./skill.ts";

// config 命令: 设置 agent 能跑哪些命令、平台和两项语言

/** 返回项目的 id */
function projectId(root: string): string {
  return readProject(cairnPaths(root).project).id;
}

/** 建出 config 命令 */
export function configCommand(home: string): Command {
  const config = new Command("config")
    .description(t("config.help.description"))
    .action(async () => {
      if (await isAgent()) throw new Error(t("config.forAgents"));
      if (!isInteractive()) throw new Error(t("config.needsTerminal"));

      const root = projectRoot();
      const id = projectId(root);
      const saved = loadSettings(home, id);
      const { askConfig } = await import("../render/views/config.tsx");
      const changes = await askConfig(saved);
      if (changes === null) return;
      const files = changeSettings(home, id, changes);
      // 写盘之后按新的输出语言打
      if (changes.languages.output !== undefined) applyLanguage(changes.languages.output);
      for (const line of renderChanges(saved, changes)) console.log(line);
      for (const file of files) console.log(success(t("config.saved", { file })));
      if (changes.platform !== undefined || changes.languages.project !== undefined) {
        await syncSkills({ root, home });
      }
    });

  config
    .command("ls")
    .description(t("config.help.list"))
    .action(async () => {
      const { renderConfigList } = await import("../render/views/config.tsx");
      await page(
        renderConfigList(loadConfig(home, projectId(projectRoot())), process.stdout.columns),
      );
    });

  return config;
}
