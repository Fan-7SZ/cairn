import type { ActionFunctionArgs } from "react-router";
import type { Ctx } from "#core/services/context.ts";
import { getVersion } from "#core/services/versions.ts";
import { getRowById } from "#core/store/db/cards.ts";
import { getTaskById } from "#core/store/db/tasks.ts";
import { cardPaths, taskPaths, versionPaths } from "#core/store/paths.ts";
import type { Owner } from "../edit-request.ts";
import { chooseFile } from "../file-window.server.ts";
import { withProject } from "../load.server.ts";

/** 返回一个对象自己的文件夹, 项目是项目文件夹 */
function folderOf(ctx: Ctx, owner: Owner): string {
  const { db, root } = ctx;
  switch (owner.kind) {
    case "card":
      return cardPaths(root, getRowById(db, owner.id).id).dir;
    case "task": {
      const { id, card_id } = getTaskById(db, owner.id);
      return taskPaths(root, card_id, id).dir;
    }
    case "version":
      return versionPaths(root, getVersion(ctx, owner.id).id).dir;
    case "project":
      return root;
  }
}

/** 弹出系统的选文件窗口, 停在提交来的对象的文件夹; 请求断开时关掉窗口 */
export async function action(args: ActionFunctionArgs) {
  const folder = await withProject(args, async (project) => {
    const owner: Owner = await args.request.json();
    return folderOf(project, owner);
  });
  // 窗口可能开很久, 先关库
  return chooseFile(folder, args.request.signal);
}
