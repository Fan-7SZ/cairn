import { t } from "#core/utils/i18n.ts";
import { useSubmit } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import { showNotDone } from "./toasts.tsx";

// 用本机的程序打开一个文件的按钮

/** 描述一次提交: 打开哪个文件, 用编辑器还是在文件夹中显示 */
export type OpenFileRequest = { path: string; how: "editor" | "folder" };

/** 返回打开文件的函数, 打不开时出一行原因 */
function useOpenFile(request: OpenFileRequest): () => void {
  const submit = useSubmit<null, never>((result) => {
    if (result.kind === "refused") showNotDone(result.reason);
  }, "/open-file");
  return () => void submit(request);
}

/** 画「用编辑器打开」, path 是本机文件的绝对路径 */
export function OpenInEditorButton({ path }: { path: string }) {
  const openFile = useOpenFile({ path, how: "editor" });
  return (
    <Button variant="outline" onClick={openFile}>
      {t("web.file.openInEditor")}
    </Button>
  );
}

/** 画「在文件夹中显示」, path 是本机文件或文件夹的绝对路径 */
export function ShowInFolderButton({ path }: { path: string }) {
  const openFile = useOpenFile({ path, how: "folder" });
  return (
    <Button variant="outline" onClick={openFile}>
      {t("web.file.showInFolder")}
    </Button>
  );
}
