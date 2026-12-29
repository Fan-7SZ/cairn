import type { Meta, StoryObj } from "@storybook/react-vite";
import { CheckIcon, FileTextIcon } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "#core/utils/i18n.ts";
import { IconButton } from "./button.tsx";
import {
  CodeBlock,
  CodeBlockActions,
  CodeBlockContent,
  CodeBlockCopyButton,
  CodeBlockHeader,
  CodeBlockTitle,
} from "./code-block.tsx";
import { HighlightedCode } from "./highlighted-code.tsx";
import { StoryRow } from "./story.tsx";

export default { title: "基础/代码块", excludeStories: ["samples"] } satisfies Meta;

/** 每种语言的一小段, 两种颜色以上 */
export const samples = {
  bash: '#!/usr/bin/env bash\nset -e\n\necho "done"',
  css: ".card {\n  color: #7200c8;\n}",
  diff: "@@ -1 +1 @@\n-const a = 1;\n+const a = 2;",
  html: '<a href="/cards">Cards</a>',
  javascript: 'const text = "done";\nconsole.log(text);',
  json: '{\n  "title": "cairn",\n  "count": 3\n}',
  jsx: 'const view = <Card title="cairn" />;',
  markdown: "# 0.1.0\n\n- C1 Add **dark** mode",
  python: 'def main():\n    return "done"',
  sql: "SELECT id FROM cards WHERE state = 'done';",
  tsx: 'const view: ReactNode = <Card title="cairn" />;',
  typescript: 'const text: string = "done";',
  yaml: "title: cairn\ncount: 3",
  go: 'func main() {\n\tfmt.Println("done")\n}',
  rust: 'fn main() {\n    println!("done");\n}',
  java: 'class Main {\n    String text = "done";\n}',
  kotlin: 'fun main() {\n    println("done")\n}',
  swift: 'let text: String = "done"\nprint(text)',
  c: '#include <stdio.h>\n\nint main(void) { return puts("done"); }',
  csharp: 'class Main {\n    string text = "done";\n}',
  php: '<?php\necho "done";',
  ruby: 'def main\n  puts "done"\nend',
  toml: '[package]\nname = "cairn"',
  powershell: '$text = "done"\nWrite-Host $text',
  docker: 'FROM node:22\nCMD ["node", "app.js"]',
  vue: '<template>\n  <p class="text">{{ text }}</p>\n</template>',
};

const code = `import { readFile } from "node:fs/promises"

const text = await readFile(new URL("./notes.md", import.meta.url), "utf8")`;

const script = `#!/usr/bin/env bash
set -e

npm run build
echo "done"`;

const release = `# 0.1.0

Comfortable reading at night

## Story

- C1 Add dark mode
  - T1 Dark palette and system-driven theme
  - T2 Theme toggle button in the header`;

const error =
  "SqliteError: attempt to write a readonly database, open '/Users/me/notes/.cairn/cairn.db'";

const huge = "const text = await readFile(path);\n".repeat(3000).slice(0, 100_001);

/** 按设计稿里代码块的宽度摆一个, 上面写是哪一种 */
function Sample({ name, children }: { name: string; children: ReactNode }) {
  return (
    <StoryRow name={name}>
      <div className="w-93">{children}</div>
    </StoryRow>
  );
}

/** 画浮在右上角的复制按钮 */
function FloatingCopy({ value }: { value: string }) {
  return (
    <CodeBlockActions>
      <CodeBlockCopyButton value={value} />
    </CodeBlockActions>
  );
}

export const CodeBlocks: StoryObj = {
  name: "CodeBlock",
  render: () => (
    <div className="grid w-fit grid-cols-2 gap-x-4">
      <Sample name="平常">
        <CodeBlock>
          <FloatingCopy value={code} />
          <HighlightedCode code={code} language="ts" />
        </CodeBlock>
      </Sample>
      <Sample name="停上去">
        <CodeBlock className="pseudo-hover">
          <FloatingCopy value={code} />
          <HighlightedCode code={code} language="ts" />
        </CodeBlock>
      </Sample>
      <Sample name="已复制">
        <CodeBlock className="pseudo-hover">
          <CodeBlockActions>
            <IconButton variant="ghost" aria-label={t("web.codeBlock.copied")}>
              <CheckIcon />
            </IconButton>
          </CodeBlockActions>
          <HighlightedCode code={code} language="ts" />
        </CodeBlock>
      </Sample>
      <Sample name="行号">
        <CodeBlock>
          <FloatingCopy value={script} />
          <HighlightedCode code={script} language="sh" lineNumbers />
        </CodeBlock>
      </Sample>
      <Sample name="文件名">
        <CodeBlock>
          <CodeBlockHeader>
            <CodeBlockTitle>
              <FileTextIcon />
              release.md
            </CodeBlockTitle>
            <CodeBlockActions>
              <CodeBlockCopyButton value={release} />
            </CodeBlockActions>
          </CodeBlockHeader>
          <HighlightedCode code={release} language="markdown" />
        </CodeBlock>
      </Sample>
      <Sample name="报错">
        <CodeBlock>
          <FloatingCopy value={error} />
          <CodeBlockContent wrap>{error}</CodeBlockContent>
        </CodeBlock>
      </Sample>
      <Sample name="没有语言">
        <CodeBlock>
          <FloatingCopy value={code} />
          <HighlightedCode code={code} />
        </CodeBlock>
      </Sample>
      <Sample name="超过 100,000 个字符, 要了行号也没有">
        <CodeBlock className="max-h-80">
          <FloatingCopy value={huge} />
          <HighlightedCode code={huge} language="ts" lineNumbers />
        </CodeBlock>
      </Sample>
    </div>
  ),
};

export const Languages: StoryObj = {
  name: "26 种语言",
  render: () => (
    <div className="grid w-fit grid-cols-2 gap-x-4">
      {Object.entries(samples).map(([language, text]) => (
        <Sample key={language} name={language}>
          <CodeBlock>
            <FloatingCopy value={text} />
            <HighlightedCode code={text} language={language} />
          </CodeBlock>
        </Sample>
      ))}
    </div>
  ),
};
