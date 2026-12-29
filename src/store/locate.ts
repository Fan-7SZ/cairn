import { existsSync, readFileSync, statSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { t } from "../utils/i18n.ts";

/** 描述找不到 .cairn/ 的错误 */
export class LocateError extends Error {
  readonly from: string;

  constructor(from: string) {
    super(t("common.store.notProject", { from }));
    this.name = "LocateError";
    this.from = from;
  }
}

/** 判断一个文件夹自己有没有 .cairn/ */
export function hasCairnDir(dir: string): boolean {
  const candidate = join(dir, ".cairn");
  return existsSync(candidate) && statSync(candidate).isDirectory();
}

/** 描述附属 worktree 的根和主工作区的根 */
export type WorktreeRoots = {
  worktree: string;
  main: string;
};

/** 读出文件的第一行, 读不了返回 null */
function readFirstLine(path: string): string | null {
  try {
    return readFileSync(path, "utf8").split(/\r?\n/)[0] ?? null;
  } catch {
    return null;
  }
}

/** 找出 dir 所在附属 worktree 的根和主工作区的根, 不在附属 worktree 里返回 null */
export function mainWorktreeOf(dir: string): WorktreeRoots | null {
  let current = resolve(dir);
  while (true) {
    const dotGit = join(current, ".git");
    if (existsSync(dotGit)) {
      if (statSync(dotGit).isDirectory()) {
        return null;
      }
      const line = readFirstLine(dotGit);
      if (line === null || !line.startsWith("gitdir:")) {
        return null;
      }
      const gitdirText = line.slice("gitdir:".length).trim();
      if (gitdirText === "") {
        return null;
      }
      const gitdir = resolve(current, gitdirText);
      if (!existsSync(gitdir) || !statSync(gitdir).isDirectory()) {
        return null;
      }
      const commondirText = readFirstLine(join(gitdir, "commondir"))?.trim();
      if (commondirText === undefined || commondirText === "") {
        return null;
      }
      const commondir = resolve(gitdir, commondirText);
      if (basename(commondir) !== ".git") {
        return null;
      }
      return { worktree: current, main: dirname(commondir) };
    }
    const parent = dirname(current);
    if (parent === current) {
      return null;
    }
    current = parent;
  }
}

/** 返回附属 worktree 里的 dir 在主工作区里对应的位置, 不在附属 worktree 里返回 null */
export function mainPathOf(dir: string): string | null {
  const roots = mainWorktreeOf(dir);
  return roots && join(roots.main, relative(roots.worktree, resolve(dir)));
}

/** 从 cwd 往上找项目根, 找不到就抛错 */
export function locateRoot(cwd: string = process.cwd()): string {
  let dir = mainPathOf(cwd) ?? resolve(cwd);
  while (true) {
    if (hasCairnDir(dir)) {
      return dir;
    }
    const parent = dirname(dir);
    if (parent === dir) {
      throw new LocateError(cwd);
    }
    dir = parent;
  }
}
