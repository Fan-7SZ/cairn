import { useState } from "react";
import { t } from "#core/utils/i18n.ts";
import type { FilledTask } from "../card-request.ts";
import type { DialogControl } from "../submit.ts";
import { Field, FieldLabel } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";
import { Textarea } from "../ui/textarea.tsx";
import { ActionForm, dialogOf } from "./action-dialog.tsx";

// Task 的弹框: 添加

function AddTaskForm({
  control,
  onConfirm,
}: {
  control: DialogControl;
  onConfirm: (task: FilledTask) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.task.add")}
      confirm={t("web.dialog.add")}
      ready={title.trim() !== ""}
      onConfirm={() => onConfirm({ title, description })}
    >
      <Field>
        <FieldLabel>{t("web.text.title")}</FieldLabel>
        <Input value={title} onChange={(event) => setTitle(event.target.value)} />
      </Field>
      <Field>
        <FieldLabel optional>{t("web.text.description")}</FieldLabel>
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
      </Field>
    </ActionForm>
  );
}

/** 画添加 Task 的弹框 */
export const AddTaskDialog = dialogOf(AddTaskForm);
