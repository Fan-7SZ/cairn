import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Body } from "../ui/text.tsx";
import { ActionForm, dialogOf } from "./action-dialog.tsx";

// 有没保存的内容就要离开时的弹框

function DiscardContent({ control, onConfirm }: { control: DialogControl; onConfirm: () => void }) {
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.discard.title")}
      confirm={t("web.dialog.discard.submit")}
      destructive
      onConfirm={onConfirm}
    >
      <Body>{t("web.dialog.discard.text")}</Body>
    </ActionForm>
  );
}

/** 问要不要放弃没保存的内容 */
export const DiscardDialog = dialogOf(DiscardContent, { hasFields: false });
