import { homedir } from "node:os";
import type { ActionFunctionArgs } from "react-router";
import { openFolder } from "#core/services/web.ts";
import { chosenFolder } from "../open-folder.server.ts";
import type { OpenRequest } from "../open-folder.ts";
import { submitResult } from "../submit.server.ts";

/** 打开提交来的文件夹, 不存在时不执行 */
export async function action({ request }: ActionFunctionArgs) {
  const { path }: OpenRequest = await request.json();
  const home = homedir();
  return submitResult(() => ({
    kind: "done",
    value: chosenFolder(home, openFolder(home, path)),
  }));
}
