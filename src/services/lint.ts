import { findCard } from "../store/db/cards.ts";
import { normalizeId } from "../store/db/ids.ts";
import { findTask } from "../store/db/tasks.ts";
import { findVersion } from "../store/db/versions.ts";
import { JsonFileError } from "../store/json.ts";
import { cardPaths, taskPaths, versionPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { readGates } from "../store/schemas/gates.ts";
import { readTask } from "../store/schemas/task.ts";
import { readVersion } from "../store/schemas/version.ts";
import type { Ctx } from "./context.ts";

// cairn lint 的用例: 按编号检查数据文件

/** 描述一个编号的检查结果 */
export type LintResult = {
  id: string;
  result: "ok" | "failed" | "not found";
  files: { file: string; problems: string[] }[];
};

/** 读一遍文件, 返回格式不对的地方 */
function check(
  file: string,
  read: (file: string) => unknown,
): { file: string; problems: string[] }[] {
  try {
    read(file);
    return [];
  } catch (error) {
    if (error instanceof JsonFileError) return [{ file: error.file, problems: error.problems }];
    throw error;
  }
}

/** 描述一个要检查的数据文件 */
type LintTarget = {
  /** 数据文件的路径 */
  file: string;
  /** 读取并校验这个文件的函数, 格式不对就抛错 */
  read: (file: string) => unknown;
};

/** 列出一个编号要查的文件和读取函数, 找不到返回 null */
function filesOf(ctx: Ctx, id: string): LintTarget[] | null {
  if (/^C\d+$/.test(id)) {
    return findCard(ctx.db, id) ? [{ file: cardPaths(ctx.root, id).json, read: readCard }] : null;
  }
  if (/^T\d+$/.test(id)) {
    const row = findTask(ctx.db, id);
    return row ? [{ file: taskPaths(ctx.root, row.card_id, id).json, read: readTask }] : null;
  }
  // 其余当版本的编号或版本号; foo 这种写法也走这里, 找不到就是 not found
  const version = findVersion(ctx.db, id);
  if (!version) return null;
  const vp = versionPaths(ctx.root, version.id);
  return [
    { file: vp.json, read: readVersion },
    { file: vp.gates, read: readGates },
  ];
}

/** 逐个检查编号的数据文件 */
export function lintObjects(ctx: Ctx, ids: string[]): LintResult[] {
  return ids.map((input) => {
    const id = normalizeId(input);
    const targets = filesOf(ctx, id);
    if (targets === null) return { id, result: "not found", files: [] };
    const files = targets.flatMap((target) => check(target.file, target.read));
    return { id, result: files.length === 0 ? "ok" : "failed", files };
  });
}
