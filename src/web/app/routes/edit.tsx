import type { ActionFunctionArgs } from "react-router";
import { applyEdit } from "../edit.server.ts";
import type { EditRequest } from "../edit-request.ts";
import { withProject } from "../load.server.ts";
import { submitResult } from "../submit.server.ts";

/** 改卡片、Task、版本、项目的内容, 几个页面都提交到这里 */
export function action(args: ActionFunctionArgs) {
  return withProject(args, async (project) => {
    const request: EditRequest = await args.request.json();
    return submitResult(() => applyEdit(project, request), project.root);
  });
}
