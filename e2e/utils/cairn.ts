import { type ChildProcess, execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import type { VersionType } from "../../src/domain/version.ts";
import { createCairnDir, createVersion } from "../../src/store/create.ts";
import { openDb } from "../../src/store/db/db.ts";
import { cairnPaths } from "../../src/store/paths.ts";
import { envWithoutAgent } from "../../test/utils/agent-env.ts";
import { builtApp } from "./build.ts";

// 一条测试用的一套环境: 临时 HOME、临时项目、假的系统命令, 在里面跑构建出来的 cairn

/** 等网页起来、停下最多多久 */
const WEB_TIMEOUT_MS = 20_000;

/** 描述起好的网页 */
export type Web = {
  /** cairn web 打开浏览器用的网址 */
  url: string;
  /** 停掉它, 和在终端里按 Ctrl+C 一样 */
  stop: () => Promise<void>;
};

/** 描述命令行看到的一张卡片、一个 Task 或一个版本: 每行一条, 连着的空格并成一个, 历史去掉时间 */
export type Shown = string[];

/** 描述一套环境 */
export type Cairn = {
  /** 项目文件夹, 一开始是空的 */
  root: string;
  /** 临时的 HOME */
  home: string;
  /** 在项目文件夹里建 .cairn/, 代替要终端的 cairn init */
  init: () => void;
  /** 新建一个版本, 代替要终端的 cairn version new, 返回编号 */
  addVersion: (version: { type: VersionType; goal?: string; gates?: string[] }) => string;
  /** 跑一条命令, 返回打出的内容, 失败就抛错; input 写进它的标准输入 */
  run: (args: string[], input?: string) => Promise<string>;
  /** 跑 card show、task show、version show */
  show: (kind: "card" | "task" | "version", id: string) => Promise<Shown>;
  /** 在项目文件夹里起 cairn web */
  startWeb: () => Promise<Web>;
  /** 停掉起过的网页, 删掉整个临时目录 */
  cleanup: () => Promise<void>;
};

/** 写一个可执行的 sh 脚本 */
function writeScript(file: string, body: string): void {
  writeFileSync(file, `#!/bin/sh\n${body}\n`, { mode: 0o755 });
}

/** 返回跑 cairn 的环境: 不会被当成 agent, HOME 是临时的, 先找假的 open 和 osascript, 固定成英文 */
function cairnEnv(home: string, bin: string): NodeJS.ProcessEnv {
  const env = envWithoutAgent();
  // Playwright 会设 NODE_ENV 和 FORCE_COLOR, 用户的终端里没有
  for (const name of ["NODE_ENV", "FORCE_COLOR", "LC_ALL", "LC_MESSAGES"]) delete env[name];
  return {
    ...env,
    HOME: home,
    LANG: "en_US.UTF-8",
    PATH: `${bin}${delimiter}${process.env.PATH}`,
  };
}

/** 等 ready 返回值, 到时间或者进程先退出了就带上它打出的内容抛错 */
async function waitFor<T>(web: ChildProcess, output: () => string, ready: () => T | undefined) {
  const deadline = Date.now() + WEB_TIMEOUT_MS;
  for (;;) {
    const value = ready();
    if (value !== undefined) return value;
    if (web.exitCode !== null) throw new Error(`cairn web exited:\n${output()}`);
    if (Date.now() > deadline) throw new Error(`cairn web did not start:\n${output()}`);
    await sleep(50);
  }
}

/** 停掉一个进程, 等它退出; 停不下来就强行结束并抛错 */
async function stopProcess(web: ChildProcess): Promise<void> {
  if (web.exitCode !== null || web.signalCode !== null) return;
  const exited = once(web, "exit");
  web.kill("SIGINT");
  const timer = setTimeout(() => web.kill("SIGKILL"), WEB_TIMEOUT_MS);
  await exited;
  clearTimeout(timer);
  if (web.signalCode === "SIGKILL") throw new Error("cairn web did not stop on SIGINT");
}

/** 去掉排版用的空格和历史里的时间, 只留内容 */
function shownLines(output: string): Shown {
  return output
    .split("\n")
    .map((line) =>
      line
        .replace(/\s+/g, " ")
        .replace(/^│ \d{4}-\d{2}-\d{2} \d{2}:\d{2} /, "│ ")
        .trim(),
    )
    .filter((line) => line !== "");
}

/** 建一套环境 */
export function createCairn(): Cairn {
  // macOS 的 tmpdir 是符号链接, 先取真实路径
  const base = realpathSync(mkdtempSync(join(tmpdir(), "cairn-e2e-")));
  const [home, bin, root] = [join(base, "home"), join(base, "bin"), join(base, "shop")];
  for (const dir of [home, bin, root]) mkdirSync(dir);
  const opened = join(base, "opened.log");
  writeScript(join(bin, "open"), `echo "$@" >> "${opened}"`);
  // 真的会弹出系统窗口; 退出码不是 0 时网页改弹填路径的弹框
  writeScript(join(bin, "osascript"), "exit 1");

  const env = cairnEnv(home, bin);
  const app = builtApp();
  const webs: ChildProcess[] = [];

  const run = (args: string[], input = "") =>
    new Promise<string>((resolve, reject) => {
      const child = execFile(
        process.execPath,
        [app, ...args],
        { cwd: root, env },
        (error, stdout, stderr) => {
          if (error === null) return resolve(stdout);
          reject(new Error(`cairn ${args.join(" ")} failed:\n${stdout}${stderr}`));
        },
      );
      child.stdin?.end(input);
    });

  return {
    root,
    home,
    init: () =>
      createCairnDir(root, {
        // 每个项目不一样: 停掉以后端口被别的测试占走时, 打开的页面不会读到它的数据
        id: randomBytes(4).toString("hex"),
        title: "shop",
        description: "An online shop",
      }),
    addVersion: ({ type, goal, gates = [] }) => {
      const db = openDb(cairnPaths(root).db);
      try {
        return createVersion(db, root, { type, goal, gates }).id;
      } finally {
        db.close();
      }
    },
    run,
    show: async (kind, id) => shownLines(await run([kind, "show", id])),
    startWeb: async () => {
      rmSync(opened, { force: true });
      const web = spawn(process.execPath, [app, "web"], { cwd: root, env, stdio: "pipe" });
      webs.push(web);
      let output = "";
      for (const stream of [web.stdout, web.stderr]) {
        stream.on("data", (chunk) => {
          output += chunk;
        });
      }
      // 打开浏览器是最后一步, 这时已经在监听
      const url = await waitFor(
        web,
        () => output,
        () => {
          const log = existsSync(opened) ? readFileSync(opened, "utf8") : "";
          return log.endsWith("\n") ? log.trim() : undefined;
        },
      );
      return { url, stop: () => stopProcess(web) };
    },
    cleanup: async () => {
      try {
        await Promise.all(webs.map(stopProcess));
      } finally {
        rmSync(base, { recursive: true, force: true });
      }
    },
  };
}
