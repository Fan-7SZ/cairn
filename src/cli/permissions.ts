import type { Command } from "commander";
import { CONFIGURABLE_COMMANDS, type ConfigurableCommand } from "../domain/permissions.ts";
import { loadConfig } from "../services/config.ts";
import { locateRoot } from "../store/locate.ts";
import { cairnPaths } from "../store/paths.ts";
import { readProject } from "../store/schemas/project.ts";
import { t } from "../utils/i18n.ts";
import { isAgent } from "./agent.ts";

// agent 跑命令之前的档位检查

/** 
拼接命令名: 去掉根命令后的前两层 (init、card pick); 列表命令的五个子命令共用一行 (card material add → card material) */
export function commandName(command: Command): string {
  const names: string[] = [];
  for (let c = command; c.parent; c = c.parent) names.unshift(c.name());
  return names.slice(0, 2).join(" ");
}
/** 判断命令是否可配置 带有allow ask deny 档位的 */
function isConfigurable(name: string): name is ConfigurableCommand {
  return (CONFIGURABLE_COMMANDS as readonly string[]).includes(name);
}

/**
 * 返回 preAction 钩子, agent 跑 deny 档的命令时抛错
 * 输入的key name都是合法的,不进行额外的校验
 */
export function checkPermission(home: string) {
  return async (_program: Command, actionCommand: Command): Promise<void> => {
    const name = commandName(actionCommand);
    if (!isConfigurable(name)) return;
    if (!(await isAgent())) return;
    const root = locateRoot(process.cwd());
    const { id } = readProject(cairnPaths(root).project);
    if (loadConfig(home, id).current[name] === "deny") {
      throw new Error(t("common.permission.denied", { command: name }));
    }
  };
}
