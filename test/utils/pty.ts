import { accessSync, chmodSync, constants, existsSync, mkdtempSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import xterm, { type IBuffer } from "@xterm/headless";
import { type IPty, spawn } from "node-pty";
import { envWithoutAgent } from "./agent-env.ts";

// 伪终端: node-pty 跑真的 cairn, 输出喂给 @xterm/headless 的 Terminal, 测试读 xterm 的缓冲区 (滚动历史加屏幕)
// 看板要 TTY 才开, cli.ts 测不到; 这里测看板和终端之间的事 (调尺寸后的残影)
// 命令行照 cli.ts: node --import <tsx 加载器> src/app.ts, TSX_TSCONFIG_PATH, 去掉 agent 变量, HOME 换临时目录

const CLI = fileURLToPath(new URL("../../src/app.ts", import.meta.url));
const TSX = import.meta.resolve("tsx");
const TSCONFIG = fileURLToPath(new URL("../../tsconfig.json", import.meta.url));

/** 输出停了这么久算画面稳定; Ink 有节流, resize 后第一帧可能还是旧尺寸, 要等它画完 */
const QUIET_MS = 100;
/**
 * 等画面、等文字、等退出的上限 (单次等待)
 * 要小于 vitest.config.ts 的 testTimeout, 真卡住时先报这里带屏幕内容的错, 而不是 vitest 光秃秃的超时
 */
const TIMEOUT_MS = 15000;

/** node-pty 1.1.0 的预编译包里 spawn-helper 没有执行权限, spawn 直接失败 (posix_spawnp failed); 没有就加上 */
function makeSpawnHelperExecutable(): void {
  if (process.platform === "win32") return;
  const root = dirname(createRequire(import.meta.url).resolve("node-pty/package.json"));
  const helper = join(root, "prebuilds", `${process.platform}-${process.arch}`, "spawn-helper");
  if (!existsSync(helper)) return;
  try {
    accessSync(helper, constants.X_OK);
  } catch {
    chmodSync(helper, 0o755);
  }
}

/**
 * 子进程的环境: 去掉 agent 变量, 再去掉 CI 变量 (is-in-ci 读这两个, 设了 Ink 就不进备用屏, 测的成了普通屏)
 * 最后盖上 extra, 值是 undefined 的删掉
 */
function ptyEnv(home: string, extra: NodeJS.ProcessEnv): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(envWithoutAgent())) {
    if (value !== undefined && name !== "CI" && name !== "CONTINUOUS_INTEGRATION")
      env[name] = value;
  }
  Object.assign(env, { TERM: "xterm-256color", TSX_TSCONFIG_PATH: TSCONFIG, HOME: home });
  for (const [name, value] of Object.entries(extra)) {
    if (value === undefined) delete env[name];
    else env[name] = value;
  }
  return env;
}

export type PtyTerminal = {
  /** 往终端里直接打字, 相当于 shell 打出来的 (标记、命令行); \n 换成 \r\n */
  print: (text: string) => Promise<void>;
  /** 在 cwd 下起 cairn <args>; 退出码在 exited 里 */
  run: (cwd: string, ...args: string[]) => void;
  /** cairn 退出时 resolve 退出码 */
  exited: () => Promise<number>;
  /** 按键, 原样写给程序 (\r 是 Enter, \x1b 是 Esc, \x1b[B 是 ↓) */
  press: (keys: string) => Promise<void>;
  /** 调尺寸: 先改终端再改 pty (真终端里缓冲区先变, 程序后收到 SIGWINCH), 然后等画面稳定 */
  resize: (cols: number, rows: number) => Promise<void>;
  /** 等屏幕上出现这段文字, 再等画面稳定 */
  waitFor: (text: string) => Promise<void>;
  /** 普通屏的整个缓冲区: 滚动历史加屏幕, 软折的行接回去, 每行去掉行尾空格 */
  buffer: () => string[];
  /** 当前屏幕 (备用屏开着时是备用屏), 软折的行接回去, 每行去掉行尾空格 */
  screen: () => string[];
  /** 杀掉还在跑的进程, 删临时 HOME */
  dispose: () => void;
};

/**
 * 开一个 cols × rows 的终端; 用完 dispose()
 * env 给子进程的环境加、删变量 (值是 undefined 的删掉), 比如 { PAGER: "cat", LESS: undefined }
 */
export function openPty(cols: number, rows: number, env: NodeJS.ProcessEnv = {}): PtyTerminal {
  makeSpawnHelperExecutable();
  const term = new xterm.Terminal({ cols, rows, scrollback: 1000, allowProposedApi: true });
  const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  let pty: IPty | undefined;
  let exit: Promise<number> | undefined;
  let pending = 0;
  let last = Date.now();

  function write(data: string): Promise<void> {
    pending++;
    last = Date.now();
    return new Promise((resolve) =>
      term.write(data, () => {
        pending--;
        last = Date.now();
        resolve();
      }),
    );
  }

  /** 缓冲区 [from, to) 的行; 终端软折出来的续行接回上一行, 一行输出一个元素 */
  function lines(buffer: IBuffer, from: number, to: number): string[] {
    const out: string[] = [];
    for (let y = from; y < to; y++) {
      const line = buffer.getLine(y);
      const text = line?.translateToString(true) ?? "";
      if (line?.isWrapped && out.length > 0) out[out.length - 1] += text;
      else out.push(text);
    }
    return out;
  }

  async function poll(done: () => boolean, what: string): Promise<void> {
    const start = Date.now();
    while (!done()) {
      if (Date.now() - start > TIMEOUT_MS) {
        throw new Error(`timed out waiting for ${what}; screen:\n${screen().join("\n")}`);
      }
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
  }

  function settle(): Promise<void> {
    return poll(() => pending === 0 && Date.now() - last >= QUIET_MS, "output to stop");
  }

  function screen(): string[] {
    const buffer = term.buffer.active;
    return lines(buffer, buffer.baseY, buffer.baseY + term.rows);
  }

  return {
    print: (text) => write(text.replaceAll("\n", "\r\n")),
    run(cwd, ...args) {
      const child = spawn(process.execPath, ["--import", TSX, CLI, ...args], {
        name: "xterm-256color",
        cols: term.cols,
        rows: term.rows,
        cwd,
        env: ptyEnv(home, env),
      });
      pty = child;
      child.onData((data) => void write(data));
      // 终端对查询的应答 (光标位置之类) 写回程序, 和真终端一样
      term.onData((data) => child.write(data));
      exit = new Promise((resolve) => child.onExit(({ exitCode }) => resolve(exitCode)));
    },
    async exited() {
      if (exit === undefined) throw new Error("nothing is running");
      const code = await Promise.race([
        exit,
        new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("timed out waiting for exit")), TIMEOUT_MS),
        ),
      ]);
      await settle();
      return code;
    },
    async press(keys) {
      pty?.write(keys);
      await new Promise((resolve) => setTimeout(resolve, QUIET_MS));
      await settle();
    },
    async resize(newCols, newRows) {
      term.resize(newCols, newRows);
      pty?.resize(newCols, newRows);
      last = Date.now();
      await settle();
    },
    async waitFor(text) {
      await poll(() => screen().some((line) => line.includes(text)), `"${text}"`);
      await settle();
    },
    buffer: () => lines(term.buffer.normal, 0, term.buffer.normal.length),
    screen,
    dispose() {
      try {
        pty?.kill();
      } catch {
        // 已经退出
      }
      term.dispose();
      rmSync(home, { recursive: true, force: true });
    },
  };
}
