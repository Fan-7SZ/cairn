import { type ComponentProps, createContext, type ReactNode, use, useMemo, useState } from "react";
import renderMarkdown, {
  type Components,
  defaultUrlTransform,
  type ExtraProps,
} from "react-markdown";
import { useLocation } from "react-router";
import rehypeSlug from "rehype-slug";
import remarkCjkFriendly from "remark-cjk-friendly";
import remarkGfm from "remark-gfm";
import { t } from "#core/utils/i18n.ts";
import { codePath, docTarget, hasDrive } from "../doc-links.ts";
import { docUrl, imageUrl } from "../files.ts";
import {
  type Heading,
  rehypeCollectHeadings,
  remarkBareUrls,
  remarkBreakTags,
} from "../markdown-plugins.ts";
import { CodeBlock, CodeBlockActions, CodeBlockCopyButton } from "../ui/code-block.tsx";
import { HighlightedCode } from "../ui/highlighted-code.tsx";
import {
  MarkdownCheck,
  MarkdownCode,
  MarkdownFrame,
  MarkdownHeading,
  MarkdownImage,
  MarkdownLink,
  MarkdownList,
  MarkdownListItem,
  MarkdownQuote,
  MarkdownRule,
  MarkdownTable,
  MarkdownTableCell,
  MarkdownTableHead,
  MarkdownTableRow,
} from "../ui/markdown.tsx";
import { Body } from "../ui/text.tsx";

// 把 md 排好版显示

/** 描述一份 md: 正文, 自己的绝对路径, 所属页面的地址, 正文里写到的真有的文件 */
export type MarkdownSource = { text: string; path: string; owner: string; files: string[] };

const Source = createContext<Omit<MarkdownSource, "files">>({ text: "", path: "", owner: "" });

// 单独放: 每次重取都是新的数组, 放进 Source 就要整份重排
const Files = createContext<string[]>([]);

// 句子里的字多大: 平时大一档, 表格里小一档, 标题、角标里跟着外层
const Size = createContext<"large" | "medium" | "inherit">("large");

// 是不是已经在链接里, 链接里不能再套链接
const InLink = createContext(false);

type Tag<Name extends "a" | "code" | "img" | "pre"> = ComponentProps<Name> & ExtraProps;

/** 画加粗的字; 标题里本来就是粗的, 不再加 */
function Strong({ children }: { children?: ReactNode }) {
  const size = use(Size);
  if (size === "inherit") return children;
  return (
    <Body as="strong" size={size} strong>
      {children}
    </Body>
  );
}

/** 画链接里的字 */
function LinkText({ children }: { children?: ReactNode }) {
  const size = use(Size);
  const text =
    size === "inherit" ? (
      children
    ) : (
      <Body as="span" size={size} strong>
        {children}
      </Body>
    );
  return <InLink value>{text}</InLink>;
}

/** 画链接: 网址开新标签页, 标题在这一页跳, 本地文件在读文档打开; 地址是空的只画字 */
function MdLink({ id, href, children }: Tag<"a">) {
  const { path, owner } = use(Source);
  const { search } = useLocation();
  if (!href) return children;
  const target = docTarget(href, path);
  const text = <LinkText>{children}</LinkText>;
  switch (target.kind) {
    case "url":
      return (
        <MarkdownLink to={target.url} target="_blank" rel="noreferrer">
          {text}
        </MarkdownLink>
      );
    case "heading":
      return (
        <MarkdownLink id={id} to={{ search, hash: target.hash }}>
          {text}
        </MarkdownLink>
      );
    case "file":
      return <MarkdownLink to={docUrl(owner, target.path) + target.hash}>{text}</MarkdownLink>;
  }
}

/** 画一张图片, 取不到时换成 fallback */
function ImageOr({ src, alt, fallback }: { src: string; alt: string; fallback: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) return fallback;
  return (
    <MarkdownImage
      ref={(image) => {
        // 页面接上脚本之前就失败的, 不会再触发 onError
        if (image?.complete && image.naturalWidth === 0) setFailed(true);
      }}
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
    />
  );
}

/** 画插入的图片, 显示不了时写 md 里的原文 */
function MdImage({ src = "", alt = "", node }: Tag<"img">) {
  const { text, path } = use(Source);
  const target = docTarget(String(src), path);
  const url = target.kind === "file" ? imageUrl(target.path) : String(src);
  const { start, end } = node?.position ?? {};
  return (
    <ImageOr key={url} src={url} alt={alt} fallback={text.slice(start?.offset, end?.offset)} />
  );
}

