import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import type { Editor } from "#core/store/schemas/web.ts";

// 用选的编辑器打开文件, 不管是什么格式, 脚本不会被运行

const run = promisify(execFile);

async function openOnMac(file: string): Promise<void> {
  await run("open", ["-t", file]);
}

/** 打开记事本; 它到窗口关掉才退出, 起来了就算打开 */
function openOnWindows(file: string): Promise<void> {
  return new Promise((done, fail) => {
    // 不加 detached 的话, cairn web 一停记事本也跟着关
    const notepad = spawn("notepad", [file], { detached: true, stdio: "ignore" });
    notepad.once("error", fail);
    notepad.once("spawn", () => {
      notepad.unref();
      done();
    });
  });
}

/** 问出打开文字文件的默认程序, 用它打开 */
async function openOnLinux(file: string): Promise<void> {
  const { stdout } = await run("xdg-mime", ["query", "default", "text/plain"]);
  const launch = run("gtk-launch", [stdout.trim(), file]);
  await new Promise<void>((done, fail) => {
    launch.catch(fail);
    // 编辑器会一直占着它的输出, 等 launch 的话要等到编辑器关掉
    launch.child.once("exit", (code) => {
      if (code === 0) done();
    });
  });
}

async function openInCodeOnMac(file: string): Promise<void> {
  // code 命令要自己装, 很多人没有
  await run("open", ["-b", "com.microsoft.VSCode", file]);
}

/** 经 PowerShell 跑 code, 它是 .cmd, 不能直接跑 */
async function openInCodeOnWindows(file: string): Promise<void> {
  // 路径从环境变量收, 自己带上引号, 不然里面的 & 会被当成命令
  const script = `$ErrorActionPreference = 'Stop'
& code ('"' + $env:CAIRN_FILE + '"')
exit $LASTEXITCODE`;
  const env = { ...process.env, CAIRN_FILE: file };
  await run("powershell", ["-NoProfile", "-Command", script], { env });
}

async function openInCodeOnLinux(file: string): Promise<void> {
  await run("code", [file]);
}

/** 按现在的系统用 VS Code 打开 */
function openInCode(file: string): Promise<void> {
  switch (process.platform) {
    case "darwin":
      return openInCodeOnMac(file);
    case "win32":
      return openInCodeOnWindows(file);
    default:
      return openInCodeOnLinux(file);
  }
}

/** 按现在的系统用自带的文本编辑器打开 */
function openInSystemEditor(file: string): Promise<void> {
  switch (process.platform) {
    case "darwin":
      return openOnMac(file);
    case "win32":
      return openOnWindows(file);
    default:
      return openOnLinux(file);
  }
}

/** 用 editor 打开, file 是绝对路径 */
export function openInEditor(file: string, editor: Editor): Promise<void> {
  switch (editor) {
    case "system":
      return openInSystemEditor(file);
    case "vscode":
      return openInCode(file);
  }
}
