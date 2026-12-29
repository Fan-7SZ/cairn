import { useState } from "react";
import type { ShouldRevalidateFunctionArgs, SubmitTarget } from "react-router";
import type { WrittenCheckRecord } from "#core/services/check-records.ts";
import { clearUnsaved, useUnsaved } from "./connection.tsx";
import { toTextareaBreaks } from "./line-breaks.ts";
import { goneText, useSubmit } from "./submit.ts";

// 写核对记录的两个页面共用: 框里的内容, 怎么保存

/** 描述没写成的原因: 被别处改过, 再点一次才写; 或者不能写 */
export type NotSaved = { kind: "changed" } | { kind: "refused"; reason: string };

/** 提交以后不重读这一页: 存好了马上要走, 标题会先变; 没存成时文件可能没了, 会换成错误页, 写的内容就丢了 */
export function keepWritten({
  formMethod,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs): boolean {
  return formMethod === undefined && defaultShouldRevalidate;
}

/** 管框里的内容和保存, file 是打开时文件里的; payloadOf 收到框里的内容和现在文件里的 */
export function useCheckText(
  file: string,
  payloadOf: (text: string, seen: string) => SubmitTarget,
  onSaved: (record: WrittenCheckRecord) => void,
) {
  const [opened] = useState(() => toTextareaBreaks(file));
  const [text, setText] = useState(opened);
  const [seen, setSeen] = useState(file);
  const [notSaved, setNotSaved] = useState<NotSaved>();
  useUnsaved(text !== opened);
  const submit = useSubmit<WrittenCheckRecord, string>((result) => {
    switch (result.kind) {
      case "done":
        // 要在跳走之前, 不然会问要不要放弃
        clearUnsaved();
        onSaved(result.value);
        break;
      case "changed":
        setSeen(result.now);
        setNotSaved({ kind: "changed" });
        break;
      case "gone":
        setNotSaved({ kind: "refused", reason: goneText(result.id, "content") });
        break;
      case "refused":
        setNotSaved(result);
        break;
    }
  });
  return { text, setText, notSaved, save: () => submit(payloadOf(text, seen)) };
}
