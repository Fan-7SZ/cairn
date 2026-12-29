import { homedir } from "node:os";
import type { ActionFunctionArgs } from "react-router";
import { createProject } from "#core/services/web.ts";
import type { NewProjectRequest } from "../new-project.ts";
import { chosenFolder } from "../open-folder.server.ts";
import { submitResult } from "../submit.server.ts";

/** 在提交来的文件夹里新建项目, 这时不能建了就返回它是什么 */
export async function action({ request }: ActionFunctionArgs) {
  const { path, ...answers }: NewProjectRequest = await request.json();
  const home = homedir();
  return submitResult(() => {
    const result = createProject(home, path, answers);
    return { kind: "done", value: result.kind === "created" ? result : chosenFolder(home, result) };
  });
}
