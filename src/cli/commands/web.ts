import { Command } from "commander";
import { rememberProject } from "../../services/web.ts";
import { LocateError } from "../../store/locate.ts";
import { t } from "../../utils/i18n.ts";
import { projectRoot } from "../context.ts";

// web 命令: 启动网页

/** 记下当前项目, 返回打开网页时进的地址; 不在项目里是「打开项目」页 */
function startPath(home: string): string {
  try {
    return `/${rememberProject(home, projectRoot()).id}`;
  } catch (error) {
    if (error instanceof LocateError) return "/";
    throw error;
  }
}

/** 建出 web 命令 */
export function webCommand(home: string): Command {
  const command = new Command("web");

  /** 启动网页, 打出网址并用浏览器打开, 占着终端到 Ctrl+C */
  command.description(t("web.command.description")).action(async () => {
    const path = startPath(home);
    // 没设时 React 用的是开发版, 要在载入网页之前设
    process.env.NODE_ENV ??= "production";
    const { startWeb } = await import("../../web/server.ts");
    const { default: open } = await import("open");
    const url = `${await startWeb()}${path}`;
    console.log(url);
    await open(url);
  });

  return command;
}
