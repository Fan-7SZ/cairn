import { existsSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";
import { LocateError, locateRoot, mainPathOf } from "../store/locate.ts";
import { initTargetOf } from "./init.ts";

// 判断用户选的、填的文件夹是什么

/** 描述一个路径是什么: 在项目里, 普通文件夹, 附属 worktree, 不是一个存在的文件夹; path 是它的绝对路径 */
export type Folder =
  /** root 是项目文件夹, 不一定是选的那个 */
  | { kind: "project"; root: string }
  | { kind: "folder"; path: string }
  /** 主工作区还不是项目, main 是主工作区里对应的位置 */
  | { kind: "worktree"; path: string; main: string }
  | { kind: "missing" };

/** 返回 path 所在的项目文件夹, 不在项目里返回 undefined */
function projectRootOf(path: string): string | undefined {
  try {
    return locateRoot(path);
  } catch (error) {
    if (error instanceof LocateError) return undefined;
    throw error;
  }
}

/** 换成绝对路径, 认 ~ 开头的; 不是一个存在的文件夹时返回 undefined */
function existingFolder(home: string, input: string): string | undefined {
  const path = resolve(fullPath(home, input));
  return existsSync(path) && statSync(path).isDirectory() ? path : undefined;
}

/** 判断一个路径是什么, 和命令行一样往上找项目, 认 ~ 开头的 */
export function identifyFolder(home: string, input: string): Folder {
  const path = existingFolder(home, input);
  if (path === undefined) return { kind: "missing" };
  const root = projectRootOf(path);
  if (root !== undefined) return { kind: "project", root };
  const main = mainPathOf(path);
  return main === null ? { kind: "folder", path } : { kind: "worktree", path, main };
}

/** 判断新建项目时选的路径是什么, 不往上找: 上级是项目的也是普通文件夹 */
export function identifyNewFolder(home: string, input: string): Folder {
  const path = existingFolder(home, input);
  if (path === undefined) return { kind: "missing" };
  const target = initTargetOf(path);
  switch (target.kind) {
    case "free":
      return { kind: "folder", path };
    case "exists":
      return { kind: "project", root: path };
    case "worktree": {
      const { main } = target;
      return initTargetOf(main).kind === "exists"
        ? { kind: "project", root: main }
        : { kind: "worktree", path, main };
    }
  }
}

/** 把 ~ 开头的路径换成用户目录里的 */
function fullPath(home: string, path: string): string {
  const inHome = path === "~" || path.startsWith("~/") || path.startsWith(`~${sep}`);
  return inHome ? home + path.slice(1) : path;
}

/** 把用户目录里的路径写成 ~ 开头的, 给人看 */
export function shortPath(home: string, path: string): string {
  const inHome = path === home || path.startsWith(home + sep);
  return inHome ? `~${path.slice(home.length)}` : path;
}
