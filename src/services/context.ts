import { accessSync, constants } from "node:fs";
import { type Db, openProjectDb } from "../store/db/db.ts";
import { type CairnPaths, cairnPaths } from "../store/paths.ts";
import { t } from "../utils/i18n.ts";

// 用例层共用的类型, 打开一个项目, 和认出没有写权限的报错

/** 描述用例要用的库、项目根和用户目录 */
export type Ctx = { db: Db; root: string; home: string };

/** 描述打开的项目: 用例要用的几样和 .cairn/ 里的路径, 用完关库 */
export type ProjectContext = Ctx & { paths: CairnPaths; [Symbol.dispose](): void };

/** 打开一个文件夹里的项目, 打不开就抛错 */
export function openProjectAt(root: string, home: string): ProjectContext {
  const paths = cairnPaths(root);
  const db = openProjectDb(paths.db);
  return {
    root,
    paths,
    db,
    home,
    [Symbol.dispose]() {
      db.close();
    },
  };
}

/** 判断一个路径能不能写 */
function isWritable(path: string): boolean {
  try {
    accessSync(path, constants.W_OK);
    return true;
  } catch {
    return false;
  }
}

/** 把没有写权限引起的 SQLite 报错换成写明路径的, 别的原样返回 */
export function explainDbError(error: unknown, root: string): unknown {
  const code = error instanceof Error && "code" in error ? String(error.code) : "";
  if (!/^SQLITE_(CANTOPEN|READONLY)/.test(code)) return error;
  const { dir, db } = cairnPaths(root);
  const path = [dir, db].find((each) => !isWritable(each));
  // 都写得了就是别的原因
  if (path === undefined) return error;
  return new Error(t("common.store.noWritePermission", { path }));
}

/** 描述内容现在能改到哪一步: 全部, 只能加资料, 都不能改; 不能全改时带上原因 */
export type EditAccess =
  | { can: "all"; lock?: undefined }
  | { can: "add"; lock: "done" | "dropped" }
  | { can: "none"; lock: "locked" | "verified" | "released" };

/** 描述打开编辑看板要用的数据 几个编辑面板共用 */
export type EditTarget<T> = {
  id: string;
  data: T;
  jsonPath: string;
};
