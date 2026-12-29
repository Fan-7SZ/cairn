import { useState } from "react";
import { useNavigate } from "react-router";
import type { InitAnswers } from "#core/services/init.ts";
import type { CreatedProject } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import { showDone, showNotDone } from "./components/toasts.tsx";
import {
  type ChosenFolder,
  type ChosenWorktree,
  type NewFolder,
  type OpenRequest,
  useFolderWindow,
} from "./open-folder.ts";
import { useDialogSubmit, useSubmit } from "./submit.ts";

// 新建项目: 选文件夹, 填四项, 建好后列出放了什么

/** 描述在哪个文件夹里新建, 填了什么 */
export type NewProjectRequest = { path: string } & InitAnswers;

/** 管填四项的弹框, 建好以后不关, 换成清单; 这时不能建了就关掉, 交给 onChosen */
function useCreate(onChosen: (chosen: ChosenFolder) => void) {
  const navigate = useNavigate();
  const [folder, setFolder] = useState<NewFolder>();
  const [created, setCreated] = useState<CreatedProject>();
  const { dialog: control, submit } = useDialogSubmit<CreatedProject | ChosenFolder, never>({
    action: "/new-project",
    onDone: (result) => {
      if (result.kind !== "created") return onChosen(result);
      setCreated(result);
      // 做完时已经关了, 再打开
      control.onOpenChange(true);
    },
  });
  const open = (next: NewFolder) => {
    setFolder(next);
    setCreated(undefined);
    control.onOpenChange(true);
  };
  const onConfirm = (answers: InitAnswers) =>
    folder && submit({ path: folder.path, ...answers } satisfies NewProjectRequest);
  const onEnter = () => {
    control.onOpenChange(false);
    navigate(`/${created?.id}/inbox`);
  };
  return { open, dialog: { control, folder, created, onConfirm, onEnter } };
}

/** 管请到主工作区新建的弹框, onConfirm 收到主工作区里对应的文件夹 */
function useMainWorktree(onConfirm: (main: NewFolder) => void) {
  const [worktree, setWorktree] = useState<ChosenWorktree>();
  const [open, onOpenChange] = useState(false);
  const show = (chosen: ChosenWorktree) => {
    setWorktree(chosen);
    onOpenChange(true);
  };
  const confirm = () => {
    onOpenChange(false);
    if (worktree) onConfirm(worktree.main);
  };
  const control = { open, onOpenChange, changed: false, refused: undefined, done: false };
  return { show, dialog: { control, worktree, onConfirm: confirm } };
}

/** 管新建项目: choose 先弹窗口选文件夹, start 接着已经选好的往下走, dialogs 是用到的弹框 */
export function useNewProject() {
  const navigate = useNavigate();
  const start = (chosen: ChosenFolder) => {
    switch (chosen.kind) {
      case "project":
        navigate(`/${chosen.id}`);
        showDone(t("web.toast.alreadyProject", { title: chosen.title }));
        break;
      case "folder":
        create.open(chosen.folder);
        break;
      case "worktree":
        mainWorktree.show(chosen);
        break;
    }
  };
  const create = useCreate(start);
  const mainWorktree = useMainWorktree(create.open);

  const action = "/open-new-folder";
  const submit = useSubmit<ChosenFolder, never>((result) => {
    if (result.kind === "done") start(result.value);
    if (result.kind === "refused") showNotDone(result.reason);
  }, action);
  const { dialog: pathControl, submit: submitFilled } = useDialogSubmit<ChosenFolder, never>({
    action,
    onDone: start,
  });
  const { choosing, choose } = useFolderWindow({
    onChosen: (path) => submit({ path } satisfies OpenRequest),
    onUnavailable: () => pathControl.onOpenChange(true),
  });
  const onPath = (path: string) => submitFilled({ path } satisfies OpenRequest);
  return {
    choosing,
    choose,
    start,
    dialogs: {
      path: { control: pathControl, onConfirm: onPath },
      create: create.dialog,
      mainWorktree: mainWorktree.dialog,
    },
  };
}
