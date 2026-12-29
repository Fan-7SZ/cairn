import { basename } from "node:path";
import { cancel, intro, outro } from "@clack/prompts";
import { Command } from "commander";
import { checkInitTarget, type InitResult, initProject } from "../../services/init.ts";
import { currentLanguage, t } from "../../utils/i18n.ts";
import { fail } from "../context.ts";
import { askInit } from "../prompts/init.ts";
import { renderInitNext, renderInitResult } from "../render/init.ts";
import { successBadge } from "../render/shared/badge.ts";
import { isInteractive } from "./shared/tty.ts";

/** 建出 init 命令 */
export function initCommand(home: string): Command {
  const command = new Command("init");

  /** 在当前文件夹初始化 cairn 项目 */
  command.description(t("init.help.description")).action(async () => {
    if (!isInteractive()) {
      throw new Error(t("init.needsTerminal"));
    }
    const root = process.cwd();
    checkInitTarget(root);

    intro("cairn init");
    const answers = await askInit(basename(root), currentLanguage());
    if (!answers) {
      process.exit(1);
    }

    let result: InitResult;
    try {
      result = initProject(root, answers, home);
    } catch (error) {
      cancel(t("init.failed"));
      fail(error);
    }

    outro(`${successBadge()}\n${t("init.initialized", { root: result.root })}`);
    console.log(`${renderInitResult(result)}\n\n${renderInitNext(result.platform !== "none")}`);
  });

  return command;
}
