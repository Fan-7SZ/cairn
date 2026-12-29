import { splitLinks } from "#core/domain/links.ts";

// md 里写的地址指向哪里

/** 描述一个地址: 网址, 这一份里的标题, 本地文件; hash 带着 # */
export type DocTarget =
  | { kind: "url"; url: string }
  | { kind: "heading"; hash: string }
  | { kind: "file"; path: string; hash: string };

/** 认出 Windows 上带盘符的绝对路径 */
export function hasDrive(path: string): boolean {
  return /^[a-z]:[\\/]/i.test(path);
}

/** 把编码过的路径换回真的, 有的 % 就是文件名里的, 换不了就用原来的 */
function decodePath(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

/** 把本地文件的路径写成 file: 网址, Windows 的路径也收 */
function fileUrl(path: string): string {
  const encoded = path.split(/[\\/]/).map(encodeURIComponent).join("/");
  return `file:///${encoded.replace(/^\//, "").replace(/^([a-z])%3A/i, "$1:")}`;
}

/** 返回一段行内代码写的绝对路径, 还写了别的时返回 undefined */
export function codePath(code: string): string | undefined {
  const [part, ...rest] = splitLinks(code);
  return part?.kind === "path" && rest.length === 0 ? part.path : undefined;
}

/** 认出 md 里的一个地址, file 是这份 md 的绝对路径, 相对路径从它所在的文件夹算 */
export function docTarget(href: string, file: string): DocTarget {
  if (href.startsWith("#")) return { kind: "heading", hash: href };
  const drive = hasDrive(href);
  if (!drive && /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href)) return { kind: "url", url: href };
  const { pathname, search, hash } = new URL(drive ? `/${href}` : href, fileUrl(file));
  // 文件名里可以有问号
  const path = decodePath(pathname + search).replace(/^\/(?=[a-z]:)/i, "");
  return { kind: "file", path, hash };
}
