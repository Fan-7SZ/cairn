import { useRevalidator } from "react-router";
import { fileName } from "#core/domain/links.ts";
import type { JsonProblem } from "#core/store/json.ts";
import { t } from "#core/utils/i18n.ts";
import { checkConnection } from "../connection.tsx";
import type { PageError } from "../page-error.ts";
import { Button, LinkButton } from "../ui/button.tsx";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
} from "../ui/code-block.tsx";
import { List, ListItem, ListItemContent, ListItemLabel } from "../ui/list.tsx";
import { CenteredPage, PageMessage, PageMessageActions } from "../ui/page.tsx";
import { Body, Code, Title } from "../ui/text.tsx";
import { OpenInEditorButton } from "./open-in-editor-button.tsx";

// 页面读不出来时画什么, 每种原因一个组件

/** 返回错误的标题 */
export function pageErrorTitle(error: PageError): string {
  switch (error.kind) {
    case "invalidFile":
      return t("common.invalidFile", { file: fileName(error.file) });
    case "projectNotFound":
      return t("web.error.projectNotFound");
    case "notFound":
      return t("web.error.notFound", { id: error.id });
    case "pageNotFound":
      return t("web.error.pageNotFound");
    case "unexpected":
      return t("web.error.unexpected");
  }
}

/** 返回错误的原因, 写进一行提示里用 */
export function pageErrorReason(error: PageError): string {
  return error.kind === "unexpected" ? error.message : pageErrorTitle(error);
}

/** 画错误的标题, 出了错的写 destructive, 只是没找到的不写 */
function ErrorTitle({ tone, children }: { tone?: "destructive"; children: string }) {
  return (
    <>
      <title>{children}</title>
      <Title as="h1" size="small" tone={tone}>
        {children}
      </Title>
    </>
  );
}

function ReloadButton() {
  const { revalidate } = useRevalidator();
  const reload = async () => {
    if (await checkConnection()) await revalidate();
  };
  return (
    <Button variant="outline" onClick={reload}>
      {t("web.error.reload")}
    </Button>
  );
}

/** 画页面不存在, 或者哪个编号不存在 */
function NotFound({ title }: { title: string }) {
  return (
    <CenteredPage>
      <ErrorTitle>{title}</ErrorTitle>
    </CenteredPage>
  );
}

/** 画项目不存在, 知道原来的文件夹时写出来 */
function ProjectNotFound({ title, path }: { title: string; path?: string }) {
  return (
    <CenteredPage>
      <ErrorTitle>{title}</ErrorTitle>
      {path && <Code tone="muted">{path}</Code>}
      <LinkButton variant="outline" to="/">
        {t("web.error.openOtherProject")}
      </LinkButton>
    </CenteredPage>
  );
}

function InvalidFile({
  title,
  file,
  problems,
}: {
  title: string;
  file: string;
  problems: JsonProblem[];
}) {
  return (
    <CenteredPage>
      <PageMessage>
        <ErrorTitle tone="destructive">{title}</ErrorTitle>
        <Code tone="muted">{file}</Code>
        <List>
          {problems.map(({ field, message }) => (
            <ListItem key={`${field} ${message}`}>
              {field && (
                <ListItemLabel>
                  <Code>{field}</Code>
                </ListItemLabel>
              )}
              <ListItemContent>
                <Body as="span" tone="muted">
                  {message}
                </Body>
              </ListItemContent>
            </ListItem>
          ))}
        </List>
        <PageMessageActions>
          <OpenInEditorButton path={file} />
          <ReloadButton />
        </PageMessageActions>
      </PageMessage>
    </CenteredPage>
  );
}

function Unexpected({ title, message }: { title: string; message: string }) {
  return (
    <CenteredPage>
      <PageMessage>
        <ErrorTitle tone="destructive">{title}</ErrorTitle>
        <CodeBlock>
          <CodeBlockActions>
            <CodeBlockCopyButton value={message} />
          </CodeBlockActions>
          <CodeBlockContent wrap>{message}</CodeBlockContent>
        </CodeBlock>
        <PageMessageActions>
          <ReloadButton />
        </PageMessageActions>
      </PageMessage>
    </CenteredPage>
  );
}

/** 按原因画错误页 */
export function ErrorPage({ error }: { error: PageError }) {
  const title = pageErrorTitle(error);
  switch (error.kind) {
    case "notFound":
    case "pageNotFound":
      return <NotFound title={title} />;
    case "projectNotFound":
      return <ProjectNotFound title={title} path={error.path} />;
    case "invalidFile":
      return <InvalidFile title={title} file={error.file} problems={error.problems} />;
    case "unexpected":
      return <Unexpected title={title} message={error.message} />;
  }
}
