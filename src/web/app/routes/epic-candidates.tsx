import type { LoaderFunctionArgs } from "react-router";
import { listCardsWithEpic } from "#core/services/epics.ts";
import { withProject } from "../load.server.ts";

/** 列出能加进分组的卡片和各自现在的分组 */
export function loader(args: LoaderFunctionArgs) {
  return withProject(args, listCardsWithEpic);
}

/** 弹框打开时才读, 页面保存以后不跟着重读 */
export const shouldRevalidate = () => false;
