import { Command } from "commander";
import { languageFromEnv } from "../domain/language.ts";
import { outputLanguage } from "../services/config.ts";
import { initI18n, t } from "../utils/i18n.ts";
import { VERSION } from "../version.ts";
import { boxCommand } from "./commands/box.ts";
import { cardCommand } from "./commands/card.ts";
import { configCommand } from "./commands/config.ts";
import { epicCommand } from "./commands/epic.ts";
import { initCommand } from "./commands/init.ts";
import { lintCommand } from "./commands/lint.ts";
import { poolCommand } from "./commands/pool.ts";
import { projectCommand } from "./commands/project.ts";
import { skillCommand } from "./commands/skill.ts";
import { taskCommand } from "./commands/task.ts";
import { versionCommand } from "./commands/version.ts";
import { webCommand } from "./commands/web.ts";
import { checkPermission } from "./permissions.ts";
import { applyLanguage } from "./prompts/common.ts";

/** 定好输出语言, 搭出整棵命令树 */
export function buildProgram(home: string): Command {
  // 命令说明在建命令时取文字, 先初始化翻译再建; 读输出语言出错时报错按终端语言
  initI18n(languageFromEnv(process.env));
  applyLanguage(outputLanguage(home));

  const program = new Command();

  program.name("cairn").description(t("common.program.description")).version(VERSION);
  const card = cardCommand(home);
  //check
  program.addCommand(initCommand(home));
  program.addCommand(webCommand(home));
  //half check (c114)
  program.addCommand(projectCommand(home));
  //check
  program.addCommand(boxCommand(home));
  //check
  program.addCommand(poolCommand(home, card));
  //check
  program.addCommand(card);
  //check
  program.addCommand(epicCommand(home));

  program.addCommand(taskCommand(home));
  program.addCommand(versionCommand(home));
  //check
  program.addCommand(lintCommand(home));
  //check
  program.addCommand(configCommand(home));
  //check
  program.addCommand(skillCommand(home));

  program.hook("preAction", checkPermission(home));

  return program;
}
