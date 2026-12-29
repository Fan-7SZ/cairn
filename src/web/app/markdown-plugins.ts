import type { ExtraProps } from "react-markdown";
import { splitLinks } from "#core/domain/links.ts";

// 排版 md 时改内容的几步

type Element = NonNullable<ExtraProps["node"]>;
type MdNode = {
  type: string;
  value?: string;
  url?: string;
  children?: MdNode[];
  position?: Element["position"];
};
type Root = { children: (Element | Element["children"][number] | { type: "doctype" })[] };

const BR = /<br\s*\/?>/i;

/** 把单独成段的一段 HTML 换成照原文写的一段字, 换行都留着 */
function htmlParagraph(html: string): MdNode {
  const lines = html.split(/<br\s*\/?>\n?|\n/i);
  const children = lines.flatMap((value) => [{ type: "break" }, { type: "text", value }]);
  return { type: "paragraph", children: children.slice(1) };
}

/** 换掉一个节点: 成段的 HTML 换成一段字, 句子里的 <br> 换成换行 */
function replaceHtml(node: MdNode, inline: boolean): MdNode {
  const { type, value = "", children } = node;
  if (type === "html" && !inline) return htmlParagraph(value);
  if (type === "html" && BR.test(value)) return { type: "break" };
  if (children) {
    const block = ["root", "blockquote", "listItem", "footnoteDefinition"].includes(type);
    node.children = children.map((child) => replaceHtml(child, !block));
  }
  return node;
}

/** 让 <br> 当换行, 其他 HTML 标签照原文显示 */
export function remarkBreakTags() {
  return (tree: MdNode) => void replaceHtml(tree, false);
}

/** 判断是不是直接写在句子里的网址, 不是 [字](网址)、<网址> */
function isBareUrl({ type, url, children, position }: MdNode): boolean {
  const { start, end } = position ?? {};
  const length = (end?.offset ?? 0) - (start?.offset ?? 0);
  return type === "link" && children?.[0]?.value === url && length === url?.length;
}

/** 把网址后面紧跟着的中文标点和字分出来 */
function splitBareUrls(node: MdNode): MdNode[] {
  if (isBareUrl(node)) {
    return splitLinks(node.url ?? "").map((part) => {
      if (part.kind !== "url") {
        return { type: "text", value: part.kind === "text" ? part.text : part.path };
      }
      return { type: "link", url: part.url, children: [{ type: "text", value: part.url }] };
    });
  }
  if (node.children) node.children = node.children.flatMap(splitBareUrls);
  return [node];
}

/** 让句子里的网址到中文标点为止, 要排在 remark-gfm 后面 */
export function remarkBareUrls() {
  return (tree: MdNode) => void splitBareUrls(tree);
}

/** 描述本页目录里的一条 */
export type Heading = { id: string; text: string; level: 2 | 3 };

/** 取出一个节点里的字, 没放进代码的 HTML 标签也算 */
function textOf(node: Root["children"][number]): string {
  if ("children" in node) return node.children.map(textOf).join("");
  return "value" in node ? node.value : "";
}

/** 把二级、三级标题记进 headings, 要排在 rehype-slug 后面 */
export function rehypeCollectHeadings(headings: Heading[]) {
  const collect = ({ children }: Pick<Root, "children">) => {
    for (const node of children) {
      if (node.type !== "element") continue;
      const { tagName, properties } = node;
      if (tagName === "h2" || tagName === "h3") {
        const level = tagName === "h2" ? 2 : 3;
        headings.push({ id: String(properties.id), text: textOf(node), level });
      } else {
        collect(node);
      }
    }
  };
  return collect;
}
