import { existsSync } from "node:fs";
import { vi } from "vitest";

/**
 * 判断是不是 agent 时会读的环境变量: @vercel/detect-agent 1.2.7 的 determineAgent 读的 (照 node_modules/@vercel/detect-agent/dist/index.js 列), 加上 cairn 自己看的 DSH_SHELL
 * 升级这个包时对一遍源码; 漏了的话在设了那个变量的 harness 里跑测试, "不是 agent" 的用例会被当成 agent
 */
export const AGENT_ENV = [
  "AI_AGENT",
  "CURSOR_TRACE_ID",
  "CURSOR_AGENT",
  "CURSOR_EXTENSION_HOST_ROLE",
  "GEMINI_CLI",
  "CODEX_SANDBOX",
  "CODEX_CI",
  "CODEX_THREAD_ID",
  "ANTIGRAVITY_AGENT",
  "AUGMENT_AGENT",
  "OPENCODE",
  "OPENCODE_CLIENT",
  "CLAUDECODE",
  "CLAUDE_CODE",
  "CLAUDE_CODE_IS_COWORK",
  "REPL_ID",
  "COPILOT_MODEL",
  "COPILOT_ALLOW_ALL",
  "COPILOT_GITHUB_TOKEN",
  "DSH_SHELL",
] as const;

/** 包除了环境变量只看这一个路径 (Devin); 测试里控制不了, 存在时直接报错, 不让 "不是 agent" 的用例悄悄变成 agent */
const DEVIN_PATH = "/opt/.devin";

function assertNoDevin(): void {
  if (existsSync(DEVIN_PATH)) {
    throw new Error(`${DEVIN_PATH} exists: @vercel/detect-agent treats every run as an agent here`);
  }
}

/** "不是 agent": 把 AGENT_ENV 里的变量全部清空; 用完在 afterEach 里 vi.unstubAllEnvs() */
export function stubNotAgent(): void {
  assertNoDevin();
  for (const name of AGENT_ENV) vi.stubEnv(name, undefined);
}

/** "是 agent": 先全部清空, 再只设通用约定 AI_AGENT */
export function stubAgent(): void {
  stubNotAgent();
  vi.stubEnv("AI_AGENT", "test-agent");
}

/** 跑 cairn 用的环境: 当前环境去掉 AGENT_ENV 里的变量, 不会被当成 agent */
export function envWithoutAgent(): NodeJS.ProcessEnv {
  assertNoDevin();
  const env = { ...process.env };
  for (const name of AGENT_ENV) delete env[name];
  return env;
}
