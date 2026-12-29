import { homedir } from "node:os";
import type { ActionFunctionArgs } from "react-router";
import { openProjectAt } from "#core/services/context.ts";
import { changeFocus } from "#core/services/focus.ts";
import type { FocusRequest } from "../focus.ts";
import { withProjectRoot } from "../load.server.ts";
import { submitResult } from "../submit.server.ts";

/** 勾选或取消一个聚焦的版本 */
export function action(args: ActionFunctionArgs) {
  return withProjectRoot(args, async (root) => {
    const { version, focused }: FocusRequest = await args.request.json();
    // 库打不开也当成结果: 菜单开在侧栏上, 抛出去会连侧栏一起换成错误页
    return submitResult(() => {
      using project = openProjectAt(root, homedir());
      return { kind: "done", value: changeFocus(project, version, focused) };
    }, root);
  });
}
