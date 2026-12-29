import { Fragment } from "react";
import { type LoaderFunctionArgs, useLoaderData } from "react-router";
import { type DocOwner, docInfo } from "#core/services/docs.ts";
import { t } from "#core/utils/i18n.ts";
import { DocView, docName } from "../components/doc-view.tsx";
import { readDoc } from "../doc.server.ts";
import { useOwnerUrl } from "../edit.ts";
import { linkedFiles, loadTree, withProject } from "../load.server.ts";

/** 按网址里的编号认出文档属于谁 */
function docOwner({ card, task, version }: LoaderFunctionArgs["params"]): DocOwner {
  if (task !== undefined) return { kind: "task", id: task };
  if (card !== undefined) return { kind: "card", id: card };
  if (version !== undefined) return { kind: "version", id: version };
  return { kind: "project" };
}

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const path = new URL(args.request.url).searchParams.get("path") ?? "";
    const owner = docOwner(args.params);
    const info = docInfo(project, owner, path);
    const doc = readDoc(path);
    return {
      path,
      owner,
      info,
      doc,
      files: linkedFiles({ md: doc.kind === "markdown" ? doc.text : undefined }),
      tree: loadTree(project, args.params),
    };
  });
}

export default function DocPage() {
  const { path, owner, info, doc, files } = useLoaderData<typeof loader>();
  const ownerName = info.owner ?? t("web.page.project");
  const name = docName(info.role, path);
  return (
    // 换一份文档时全部重来
    <Fragment key={path}>
      <title>{`${ownerName} ${name}`}</title>
      <DocView
        owner={{ url: useOwnerUrl(owner), name: ownerName }}
        path={path}
        name={name}
        description={info.description}
        doc={doc}
        files={files}
      />
    </Fragment>
  );
}
