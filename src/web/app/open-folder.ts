import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { showNotDone } from "./components/toasts.tsx";
import { askWindow } from "./file-window.ts";
import { useDialogSubmit, useSubmit } from "./submit.ts";

// 打开一个文件夹: 弹出系统的窗口去选, 窗口弹不出来时填路径

/** 描述要打开哪个文件夹 */
export type OpenRequest = { path: string };

/** 描述能在里面新建项目的文件夹, shownPath 是给人看的路径, name 是默认的项目名称 */
export type NewFolder = { path: string; shownPath: string; name: string };

/** 描述选的附属 worktree, main 是主工作区里对应的位置 */
export type ChosenWorktree = { kind: "worktree"; shownPath: string; main: NewFolder };

/** 描述选的文件夹是什么: 已经打开的项目, 普通文件夹, 主工作区还不是项目的附属 worktree */
export type ChosenFolder =
  | { kind: "project"; id: string; title: string }
  | { kind: "folder"; folder: NewFolder }
  | ChosenWorktree;

/** 管选文件夹的窗口: 关掉之前不能再点, 换了一页时窗口跟着关掉 */
export function useFolderWindow({
  onChosen,
  onUnavailable,
}: {
  onChosen: (path: string) => void;
  onUnavailable: () => void;
}) {
  const { pathname } = useLocation();
  const [choosing, setChoosing] = useState(false);
  const request = useRef<AbortController>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 换了一页就关掉
  useEffect(() => () => request.current?.abort(), [pathname]);
  const choose = async () => {
    setChoosing(true);
    request.current = new AbortController();
    const choice = await askWindow("/choose-folder", request.current.signal);
    setChoosing(false);
    if (choice.kind === "chosen") onChosen(choice.path);
    if (choice.kind === "unavailable") onUnavailable();
  };
  return { choosing, choose };
}

/** 管打开项目: choose 弹窗口去选, openPath 直接打开一个路径, dialog 是填路径的弹框; 不是项目时交给 onNew */
export function useOpenFolder(onNew: (chosen: ChosenFolder) => void) {
  const navigate = useNavigate();
  const onOpened = (chosen: ChosenFolder) => {
    if (chosen.kind === "project") navigate(`/${chosen.id}`);
    else onNew(chosen);
  };
  const submit = useSubmit<ChosenFolder, never>((result) => {
    if (result.kind === "done") onOpened(result.value);
    if (result.kind === "refused") showNotDone(result.reason);
  }, "/open-folder");
  const { dialog: control, submit: submitFilled } = useDialogSubmit<ChosenFolder, never>({
    action: "/open-folder",
    onDone: onOpened,
  });
  const openPath = (path: string) => submit({ path } satisfies OpenRequest);
  const { choosing, choose } = useFolderWindow({
    onChosen: openPath,
    onUnavailable: () => control.onOpenChange(true),
  });
  const onConfirm = (path: string) => submitFilled({ path } satisfies OpenRequest);
  return { choosing, choose, openPath, dialog: { control, onConfirm } };
}
