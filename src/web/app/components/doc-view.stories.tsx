import type { Meta, StoryObj } from "@storybook/react-vite";
import { fileName } from "#core/domain/links.ts";
import { docUrl } from "../files.ts";
import { PageFrame } from "../ui/page.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { DocView, type DocViewProps } from "./doc-view.tsx";

export default {
  title: "页面/读文档",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

const OWNER = { url: "/abcdef01/cards/C118", name: "C118" };

// 写到的路径里只有这一份真有
const FILES = ["/Users/me/code/shop/docs/spec.md"];

/** 摆一份打开的文档, path 是它的绝对路径 */
function docStory(name: string, path: string, doc: DocViewProps["doc"], more = {}): StoryObj {
  return {
    name,
    render: () => (
      <StoryRouter path={docUrl(OWNER.url, path)}>
        <PageFrame>
          <DocView
            owner={OWNER}
            path={path}
            name={fileName(path)}
            doc={doc}
            files={FILES}
            {...more}
          />
        </PageFrame>
      </StoryRouter>
    ),
  };
}

const PICTURE = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="120"><rect width="320" height="120" fill="gray"/></svg>',
)}`;

/** 造几段长文字, 让页面要滚动 */
const long = Array.from({ length: 6 }, (_, index) => {
  const text = "目录标出现在这一节，点一条跳到那一节。".repeat(12);
  return `## 第 ${index + 1} 节\n\n${text}\n\n### 第 ${index + 1} 节的第一小节\n\n${text}`;
}).join("\n\n");

const EVERYTHING = `# 设计系统补齐语义组件

正文是一段一段的，**加粗的字**、*斜体*、~~删掉的字~~，和行内代码 \`cairn card show C118 --json\`。

**1. 先留底。**动手前看一遍**“加粗”**的字，**（一）**说明也一样；\`**代码。**里\` 和 2 ** 3 ** 4 照原样。

## 列表

- 圆点列表
- 第二条
  - 下一层
  - 下一层
    - 再下一层

3. 从 3 开始的编号
4. 一条里有两段

   第二段

- [x] 做完的
- [ ] 没做完的<br>换行后的字

## 表格

| 命令 | 做什么 | 数量 |
| --- | --- | ---: |
| \`cairn box ls\` | 列出收件箱里的卡片，**没过目的**在前面 | 12 |
| \`cairn pool ls\` | 列出待办池里的卡片<br>已结束的不列 | 3 |

| 一 | 二 | 三 | 四 | 五 | 六 | 七 | 八 | 九 | 十 | 十一 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 列很多 | 横着滚 | 横着滚 | 横着滚 | 横着滚 | 横着滚 | 横着滚 | 横着滚 | 横着滚 | 横着滚 | 横着滚 |

## 代码

\`\`\`ts
for (let i = 10; i-- > 0; ) {
  if (a -< b) console.log("这一行很长，放不下的时候在框里横着滚，不折到下一行，也不把整页撑宽，一直往右边写");
}
\`\`\`

> 引用的一段话
>
> 第二段

---

## 链接

- [网址](https://example.com/)
- [这一页的一节](#代码)
- [另一份文档](../产品/spec.md)
- [另一份文档的一节](spec.md#安装)
- 整段是路径的代码：\`/Users/me/code/shop/docs/spec.md\`
- 没有这份文件的：\`/posts/1\`
- 混在命令里的：\`cat /tmp/a.txt\`

## HTML 标签

第一行<br>第二行，升到 <version> 以后。

<script>alert(1)</script>

### 图片

![一张图](${PICTURE})

#### 四级标题

脚注[^1]。

[^1]: 脚注的内容。

${long}
`;

export const Markdown = docStory(
  "md",
  "/Users/me/code/shop/docs/讨论.md",
  { kind: "markdown", text: EVERYTHING },
  { description: "技术讨论的三轮，拆 Task 的依据" },
);

export const NoOutline = docStory("md，没有二级、三级标题", "/docs/说明.md", {
  kind: "markdown",
  text: "# 说明\n\n只有一段话。",
});

export const BrokenImage = docStory("md，图片显示不了，写原文", "/docs/讨论.md", {
  kind: "markdown",
  text: "不存在的图片：\n\n![登录页](../图/没有这张.png)\n\n一句话里的 ![小图](小图.tiff) 也一样。",
});

export const Text = docStory("其他文字", "/docs/compare.sh", {
  kind: "text",
  text: `#!/bin/sh\nset -e\n\nfor file in "$@"; do\n\tdiff -- "$file" "$file.old"\ndone\n\n# ${"很长的一行，横着滚，".repeat(16)}\n`,
});

export const Unknown = docStory("未知格式", "/docs/原型.zip", { kind: "unknown" });

export const Missing = docStory(
  "文件不存在",
  "/Users/me/Desktop/code/js/shop/.cairn/cards/C118/组件树.md",
  { kind: "missing" },
);

export const LongName = docStory(
  "名字很长",
  `/docs/${"一份名字特别长的文档，".repeat(8)}.md`,
  { kind: "markdown", text: "字" },
  { description: "描述也很长，".repeat(30) },
);
