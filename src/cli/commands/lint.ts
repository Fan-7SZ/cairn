import { Command } from "commander";
import { lintObjects } from "../../services/lint.ts";
import { t } from "../../utils/i18n.ts";
import { openProject } from "../context.ts";
import { renderLint } from "../render/lint.ts";
import { page } from "./shared/pager.ts";

// lint 命令: 检查卡片、Task、版本的 JSON 文件

/** 建出 lint 命令 */
export function lintCommand(home: string): Command {
  const command = new Command("lint");

  /** 按编号逐个检查 JSON 文件 */
  command
    .description(t("common.lint.description"))
    .argument("<ids...>", t("common.lint.ids"))
    .action(async (ids: string[]) => {
      using project = openProject(home);
      const results = lintObjects(project, ids);
      await page(renderLint(results));
      if (results.some((r) => r.result !== "ok")) process.exitCode = 1;
    });

  return command;
}
