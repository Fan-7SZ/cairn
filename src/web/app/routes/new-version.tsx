import { homedir } from "node:os";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { openProjectAt } from "#core/services/context.ts";
import { createNewVersion, hasMajorRelease } from "#core/services/versions.ts";
import type { FilledVersion } from "../components/version-dialogs.tsx";
import { withProject, withProjectRoot } from "../load.server.ts";
import { submitResult } from "../submit.server.ts";

/** 读出新建版本的弹框要的数据 */
export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => ({ hasMajor: hasMajorRelease(project) }));
}

/** 新建一个版本 */
export function action(args: ActionFunctionArgs) {
  return withProjectRoot(args, async (root) => {
    const { type, goal }: FilledVersion = await args.request.json();
    // 库打不开也当成结果: 弹框开在侧栏上, 抛出去会连侧栏一起换成错误页
    return submitResult(() => {
      using project = openProjectAt(root, homedir());
      return { kind: "done", value: createNewVersion(project, type, goal) };
    }, root);
  });
}
