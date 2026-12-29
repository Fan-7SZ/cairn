import { isRouteErrorResponse } from "react-router";
import type { CardTree, ProjectTree } from "#core/services/tree.ts";
import type { JsonProblem } from "#core/store/json.ts";

// 页面出错的几种情况

/** 描述页面读不出来的原因 */
export type PageError =
  | { kind: "invalidFile"; file: string; problems: JsonProblem[] }
  /** path 是项目原来的文件夹, 网址里的编号认不出来时没有 */
  | { kind: "projectNotFound"; path?: string }
  | { kind: "notFound"; id: string }
  | { kind: "pageNotFound" }
  | { kind: "unexpected"; message: string };

/** 描述侧栏的树, 读不出来时是原因 */
export type LoadedTree = CardTree | ProjectTree | { kind: "error"; error: PageError };

/** 从错误页拿到的错误里取出原因 */
export function pageErrorOf(error: unknown): PageError {
  if (!isRouteErrorResponse(error)) {
    return { kind: "unexpected", message: error instanceof Error ? error.message : String(error) };
  }
  // React Router 自己报的错带的是一句话, 比如页面不接受提交
  return typeof error.data === "string"
    ? { kind: "unexpected", message: error.data }
    : (error.data as PageError);
}
