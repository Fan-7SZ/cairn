import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import type { FilledVersion } from "./components/version-dialogs.tsx";
import { readForDialog } from "./dialog-data.ts";
import { useDialogSubmit } from "./submit.ts";

// 新建版本的弹框: 打开时读什么, 提交到哪, 建好以后去哪

/** 返回读弹框的数据、提交新版本的地址 */
function useNewVersionUrl(): string {
  return `/${useParams().project}/new-version`;
}

/** 管发布过 1.0.0 没有; load 去读, 读不出来时出一行原因, 返回 false */
export function useHasMajor() {
  const url = useNewVersionUrl();
  const [hasMajor, setHasMajor] = useState(false);
  const load = async () => {
    const data = await readForDialog<{ hasMajor: boolean }>(url);
    if (data === undefined) return false;
    setHasMajor(data.hasMajor);
    return true;
  };
  return { hasMajor, load };
}

/** 管新建版本的弹框, 建好以后到新版本的页面; open 先读再打开 */
export function useNewVersion() {
  const { project } = useParams();
  const navigate = useNavigate();
  const { hasMajor, load } = useHasMajor();
  const { dialog: control, submit } = useDialogSubmit<{ id: string }, never>({
    action: useNewVersionUrl(),
    onDone: ({ id }) => navigate(`/${project}/versions/${id}`),
  });
  const open = async () => {
    if (await load()) control.onOpenChange(true);
  };
  const onConfirm = (version: FilledVersion) => submit(version);
  return { open, dialog: { control, hasMajor, onConfirm } };
}
