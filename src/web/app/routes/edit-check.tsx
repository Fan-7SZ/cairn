import { Fragment } from "react";
import { type ActionFunctionArgs, type LoaderFunctionArgs, useLoaderData } from "react-router";
import { checkOwnerName, readCheckRecord } from "#core/services/check-records.ts";
import { t } from "#core/utils/i18n.ts";
import { checkOwner, checkRef, editCheck, loadToCheck } from "../check.server.ts";
import { keepWritten } from "../check.ts";
import type { EditCheckRequest } from "../check-request.ts";
import { CheckRecordAside } from "../components/check-record-aside.tsx";
import { SavedCheckRecord } from "../components/saved-check-record.tsx";
import { useOwnerUrl } from "../edit.ts";
import { loadTree, withProject } from "../load.server.ts";

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const owner = checkOwner(args.params);
    const { kind, id } = owner;
    const { text, last, ...record } = readCheckRecord(project, kind, id, checkRef(args));
    return {
      owner,
      name: checkOwnerName(project, kind, id),
      record,
      text,
      ...loadToCheck(project, owner),
      tree: loadTree(project, args.params),
    };
  });
}

/** 改写这一轮 */
export function action(args: ActionFunctionArgs) {
  return withProject(args, async (project) => {
    const request: EditCheckRequest = await args.request.json();
    return editCheck(project, checkOwner(args.params), checkRef(args), request);
  });
}

export const shouldRevalidate = keepWritten;

export default function EditCheckPage() {
  const { owner, name, record, text, toCheck, files } = useLoaderData<typeof loader>();
  const url = useOwnerUrl(owner);
  return (
    // 换一轮时全部重来, 写的不带过去
    <Fragment key={record.path}>
      <title>{`${name} ${t("web.page.editCheck")}`}</title>
      <SavedCheckRecord owner={{ url, name }} record={record} file={text} />
      <CheckRecordAside kind={owner.kind} owner={url} files={files} newTab toCheck={toCheck} />
    </Fragment>
  );
}
