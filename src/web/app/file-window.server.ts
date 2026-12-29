import { execFile } from "node:child_process";
import { resolve } from "node:path";
import { t } from "#core/utils/i18n.ts";
import type { FileChoice } from "./components/content-dialogs.tsx";

// 弹出系统自带的选文件、选文件夹窗口, 浏览器给不出绝对路径

/** 描述选什么; folder 是选文件时一开始停在哪, 选文件夹时照系统默认 */
type Target = { kind: "file"; folder: string } | { kind: "folder" };

/** 描述一条命令的结果, 没跑起来、中途被结束时 code 不是数字 */
type Finished = { code: unknown; stdout: string; stderr: string };

/** 跑一条命令, 等到它结束; signal 中止时结束它 */
function run(
  command: string,
  args: string[],
  signal: AbortSignal,
  env: Record<string, string> = {},
): Promise<Finished> {
  return new Promise((done) => {
    const options = { env: { ...process.env, ...env }, signal };
    execFile(command, args, options, (error, stdout, stderr) =>
      done({ code: error ? error.code : 0, stdout, stderr }),
    );
  });
}

/** 取出命令打出的路径; 文件名能以空格结尾, 只去掉换行 */
function pathOf({ stdout }: Finished): string {
  return stdout.replace(/\n$/, "");
}

/** 返回 osascript 的脚本, 提示和文件夹从参数收 */
function macScript({ kind }: Target): string {
  const choose =
    kind === "file"
      ? "choose file with prompt (item 1 of argv) default location (POSIX file (item 2 of argv))"
      : "choose folder with prompt (item 1 of argv)";
  return `on run argv
  POSIX path of (${choose})
end run`;
}

async function chooseOnMac(
  target: Target,
  prompt: string,
  signal: AbortSignal,
): Promise<FileChoice> {
  const folder = target.kind === "file" ? [target.folder] : [];
  const result = await run("osascript", ["-e", macScript(target), prompt, ...folder], signal);
  // 文件夹的路径末尾带斜杠, resolve 去掉它
  if (result.code === 0) return { kind: "chosen", path: resolve(pathOf(result)) };
  return { kind: /-128\)?\s*$/.test(result.stderr) ? "canceled" : "unavailable" };
}

/** 返回 PowerShell 的脚本, 提示和文件夹从环境变量收 */
function windowsScript({ kind }: Target): string {
  const dialog =
    kind === "file"
      ? `$dialog = New-Object System.Windows.Forms.OpenFileDialog
$dialog.Title = $env:CAIRN_PROMPT
$dialog.InitialDirectory = $env:CAIRN_FOLDER`
      : `$dialog = New-Object System.Windows.Forms.FolderBrowserDialog
$dialog.Description = $env:CAIRN_PROMPT`;
  const path = kind === "file" ? "$dialog.FileName" : "$dialog.SelectedPath";
  // 没有置顶的父窗口时会被浏览器挡住; 直接写字节, 不然中文按系统的编码输出
  return `$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
${dialog}
$owner = New-Object System.Windows.Forms.Form
$owner.TopMost = $true
if ($dialog.ShowDialog($owner) -eq 'OK') {
  $bytes = [System.Text.Encoding]::UTF8.GetBytes(${path})
  [Console]::OpenStandardOutput().Write($bytes, 0, $bytes.Length)
}`;
}

async function chooseOnWindows(
  target: Target,
  prompt: string,
  signal: AbortSignal,
): Promise<FileChoice> {
  const result = await run(
    "powershell",
    ["-NoProfile", "-STA", "-Command", windowsScript(target)],
    signal,
    { CAIRN_PROMPT: prompt, ...(target.kind === "file" && { CAIRN_FOLDER: target.folder }) },
  );
  if (result.code !== 0) return { kind: "unavailable" };
  const path = pathOf(result);
  return path === "" ? { kind: "canceled" } : { kind: "chosen", path };
}

async function chooseOnLinux(
  target: Target,
  prompt: string,
  signal: AbortSignal,
): Promise<FileChoice> {
  // 末尾的斜杠表示停在这个文件夹里, 不是选中它
  const what = target.kind === "file" ? `--filename=${target.folder}/` : "--directory";
  const result = await run("zenity", ["--file-selection", `--title=${prompt}`, what], signal);
  if (result.code === 0) return { kind: "chosen", path: pathOf(result) };
  // 没有图形界面时退出码也是 1
  const noDisplay = /open display/i.test(result.stderr);
  return { kind: result.code === 1 && !noDisplay ? "canceled" : "unavailable" };
}

/** 按现在的系统弹出窗口 */
function choose(target: Target, prompt: string, signal: AbortSignal): Promise<FileChoice> {
  switch (process.platform) {
    case "darwin":
      return chooseOnMac(target, prompt, signal);
    case "win32":
      return chooseOnWindows(target, prompt, signal);
    default:
      return chooseOnLinux(target, prompt, signal);
  }
}

/** 弹出选文件的窗口, 一开始停在 folder; signal 中止时关掉窗口 */
export function chooseFile(folder: string, signal: AbortSignal): Promise<FileChoice> {
  return choose({ kind: "file", folder }, t("web.fileWindow.file"), signal);
}

/** 弹出选文件夹的窗口; signal 中止时关掉窗口 */
export function chooseFolder(signal: AbortSignal): Promise<FileChoice> {
  return choose({ kind: "folder" }, t("web.fileWindow.folder"), signal);
}
