import { t } from "#core/utils/i18n.ts";
import type { NotSaved } from "../check.ts";
import { Alert, AlertText } from "../ui/alert.tsx";
import { Button, LinkButton } from "../ui/button.tsx";
import { PageForm, PageFormText } from "../ui/page.tsx";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderBar,
  PageHeaderParent,
  PageHeaderPath,
  PageHeaderStep,
  PageHeaderTitle,
} from "../ui/page-header.tsx";
import { Textarea } from "../ui/textarea.tsx";

// 添加、编辑核对记录的页面正文: 页头、没写成的原因、一个纯文本框

function NotSavedAlert({ notSaved }: { notSaved: NotSaved }) {
  switch (notSaved.kind) {
    case "changed":
      return (
        <Alert variant="warning">
          <AlertText>{t("web.text.changed")}</AlertText>
        </Alert>
      );
    case "refused":
      return (
        <Alert variant="destructive">
          <AlertText>{notSaved.reason}</AlertText>
        </Alert>
      );
  }
}

function focus(input: HTMLTextAreaElement | null) {
  input?.focus();
}

/** 画写一轮核对记录的正文, owner 是所属页面的地址和名字, name 是这一轮叫什么, cancelTo 是取消以后去哪 */
export function CheckRecordForm({
  label,
  owner,
  name,
  date,
  cancelTo,
  text,
  notSaved,
  onTextChange,
  onSave,
}: {
  label: string;
  owner: { url: string; name: string };
  name: string;
  date?: string;
  cancelTo: string;
  text: string;
  notSaved?: NotSaved;
  onTextChange: (text: string) => void;
  onSave: () => void;
}) {
  return (
    <PageForm onSubmit={onSave}>
      <PageHeader>
        <PageHeaderBar>
          <PageHeaderPath>
            <PageHeaderParent to={owner.url}>{owner.name}</PageHeaderParent>
            <PageHeaderStep>{t("web.page.check")}</PageHeaderStep>
            <PageHeaderStep current>{name}</PageHeaderStep>
          </PageHeaderPath>
          <PageHeaderActions>
            <LinkButton variant="outline" to={cancelTo}>
              {t("web.dialog.cancel")}
            </LinkButton>
            <Button type="submit" disabled={text.trim() === ""}>
              {t("web.dialog.save")}
            </Button>
          </PageHeaderActions>
        </PageHeaderBar>
        <PageHeaderTitle note={date}>{name}</PageHeaderTitle>
      </PageHeader>
      <PageFormText>
        {notSaved && <NotSavedAlert notSaved={notSaved} />}
        <Textarea
          fill
          ref={focus}
          aria-label={label}
          placeholder={t("web.checkRecord.textHint")}
          value={text}
          onChange={(event) => onTextChange(event.target.value)}
        />
      </PageFormText>
    </PageForm>
  );
}
