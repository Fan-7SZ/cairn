import { FileTextIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Callout } from "../ui/callout.tsx";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "../ui/code-block.tsx";
import { Conversation } from "../ui/conversation.tsx";
import {
  GuideBlock,
  GuideDiagramBlock,
  GuideImage,
  GuideSubheading,
  GuideTableBlock,
  type ThemedImage,
} from "../ui/guide.tsx";
import { HighlightedCode } from "../ui/highlighted-code.tsx";
import {
  MarkdownCode,
  MarkdownLink,
  MarkdownTable,
  MarkdownTableCell,
  MarkdownTableHead,
  MarkdownTableRow,
} from "../ui/markdown.tsx";
import { Body } from "../ui/text.tsx";

// 写使用文档的正文用的各种块

/** 画一段 */
export function Text({ children }: { children: ReactNode }) {
  return <Body size="large">{children}</Body>;
}

/** 画加粗的词 */
export function Strong({ children }: { children: ReactNode }) {
  return (
    <Body as="strong" size="large" strong>
      {children}
    </Body>
  );
}

/** 画一节里的小标题, 用来分开几张表 */
export function Subheading({ children }: { children: string }) {
  return <GuideSubheading>{children}</GuideSubheading>;
}

/** 画句子里的命令、文件名 */
export function InlineCode({ children }: { children: string }) {
  return <MarkdownCode size="large">{children}</MarkdownCode>;
}

/** 画表格、对话里的命令、文件名 */
export function CellCode({ children }: { children: string }) {
  return <MarkdownCode size="medium">{children}</MarkdownCode>;
}

/** 画去别的网站的链接, 另开标签页 */
export function SiteLink({ href, children }: { href: string; children: string }) {
  return (
    <MarkdownLink to={href} target="_blank" rel="noreferrer">
      <Body as="span" size="large" strong>
        {children}
      </Body>
    </MarkdownLink>
  );
}

/** 画提示卡片 */
export function Tip({ title, children }: { title: string; children: ReactNode }) {
  return (
    <GuideBlock>
      <Callout title={title}>{children}</Callout>
    </GuideBlock>
  );
}

/** 画和 agent 的一段对话, 里面放 ConversationTurn */
export function Dialogue({ children }: { children: ReactNode }) {
  return (
    <GuideBlock>
      <Conversation>{children}</Conversation>
    </GuideBlock>
  );
}

/** 画一份 md 文件的内容, 上面写文件名 */
export function FileContent({ name, children }: { name: string; children: string }) {
  return (
    <GuideBlock>
      <CodeBlock>
        <CodeBlockHeader>
          <CodeBlockTitle>
            <FileTextIcon />
            {name}
          </CodeBlockTitle>
          <CodeBlockActions>
            <CodeBlockCopyButton value={children} />
          </CodeBlockActions>
        </CodeBlockHeader>
        <HighlightedCode code={children} language="markdown" />
      </CodeBlock>
    </GuideBlock>
  );
}

/** 画界面截图, 边框和圆角在图片里 */
export function Screenshot({ image, alt }: { image: ThemedImage; alt: string }) {
  return (
    <GuideBlock>
      <GuideImage image={image} alt={alt} />
    </GuideBlock>
  );
}

/** 画示意图 */
export function Diagram({ image, alt }: { image: ThemedImage; alt: string }) {
  return (
    <GuideDiagramBlock>
      <GuideImage image={image} alt={alt} />
    </GuideDiagramBlock>
  );
}

/** 画表格, columns 是各列的名字, 里面放 GuideRow; 几张表的列要对齐时给 widths, 不给就跟着内容 */
export function GuideTable({
  columns,
  widths,
  children,
}: {
  columns: string[];
  widths?: (number | undefined)[];
  children: ReactNode;
}) {
  return (
    <GuideTableBlock>
      <MarkdownTable>
        <thead>
          <MarkdownTableRow>
            {columns.map((name, index) => (
              <MarkdownTableHead key={name} width={widths?.[index]}>
                {name}
              </MarkdownTableHead>
            ))}
          </MarkdownTableRow>
        </thead>
        <tbody>{children}</tbody>
      </MarkdownTable>
    </GuideTableBlock>
  );
}

/** 画表格的一行, 里面放 GuideCell */
export function GuideRow({ children }: { children: ReactNode }) {
  return <MarkdownTableRow>{children}</MarkdownTableRow>;
}

/** 画表格的一格 */
export function GuideCell({ children }: { children: ReactNode }) {
  return <MarkdownTableCell>{children}</MarkdownTableCell>;
}
