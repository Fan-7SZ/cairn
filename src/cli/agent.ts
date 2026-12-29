import { determineAgent } from "@vercel/detect-agent";

/** 判断是不是 agent 在跑这条命令 */
export async function isAgent(): Promise<boolean> {
  // 社区包不认 dsh, dsh 给 agent 跑的每条命令都带 DSH_SHELL=1
  if (process.env.DSH_SHELL === "1") return true;
  return (await determineAgent()).isAgent;
}
