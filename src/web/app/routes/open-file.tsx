import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import type { ActionFunctionArgs } from "react-router";
import revealFile from "reveal-file";
import { loadEditor } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import type { OpenFileRequest } from "../components/open-in-editor-button.tsx";
import { openInEditor } from "../open-file.server.ts";
import type { SubmitResult } from "../submit-result.ts";

/** 取出打不开的原因, 命令自己报了就用它的原文 */
function reasonOf(error: Error & { stderr?: string }): string {
  return error.stderr?.trim() || error.message;
}

/** 用编辑器打开提交来的 path, 或者在文件夹中显示 */
export async function action({ request }: ActionFunctionArgs): Promise<SubmitResult<null, never>> {
  const { path, how }: OpenFileRequest = await request.json();
  // 换成绝对路径, 网址和命令行选项就只会当成文件名
  const file = resolve(path);
  if (!existsSync(file)) return { kind: "refused", reason: t("web.tree.fileNotFound") };
  try {
    await (how === "editor" ? openInEditor(file, loadEditor(homedir())) : revealFile(file));
    return { kind: "done", value: null };
  } catch (error) {
    return { kind: "refused", reason: reasonOf(error as Error) };
  }
}
