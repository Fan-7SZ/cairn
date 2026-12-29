import { type ReactNode, type Ref, useEffect, useRef, useState } from "react";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Alert, AlertText } from "../ui/alert.tsx";
import {
  EditableText,
  EditForm,
  EditTextInput,
  EditTitleInput,
  LongText,
  TextColumn,
  TextNote,
} from "../ui/editable.tsx";
import { PageHeaderTitle } from "../ui/page-header.tsx";
import { Body } from "../ui/text.tsx";

// 标题、描述、目标: 点一下就地改

/** 描述怎么改: 开关和提交结果跟弹框是同一套 */
export type Edit = {
  control: DialogControl;
  onSave: (value: string) => void;
};

type InlineEditProps = {
  value: string;
  /** 不给就只能看 */
  edit?: Edit;
};

/** 画没保存成的原因: 规则不让做, 或者别处改过 */
export function EditAlerts({ control: { refused, changed } }: { control: DialogControl }) {
  return (
    <>
      {refused !== undefined && (
        <Alert variant="destructive">
          <AlertText>{refused}</AlertText>
        </Alert>
      )}
      {changed && (
        <Alert variant="warning">
          <AlertText>{t("web.text.overwrite")}</AlertText>
        </Alert>
      )}
    </>
  );
}

/** 画正在改的样子, 没保存成的原因写在输入框下面 */
function EditBox({
  value: old,
  edit: { control, onSave },
  required,
  children,
}: Required<InlineEditProps> & {
  required: boolean;
  children: (input: { value: string; onValueChange: (value: string) => void }) => ReactNode;
}) {
  const [value, setValue] = useState(old);
  return (
    <EditForm
      ready={!required || value.trim() !== ""}
      onCancel={() => control.onOpenChange(false)}
      onSubmit={() => onSave(value)}
    >
      {children({ value, onValueChange: setValue })}
      <EditAlerts control={control} />
    </EditForm>
  );
}

/** 返回平时那段文字要接的: 点了进入编辑, 关掉以后焦点回到它上面 */
function useEditTrigger(edit: Edit | undefined): {
  ref: Ref<HTMLSpanElement>;
  onEdit?: () => void;
} {
  const ref = useRef<HTMLSpanElement>(null);
  const open = edit?.control.open ?? false;
  const wasOpen = useRef(open);
  useEffect(() => {
    if (wasOpen.current && !open) ref.current?.focus();
    wasOpen.current = open;
  }, [open]);
  return { ref, onEdit: edit && (() => edit.control.onOpenChange(true)) };
}

/** 描述能原地改的单行文字 */
type TitleKind = "title" | "projectName";

function titleLabel(kind: TitleKind): string {
  switch (kind) {
    case "title":
      return t("web.text.title");
    case "projectName":
      return t("web.text.projectName");
  }
}

/** 画标题、项目名称, 按回车保存, 不能清空; lock 是不能改的原因 */
export function EditableTitle({
  kind,
  size,
  value,
  edit,
  lock,
}: InlineEditProps & { kind: TitleKind; size?: "large" | "medium"; lock?: string }) {
  const trigger = useEditTrigger(edit);
  if (edit?.control.open) {
    return (
      <EditBox value={value} edit={edit} required>
        {(input) => <EditTitleInput size={size} aria-label={titleLabel(kind)} {...input} />}
      </EditBox>
    );
  }
  return (
    <PageHeaderTitle size={size} lock={lock}>
      <EditableText {...trigger}>{value}</EditableText>
    </PageHeaderTitle>
  );
}

/** 描述能原地改的一段话 */
type DescriptionKind = "description" | "goal";

function descriptionTexts(kind: DescriptionKind) {
  switch (kind) {
    case "description":
      return { label: t("web.text.description"), none: t("web.text.noDescription") };
    case "goal":
      return { label: t("web.text.goal"), none: t("web.text.noGoal") };
  }
}

/** 画描述、目标, 太长时先收起; required 是不能清空, note 是跟在后面的说明 */
export function EditableDescription({
  kind,
  value,
  edit,
  required = false,
  note,
}: InlineEditProps & { kind: DescriptionKind; required?: boolean; note?: string }) {
  const trigger = useEditTrigger(edit);
  const { label, none } = descriptionTexts(kind);
  if (edit?.control.open) {
    return (
      <TextColumn>
        <EditBox value={value} edit={edit} required={required}>
          {(input) => <EditTextInput aria-label={label} {...input} />}
        </EditBox>
      </TextColumn>
    );
  }
  return (
    <TextColumn>
      {value === "" ? (
        <EditableText {...trigger}>
          <Body as="span" tone="muted">
            {none}
          </Body>
          {note && <TextNote>{note}</TextNote>}
        </EditableText>
      ) : (
        <LongText {...trigger} note={note}>
          {value}
        </LongText>
      )}
    </TextColumn>
  );
}
