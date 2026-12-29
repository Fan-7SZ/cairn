import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import { t } from "#core/utils/i18n.ts";
import type { FilledCard } from "./components/card-dialogs.tsx";
import type { EpicOption } from "./components/relation-properties.tsx";
import { showDone } from "./components/toasts.tsx";
import { readForDialog } from "./dialog-data.ts";
import { useDialogSubmit } from "./submit.ts";

// 新建卡片的弹框: 打开时读什么, 提交到哪, 建好以后提示什么

/** 描述项目里的页面从外层拿到的: 打开新建卡片的弹框 */
export type NewCardContext = { onNewCard: () => void };

/** 管新建卡片的弹框, 建好以后留在原来那页; open 先读分组再打开 */
export function useNewCard() {
  const { project } = useParams();
  const navigate = useNavigate();
  const url = `/${project}/new-card`;
  const [epics, setEpics] = useState<EpicOption[]>([]);
  const { dialog: control, submit } = useDialogSubmit<{ id: string }, never>({
    action: url,
    onDone: ({ id }) =>
      showDone(t("web.toast.created", { id }), () => navigate(`/${project}/cards/${id}`)),
  });
  const open = async () => {
    const data = await readForDialog<{ epics: EpicOption[] }>(url);
    if (data === undefined) return;
    setEpics(data.epics);
    control.onOpenChange(true);
  };
  const onConfirm = (card: FilledCard) => submit(card);
  return { open, dialog: { control, epics, onConfirm } };
}
