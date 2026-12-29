import { confirm } from "@clack/prompts";
import { t } from "../../utils/i18n.ts";
import { orExit } from "./common.ts";

// skill sync 的确认提问

/** 确认要不要写盘, 不要就安静退出 */
export async function confirmSync(): Promise<void> {
  // config 关看板时 Ink unref 了 stdin, 不 ref 回来提问等不到回答, 进程就退出了; stdin 是文件时没有 ref
  process.stdin.ref?.();
  const answer = await confirm({
    message: t("skill.question"),
    active: t("common.yes"),
    inactive: t("common.no"),
  });
  if (!orExit(answer)) process.exit(0);
}
