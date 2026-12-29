// 网址和绝对路径: 怎么认, 显示什么

/** 判断是不是网址 */
export function isUrl(source: string): boolean {
  return /^https?:\/\//i.test(source) && URL.canParse(source);
}

/** 取出网址的域名, 不带 www. */
export function urlHost(url: string): string {
  return new URL(url).hostname.replace(/^www\./, "");
}

/** 取出路径最后一段的名字 */
export function fileName(path: string): string {
  return path.replace(/[\\/]+$/, "").replace(/^.*[\\/]/s, "");
}

/** 把路径缩成最后两段, 前面写省略号 */
export function shortPath(path: string): string {
  const parts = path.replace(/[\\/]+$/, "").split(/[\\/]/);
  return `…/${parts.slice(-2).join("/")}`;
}

/** 描述一句话里的一段: 普通文字、网址、绝对路径 */
export type TextPart =
  | { kind: "text"; text: string }
  | { kind: "url"; url: string }
  | { kind: "path"; path: string };

// 网址和路径遇到空白、引号、尖括号和这些全角标点就结束
const END = String.raw`\s"'\`<>“”‘’「」『』【】《》，。；：！？`;
// 网址里没有这几个全角标点, 文件名里会有
const URL_PATTERN = `https?://[^（）、…${END}]+`;
// 至少两段, 免得把 /help 这样的命令认成路径; 前面紧挨着别的字时是「读/写」这样的写法, 不是路径
const PATH_PATTERN = String.raw`(?<![^\s"'\`(（“‘「『【《，。；：、,;:=])(?:/[^/:${END}]+){2,}/?`;
const LINK = new RegExp(
  `(?<quoted>\`[^\`]*\`)|(?<url>${URL_PATTERN})|(?<path>${PATH_PATTERN})`,
  "gi",
);

/** 把一句话里的网址和绝对路径分出来 */
export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let from = 0;
  let closing = -1;
  const push = (start: number, part: TextPart, length: number) => {
    if (start > from) parts.push({ kind: "text", text: text.slice(from, start) });
    parts.push(part);
    from = start + length;
    LINK.lastIndex = from;
  };
  LINK.lastIndex = 0;
  for (let match = LINK.exec(text); match; match = LINK.exec(text)) {
    const { quoted, url, path } = match.groups ?? {};
    if (quoted !== undefined) {
      if (match.index === closing) {
        // 这是上一对的右反引号, 不和后面的配成一对
        LINK.lastIndex = match.index + 1;
      } else if (!/\s/.test(quoted)) {
        // 反引号里有空格的是一条命令, 整条跳过; 没有空格的接着往里认
        closing = match.index + quoted.length - 1;
        LINK.lastIndex = match.index + 1;
      }
    } else if (url !== undefined) {
      const link = trimEnd(url);
      if (isUrl(link)) push(match.index, { kind: "url", url: link }, link.length);
    } else if (path !== undefined) {
      const link = trimEnd(cutPath(path));
      if (/^(?:\/[^/]+){2}/.test(link)) {
        push(match.index, { kind: "path", path: link }, link.length);
      } else {
        LINK.lastIndex = match.index + 1;
      }
    }
  }
  if (from < text.length) parts.push({ kind: "text", text: text.slice(from) });
  return parts;
}

/** 截掉路径后面接着写的话: 扩展名后面的字, 和用顿号接着的下一个路径 */
function cutPath(path: string): string {
  const end = /(?<=\.[a-z0-9]+)(?![\w./~%+@=&#-])|、(?=\/)/i.exec(path)?.index;
  return path.slice(0, end);
}

/** 去掉末尾的标点和多出来的右括号 */
function trimEnd(link: string): string {
  let depth = 0;
  for (const [index, char] of [...link].entries()) {
    if ("(（".includes(char)) depth += 1;
    if (")）".includes(char)) depth -= 1;
    if (depth < 0) return trimEnd([...link].slice(0, index).join(""));
  }
  return link.replace(/[.,;!?、…]+$/, "");
}
