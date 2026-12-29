import { isAgent } from "../../agent.ts";

// 命令层共用的终端判断

/** 判断是否在tty环境下 */
export function isInteractive(): boolean {
  return process.stdin.isTTY === true && process.stdout.isTTY === true;
}

/** 判断 stdout 不是终端或认出是 agent */
export async function isPlainOutput(): Promise<boolean> {
  return process.stdout.isTTY !== true || (await isAgent());
}