/** 画句子里的代码, 整段是一个真有的文件的绝对路径时能点 */
function InlineCode({ children }: Tag<"code">) {
  const { owner } = use(Source);
  const files = use(Files);
  const size = use(Size);
  const inLink = use(InLink);
  const text = String(children);
  const code = <MarkdownCode size={size === "medium" ? "medium" : "large"}>{text}</MarkdownCode>;
  const path = codePath(text);
  if (inLink || path === undefined || !files.includes(path)) return code;
  return <MarkdownLink to={docUrl(owner, path)}>{code}</MarkdownLink>;
}

/** 画代码块, 复制时不要最后一个换行 */
function Pre({ node }: Tag<"pre">) {
  const code = node?.children[0];
  if (code?.type !== "element") return null;
  const [line] = code.children;
  const text = line?.type === "text" ? line.value : "";
  // 写了语言的只有一个类名: language-ts
  const language = /^language-(.+)$/.exec(String(code.properties.className))?.[1];
  return (
    <CodeBlock>
      <CodeBlockActions>
        <CodeBlockCopyButton value={text.replace(/\n$/, "")} />
      </CodeBlockActions>
      <HighlightedCode code={text} language={language} />
    </CodeBlock>
  );
}

/** 生成某一级标题的组件 */
function headingOf(level: 1 | 2 | 3 | 4 | 5 | 6) {
  return function MdHeading({ id, children }: { id?: string; children?: ReactNode }) {
    return (
      <Size value="inherit">
        <MarkdownHeading level={level} id={id}>
          {children}
        </MarkdownHeading>
      </Size>
    );
  };
}

/** 取出表格一格的对齐方式 */
function alignOf({ style }: Pick<ComponentProps<"td">, "style">) {
  return style?.textAlign as "left" | "center" | "right" | undefined;
}

const components: Components = {
  h1: headingOf(1),
  h2: headingOf(2),
  h3: headingOf(3),
  h4: headingOf(4),
  h5: headingOf(5),
  h6: headingOf(6),
  p: ({ children }) => <Body size="large">{children}</Body>,
  strong: Strong,
  a: MdLink,
  img: MdImage,
  code: InlineCode,
  pre: Pre,
  ul: ({ children }) => <MarkdownList>{children}</MarkdownList>,
  ol: ({ start = 1, children }) => <MarkdownList start={start}>{children}</MarkdownList>,
  li: ({ id, children }) => <MarkdownListItem id={id}>{children}</MarkdownListItem>,
  input: ({ checked }) => (
    <MarkdownCheck
      checked={checked}
      aria-label={checked ? t("web.doc.checked") : t("web.doc.unchecked")}
    />
  ),
  blockquote: ({ children }) => <MarkdownQuote>{children}</MarkdownQuote>,
  hr: MarkdownRule,
  sup: ({ children }) => (
    <Size value="inherit">
      <sup>{children}</sup>
    </Size>
  ),
  // 最后的一节脚注
  section: ({ children }) => <MarkdownFrame>{children}</MarkdownFrame>,
  table: ({ children }) => (
    <Size value="medium">
      <MarkdownTable>{children}</MarkdownTable>
    </Size>
  ),
  tr: ({ children }) => <MarkdownTableRow>{children}</MarkdownTableRow>,
  th: ({ children, ...props }) => (
    <MarkdownTableHead align={alignOf(props)}>{children}</MarkdownTableHead>
  ),
  td: ({ children, ...props }) => (
    <MarkdownTableCell align={alignOf(props)}>{children}</MarkdownTableCell>
  ),
};

/** 排好一份 md, 带上里面的二级、三级标题; 内容没变时不重排 */
export function useMarkdown({ text, path, owner, files }: MarkdownSource) {
  const { headings, content } = useMemo(() => {
    const headings: Heading[] = [];
    // 当函数调, 标题才能和内容一起拿到
    const content = renderMarkdown({
      children: text,
      components,
      remarkPlugins: [remarkGfm, remarkCjkFriendly, remarkBareUrls, remarkBreakTags],
      rehypePlugins: [rehypeSlug, [rehypeCollectHeadings, headings]],
      remarkRehypeOptions: { footnoteLabel: t("web.doc.footnotes") },
      // 图片的地址不会被当成脚本执行, 盘符不是协议, 都照原样
      urlTransform: (url, key) => (key === "src" || hasDrive(url) ? url : defaultUrlTransform(url)),
    });
    return {
      headings,
      content: (
        <Source value={{ text, path, owner }}>
          <MarkdownFrame>{content}</MarkdownFrame>
        </Source>
      ),
    };
  }, [text, path, owner]);
  return { headings, content: <Files value={files}>{content}</Files> };
}

/** 画一份排好版的 md */
export function Markdown(source: MarkdownSource) {
  return useMarkdown(source).content;
}
