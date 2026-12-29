import { Fragment } from "react";
import { type LoaderFunctionArgs, useLoaderData } from "react-router";
import {
  checkOwnerName,
  checkRecordAccess,
  readCheckRecord,
} from "#core/services/check-records.ts";
import { checkOwner, checkRef, loadToCheck } from "../check.server.ts";
import { CheckRecordAside } from "../components/check-record-aside.tsx";
import { CheckRecordHeader, checkRecordName } from "../components/check-record-header.tsx";
import { Markdown } from "../components/markdown.tsx";
import { useOwnerUrl } from "../edit.ts";
import { loadTree, withProject } from "../load.server.ts";
import { Page, PageArticle, PageText } from "../ui/page.tsx";

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const owner = checkOwner(args.params);
    const { kind, id } = owner;
    const name = checkOwnerName(project, kind, id);
    const { text, last, ...record } = readCheckRecord(project, kind, id, checkRef(args));
    return {
      owner,
      name,
      record,
      text,
      editable: last && checkRecordAccess(project, kind, id).can === "all",
      ...loadToCheck(project, owner, text),
      tree: loadTree(project, args.params),
    };
  });
}

export default function CheckPage() {
  const { owner, name, record, text, editable, toCheck, files } = useLoaderData<typeof loader>();
  const url = useOwnerUrl(owner);
  return (
    // 换一轮时全部重来
    <Fragment key={record.path}>
      <title>{`${name} ${checkRecordName(record)}`}</title>
      <Page>
        <PageArticle>
          <CheckRecordHeader owner={{ url, name }} record={record} editable={editable} />
          <PageText wide>
            <Markdown text={text} path={record.path} owner={url} files={files} />
          </PageText>
        </PageArticle>
      </Page>
      <CheckRecordAside kind={owner.kind} owner={url} files={files} toCheck={toCheck} />
    </Fragment>
  );
}
