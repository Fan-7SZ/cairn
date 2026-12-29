import { CodeBlockContent, CodeBlockLine } from "./code-block.tsx";
import { useHighlightedCode } from "./use-highlighted-code.ts";

// 再大的话上色、分行会卡住页面
const MAX_LENGTH = 100_000;

/** 画上了色的代码, 放在 CodeBlock 里; 没有语言、不认得的语言和太长的没有颜色, 太长的也没有行号 */
export function HighlightedCode({
  code,
  language = "",
  lineNumbers = false,
}: {
  code: string;
  language?: string | undefined;
  lineNumbers?: boolean;
}) {
  if (code.length > MAX_LENGTH) return <CodeBlockContent>{code}</CodeBlockContent>;
  return <HighlightedLines code={code} language={language} lineNumbers={lineNumbers} />;
}

/** 一行一行画, 颜色加载好以后补上 */
function HighlightedLines({
  code,
  language,
  lineNumbers,
}: {
  code: string;
  language: string;
  lineNumbers: boolean;
}) {
  const lines = useHighlightedCode(code, language);
  return (
    <CodeBlockContent lineNumbers={lineNumbers}>
      {lines.map((line, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: 同样的一行可以出现两次
        <CodeBlockLine key={index}>{line}</CodeBlockLine>
      ))}
    </CodeBlockContent>
  );
}
