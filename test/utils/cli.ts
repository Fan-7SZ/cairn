import { execFileSync } from "node:child_process";
import { closeSync, mkdtempSync, openSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "node:util";
import stripAnsi from "strip-ansi";
import { fail } from "../../src/cli/context.ts";
import { buildProgram } from "../../src/cli/program.ts";
import { applyLanguage } from "../../src/cli/prompts/common.ts";
import { currentLanguage } from "../../src/utils/i18n.ts";
import { envWithoutAgent } from "./agent-env.ts";

// 跑 cairn 命令, 收 stdout / stderr / 退出码, 颜色码剥掉再比
// 默认在测试进程里跑, 覆盖率算得到; 要读标准输入的、测 app.ts 出错处理的才起子进程; 要提问、看板、翻页的用 utils/pty.ts

const CLI = fileURLToPath(new URL("../../src/app.ts", import.meta.url));
// tsx 加载器 (.tsx 组件要它): 子进程的 cwd 是临时目录, 包按本文件解析成绝对地址;
// tsx 从 cwd 往上找 tsconfig, 找不到就不按 "jsx": "react-jsx" 编, 所以用 TSX_TSCONFIG_PATH 指给它
const TSX = import.meta.resolve("tsx");
const TSCONFIG = fileURLToPath(new URL("../../tsconfig.json", import.meta.url));

export type Run = { stdout: string; stderr: string; status: number };

// ---------- 在测试进程里跑 ----------

/**
 * 在测试进程里跑命令: 在 cwd 下执行 cairn <args>, 和 src/app.ts 一样用 buildProgram 解析, 出错交给 fail
 * stdin、stdout 都不是 TTY, 所以要提问的命令走 "没有交互终端" 那条路
 * 跑的时候换掉当前目录、环境变量和输出 (整个进程共用), 所以要 await 完一条再跑下一条
 * agent 的环境变量全部去掉 (agent-env.ts): 跑测试的可能就是 agent, 不去掉的话命令被当成 agent 在跑, deny 档的被拒
 * HOME 换成这次调用新建的临时目录, 跑完删掉: 变量清单漏一项时被当成 agent, 也只会碰临时目录, 不碰真实的 ~/.cairn_data/
 */
export function cairn(cwd: string, ...args: string[]): Promise<Run> {
  return cairnWithEnv({}, cwd, ...args);
}

/** 同 cairn, 环境再盖上 env; 比如 { AI_AGENT: "test-agent" } 让命令被当成 agent 在跑 */
export function cairnWithEnv(env: NodeJS.ProcessEnv, cwd: string, ...args: string[]): Promise<Run> {
  return withTempHome((home) => runInProcess(home, env, false, cwd, args));
}

/**
 * 同 cairnWithEnv, HOME 用调用方给的目录, 跑完不删: 要看 cairn 往用户目录里写了什么时用
 * 目录由调用方建、调用方删
 */
export function cairnInHome(
  home: string,
  env: NodeJS.ProcessEnv,
  cwd: string,
  ...args: string[]
): Promise<Run> {
  return runInProcess(home, env, false, cwd, args);
}

/** 同 cairn, stdin、stdout 的 isTTY 是 true; 只给要交互终端、但不提问就打完一句话的情况用, 会提问的在这里一直等 */
export function cairnInTty(cwd: string, ...args: string[]): Promise<Run> {
  return withTempHome((home) => runInProcess(home, {}, true, cwd, args));
}

/** 建一个临时 HOME 给 use 用, 用完删掉 */
async function withTempHome(use: (home: string) => Promise<Run>): Promise<Run> {
  const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  try {
    return await use(home);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** 代替 process.exit 停下命令, 带着退出码 */
class ExitSignal extends Error {
  readonly code: number;

  constructor(code: number) {
    super(`process.exit(${code})`);
    this.code = code;
  }
}

/** 换掉一个属性, 返回还原它的函数 */
function swap<T, K extends keyof T>(target: T, key: K, value: T[K]): () => void {
  const before = target[key];
  target[key] = value;
  return () => {
    target[key] = before;
  };
}

/** 换掉整个进程共用的东西, 跑一条命令, 再全部还原 */
async function runInProcess(
  home: string,
  env: NodeJS.ProcessEnv,
  tty: boolean,
  cwd: string,
  args: string[],
): Promise<Run> {
  const stdout: string[] = [];
  const stderr: string[] = [];
  const print =
    (chunks: string[]) =>
    (...line: unknown[]): void => {
      chunks.push(`${format(...line)}\n`);
    };
  // commander 和 clack 不经过 console, 直接写流
  const write =
    (chunks: string[]) =>
    (chunk: string | Uint8Array): boolean => {
      chunks.push(String(chunk));
      return true;
    };

  const homeEnv: NodeJS.ProcessEnv = { ...envWithoutAgent(), ...env, HOME: home };
  for (const name of Object.keys(homeEnv)) {
    if (homeEnv[name] === undefined) delete homeEnv[name];
  }

  const language = currentLanguage();
  const originalCwd = process.cwd();
  const restores = [
    swap(process, "env", homeEnv),
    swap(process, "exit", (code) => {
      throw new ExitSignal(Number(code ?? process.exitCode ?? 0));
    }),
    swap(process, "exitCode", undefined),
    swap(console, "log", print(stdout)),
    swap(console, "error", print(stderr)),
    swap(process.stdout, "write", write(stdout)),
    swap(process.stderr, "write", write(stderr)),
    swap(process.stdin, "isTTY", tty),
    swap(process.stdout, "isTTY", tty),
    // 没有宽度时 commander 按 80 列折行
    swap(process.stdout as { columns?: number }, "columns", undefined),
  ];
  try {
    process.chdir(cwd);
    const status = await exitCodeOf(home, args);
    return {
      stdout: stripAnsi(stdout.join("")),
      stderr: status === 0 ? "" : stripAnsi(stderr.join("")),
      status,
    };
  } finally {
    for (const restore of restores) restore();
    process.chdir(originalCwd);
    // buildProgram 按那个 HOME 改了翻译和 clack 的文字; 不改回来的话, 命令用错语言时测试里的 t 跟着错, 测试照样绿
    applyLanguage(language);
  }
}

/** 照 src/app.ts 解析并执行命令, 出错交给 fail, 返回退出码 */
async function exitCodeOf(home: string, args: string[]): Promise<number> {
  try {
    try {
      await buildProgram(home).parseAsync(args, { from: "user" });
    } catch (error) {
      // 命令自己调了 process.exit, 不当成出错再交给 fail
      if (error instanceof ExitSignal) throw error;
      fail(error);
    }
  } catch (error) {
    if (error instanceof ExitSignal) return error.code;
    throw error;
  }
  return Number(process.exitCode ?? 0);
}

// ---------- 起子进程跑 ----------

/**
 * 同 cairnInHome, 起子进程跑真命令 (node --import tsx src/app.ts); 给会读标准输入的命令用, 测 app.ts 自己的出错处理也用它
 * stdin 是一根马上关掉的管道: clack 的 confirm 照样打出提问, 拿不到回答, 进程以退出码 0 退出, 提问之后的步骤不跑
 */
export function cairnInSubprocess(
  home: string,
  env: NodeJS.ProcessEnv,
  cwd: string,
  ...args: string[]
): Run {
  return spawn(home, env, undefined, cwd, args);
}

/** 起子进程跑, 把 input 作为它的 stdin (写完就关); 比如 "y\n" 回答 clack 的 confirm (skill sync) */
export function cairnWithInput(input: string, cwd: string, ...args: string[]): Run {
  const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  try {
    return cairnWithInputInHome(home, input, cwd, ...args);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

/** 同 cairnWithInput, HOME 用调用方给的目录, 跑完不删 */
export function cairnWithInputInHome(
  home: string,
  input: string,
  cwd: string,
  ...args: string[]
): Run {
  return spawn(home, {}, input, cwd, args);
}

/** 起子进程跑, HOME 用调用方给的目录, 它的 stdin 是打开的文件 (像 shell 里的 < /dev/null), 不是管道 */
export function cairnWithStdinFile(
  home: string,
  file: string,
  cwd: string,
  ...args: string[]
): Run {
  const fd = openSync(file, "r");
  try {
    return spawn(home, {}, fd, cwd, args);
  } finally {
    closeSync(fd);
  }
}

/** 跑子进程; input 是字符串时写进 stdin 的管道, 是数字时当 stdin 的文件描述符 */
function spawn(
  home: string,
  env: NodeJS.ProcessEnv,
  input: string | number | undefined,
  cwd: string,
  args: string[],
): Run {
  try {
    const stdout = execFileSync(process.execPath, ["--import", TSX, CLI, ...args], {
      cwd,
      encoding: "utf8",
      stdio: typeof input === "number" ? [input, "pipe", "pipe"] : "pipe",
      input: typeof input === "number" ? undefined : input,
      env: { ...envWithoutAgent(), TSX_TSCONFIG_PATH: TSCONFIG, ...env, HOME: home },
    });
    return { stdout: stripAnsi(stdout), stderr: "", status: 0 };
  } catch (error) {
    const failed = error as { stdout: string; stderr: string; status: number };
    return {
      stdout: stripAnsi(failed.stdout ?? ""),
      stderr: stripAnsi(failed.stderr ?? ""),
      status: failed.status ?? 1,
    };
  }
}
