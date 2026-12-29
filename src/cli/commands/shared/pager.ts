import { spawn } from "node:child_process";
import { basename } from "node:path";
import { isPlainOutput } from "./tty.ts";

type PageOptions = {
  /** pager 是 less 时超出屏幕的部分截掉, 左右翻 */
  chop?: boolean;
};

/** 把输出交给 pager 翻看, 翻页由pager决定, agent输出直接打印 */
export async function page(text: string, options: PageOptions = {}): Promise<void> {
  if (await isPlainOutput()) {
    console.log(text);
    return;
  }
  const [cmd, ...args] = (process.env.PAGER?.trim() || "less").split(/\s+/);
  // -F 一屏放得下直接退出, -R 保留颜色, -X 退出后内容留在终端, -S 超出屏幕的部分截掉、左右翻; 放最前面, PAGER 里写的参数能再盖过它
  if (basename(cmd) === "less") args.unshift(options.chop === true ? "-FRXS" : "-FRX");
  const child = spawn(cmd, args, { stdio: ["pipe", "inherit", "inherit"] });
  await new Promise<void>((resolve) => {
    // 找不到 pager 程序
    child.on("error", () => {
      console.log(text);
      resolve();
    });
    child.on("close", () => resolve());
    // 没看完就按 q, 往 stdin 写剩下的会 EPIPE
    child.stdin.on("error", () => {});
    child.stdin.end(`${text}\n`);
  });
}
