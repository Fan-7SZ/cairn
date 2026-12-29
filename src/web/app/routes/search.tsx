import type { LoaderFunctionArgs } from "react-router";
import { searchData } from "#core/services/web-lists.ts";
import { withProject } from "../load.server.ts";

/** 列出侧栏能搜到的卡片、Task 和版本 */
export function loader(args: LoaderFunctionArgs) {
  return withProject(args, searchData);
}

/** 点进搜索框时才读, 不跟着页面重读 */
export const shouldRevalidate = () => false;
