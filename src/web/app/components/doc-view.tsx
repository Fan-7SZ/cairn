import type { ReactNode } from "react";
import { fileName } from "#core/domain/links.ts";
import type { DocRole } from "#core/services/docs.ts";
import { t } from "#core/utils/i18n.ts";
import type { DocContent } from "../doc.server.ts";
import { extension, imageUrl } from "../files.ts";
import { CodeBlock, CodeBlockActions, CodeBlockCopyButton } from "../ui/code-block.tsx";
import { HighlightedCode } from "../ui/highlighted-code.tsx";
import { Page, PageImage, PageNotice, PageText } from "../ui/page.tsx";
import {
  PageHeader,
  PageHeaderActions,
  PageHeaderBar,
  PageHeaderFile,
  PageHeaderNote,
  PageHeaderParent,
} from "../ui/page-header.tsx";
import { Body } from "../ui/text.tsx";
import { DocOutline } from "./doc-outline.tsx";
import { type MarkdownSource, useMarkdown } from "./markdown.tsx";
import { OpenInEditorButton, ShowInFolderButton } from "./open-in-editor-button.tsx";

// 读文档页: 页头, 和每种文件的内容

/** 返回一份文档的名字, 没有固定名字的写文件名 */
export function docName(role: DocRole | undefined, path: string): string {
  switch (role) {
    case "handoff":
      return t("web.tree.handoff");
    case "implementation":
      return t("web.tree.implementation");
    case "changelog":
      return t("web.section.changelog");
    case undefined:
      return fileName(path);
  }
}

/** 描述读文档页要画的: 所属页面的地址和名字, 文档的路径、名字、描述、内容, 和内容里写到的真有的文件 */
export type DocViewProps = {
  owner: { url: string; name: string };
  path: string;
  name: string;
  description?: string;
  doc: DocContent;
  files: string[];
};

function DocHeader({ owner, path, name, description, doc }: DocViewProps) {
  return (
    <PageHeader>
      <PageHeaderBar>
        <PageHeaderFile
          parent={<PageHeaderParent to={owner.url}>{owner.name}</PageHeaderParent>}
          path={path}
        >
          {name}
        </PageHeaderFile>
        {"text" in doc && (
          <PageHeaderActions>
            <OpenInEditorButton path={path} />
          </PageHeaderActions>
        )}
      </PageHeaderBar>
      {description && <PageHeaderNote>{description}</PageHeaderNote>}
    </PageHeader>
  );
}

/** 画一份 md, 有二级、三级标题的右边带本页目录 */
function MarkdownDoc({ header, ...source }: MarkdownSource & { header: ReactNode }) {
  const { content, headings } = useMarkdown(source);
  return (
    <>
      <Page>
        {header}
        <PageText>{content}</PageText>
      </Page>
      {headings.length > 0 && <DocOutline headings={headings} />}
    </>
  );
}

/** 画读文档页, 换一份文档时要换 key */
export function DocView(props: DocViewProps) {
  const { owner, path, name, doc, files } = props;
  const header = <DocHeader {...props} />;
  switch (doc.kind) {
    case "markdown":
      return (
        <MarkdownDoc header={header} text={doc.text} path={path} owner={owner.url} files={files} />
      );
    case "text":
      return (
        <Page>
          {header}
          <CodeBlock>
            <CodeBlockActions>
              <CodeBlockCopyButton value={doc.text} />
            </CodeBlockActions>
            <HighlightedCode code={doc.text} language={extension(path)} lineNumbers />
          </CodeBlock>
        </Page>
      );
    case "image":
      return (
        <Page>
          {header}
          <PageImage src={imageUrl(path)} alt={name} />
        </Page>
      );
    case "unknown":
      return (
        <Page>
          {header}
          <PageNotice>
            <Body>{t("web.file.unknownFormat")}</Body>
            <ShowInFolderButton path={path} />
          </PageNotice>
        </Page>
      );
    case "missing":
      return (
        <Page>
          {header}
          <PageNotice>
            <Body>{t("web.tree.fileNotFound")}</Body>
            <Body tone="muted">{path}</Body>
          </PageNotice>
        </Page>
      );
  }
}
