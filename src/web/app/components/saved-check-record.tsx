import { useNavigate } from "react-router";
import type { ListedCheckRecord } from "#core/services/check-records.ts";
import { t } from "#core/utils/i18n.ts";
import { useCheckText } from "../check.ts";
import type { AddCheckRequest, EditCheckRequest } from "../check-request.ts";
import { checkUrl } from "../files.ts";
import { toFileBreaks } from "../line-breaks.ts";
import { CheckRecordForm } from "./check-record-form.tsx";
import { checkRecordName } from "./check-record-header.tsx";
import { showDone } from "./toasts.tsx";

// 添加、编辑核对记录, 存好以后去哪

type Owner = { url: string; name: string };

/** 画添加一轮的正文, next 是打开时预计的轮次和日期 */
export function SavedNewCheckRecord({
  owner,
  next,
}: {
  owner: Owner;
  next: { round: number; date: string };
}) {
  const navigate = useNavigate();
  const { text, setText, notSaved, save } = useCheckText(
    "",
    (text): AddCheckRequest => ({ text }),
    ({ round }) => {
      navigate(owner.url);
      showDone(t("web.toast.roundAdded", { round }));
    },
  );
  return (
    <CheckRecordForm
      label={t("web.page.newCheck")}
      owner={owner}
      name={t("web.list.round", { round: next.round })}
      date={next.date}
      cancelTo={owner.url}
      text={text}
      notSaved={notSaved}
      onTextChange={setText}
      onSave={save}
    />
  );
}

/** 画编辑一轮的正文, file 是打开时文件里的内容 */
export function SavedCheckRecord({
  owner,
  record,
  file,
}: {
  owner: Owner;
  record: ListedCheckRecord;
  file: string;
}) {
  const navigate = useNavigate();
  const url = checkUrl(owner.url, record);
  const { text, setText, notSaved, save } = useCheckText(
    file,
    (text, seen): EditCheckRequest => ({ seen, text: toFileBreaks(text, seen) }),
    () => navigate(url),
  );
  return (
    <CheckRecordForm
      label={t("web.page.editCheck")}
      owner={owner}
      name={checkRecordName(record)}
      date={"date" in record ? record.date : undefined}
      cancelTo={url}
      text={text}
      notSaved={notSaved}
      onTextChange={setText}
      onSave={save}
    />
  );
}
