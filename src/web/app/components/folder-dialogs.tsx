import { useState } from "react";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Alert, AlertText } from "../ui/alert.tsx";
import { Field, FieldDescription, FieldLabel } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";
import { ActionForm, dialogOf } from "./action-dialog.tsx";

// 选文件夹的窗口弹不出来时, 填路径的弹框

type FolderPathProps = {
  control: DialogControl;
  title: string;
  /** 主按钮上写什么 */
  confirm: string;
  /** 收到的路径去掉了首尾空白 */
  onConfirm: (path: string) => void;
};

function FolderPathForm({ control, title, confirm, onConfirm }: FolderPathProps) {
  const [path, setPath] = useState("");
  return (
    <ActionForm
      // 没执行的原因写在输入框下面, 不写在最上面
      control={{ ...control, refused: undefined }}
      title={title}
      confirm={confirm}
      ready={path.trim() !== ""}
      // 系统窗口选的不经过这里, 文件夹的名字能以空格结尾
      onConfirm={() => onConfirm(path.trim())}
    >
      <Field>
        <FieldLabel>{t("web.dialog.folderPath.label")}</FieldLabel>
        <Input
          placeholder={t("web.dialog.folderPath.example")}
          value={path}
          onValueChange={setPath}
        />
        <FieldDescription>{t("web.dialog.folderPath.unavailable")}</FieldDescription>
      </Field>
      {control.refused !== undefined && (
        <Alert variant="destructive">
          <AlertText>{control.refused}</AlertText>
        </Alert>
      )}
    </ActionForm>
  );
}

/** 画填文件夹路径的弹框 */
export const FolderPathDialog = dialogOf(FolderPathForm, { size: "medium" });
