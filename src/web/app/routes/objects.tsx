import type { LoaderFunctionArgs } from "react-router";
import { listCandidates, type RelationKind } from "#core/services/related.ts";
import { withProject } from "../load.server.ts";

/** 列出能给 for 这张卡片或这个 Task 加成依赖或关联的卡片和 Task */
export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const { searchParams } = new URL(args.request.url);
    return listCandidates(
      project,
      searchParams.get("for") ?? "",
      searchParams.get("kind") as RelationKind,
    );
  });
}

/** 弹框打开时才读, 页面保存以后不跟着重读 */
export const shouldRevalidate = () => false;
