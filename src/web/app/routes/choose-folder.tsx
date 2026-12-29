import type { ActionFunctionArgs } from "react-router";
import { chooseFolder } from "../file-window.server.ts";

/** 弹出系统的选文件夹窗口, 请求断开时关掉窗口 */
export function action({ request }: ActionFunctionArgs) {
  return chooseFolder(request.signal);
}
