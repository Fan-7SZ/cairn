import { Fragment } from "react";
import { type ActionFunctionArgs, type LoaderFunctionArgs, useLoaderData } from "react-router";
import { checkOwnerName, nextRoundOf } from "#core/services/check-records.ts";
import { t } from "#core/utils/i18n.ts";
import { addCheck, checkOwner, loadToCheck } from "../check.server.ts";
import { keepWritten } from "../check.ts";
import type { AddCheckRequest } from "../check-request.ts";
import { CheckRecordAside } from "../components/check-record-aside.tsx";
import { SavedNewCheckRecord } from "../components/saved-check-record.tsx";
import { useOwnerUrl } from "../edit.ts";
import { loadTree, withProject } from "../load.server.ts";

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const owner = checkOwner(args.params);
    const { kind, id } = owner;
    return {
      owner,
      name: checkOwnerName(project, kind, id),
      next: nextRoundOf(project, kind, id),
      ...loadToCheck(project, owner),
      tree: loadTree(project, args.params),
    };
  });
}

/** 添加一轮 */
export function action(args: ActionFunctionArgs) {
  return withProject(args, async (project) => {
    const request: AddCheckRequest = await args.request.json();
    return addCheck(project, checkOwner(args.params), request);
  });
}

export const shouldRevalidate = keepWritten;

export default function NewCheckPage() {
  const { owner, name, next, toCheck, files } = useLoaderData<typeof loader>();
  const url = useOwnerUrl(owner);
  return (
    // 换一个对象时全部重来, 写的不带过去
    <Fragment key={url}>
      <title>{`${name} ${t("web.page.newCheck")}`}</title>
      <SavedNewCheckRecord owner={{ url, name }} next={next} />
      <CheckRecordAside kind={owner.kind} owner={url} files={files} newTab toCheck={toCheck} />
    </Fragment>
  );
}
