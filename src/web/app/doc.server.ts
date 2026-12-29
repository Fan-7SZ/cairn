import { isUtf8 } from "node:buffer";
import { closeSync, openSync, readFileSync, readSync, statSync } from "node:fs";
import { extension, imageType } from "./files.ts";

// 读一份本地文件, 认出它是哪一种

const HEAD_SIZE = 8192;

/** 描述读出来的文件: 不存在、图片、md、其他文字、显示不了的 */
export type DocContent =
  | { kind: "missing" }
  | { kind: "image" }
  | { kind: "markdown"; text: string }
  | { kind: "text"; text: string }
  | { kind: "unknown" };

/** 读出文件的开头 */
function readHead(path: string): Buffer {
  const head = Buffer.alloc(HEAD_SIZE);
  const file = openSync(path, "r");
  try {
    return head.subarray(0, readSync(file, head));
  } finally {
    closeSync(file);
  }
}

/** 读出文字, 不是文字时返回 undefined */
function readText(path: string): string | undefined {
  // 先只读开头: 页面隔一会儿就重读一次, 很大的 zip 不能每次都整份读
  if (readHead(path).includes(0)) return undefined;
  const content = readFileSync(path);
  // 开头的 BOM 不是内容
  return isUtf8(content) ? content.toString("utf8").replace(/^\uFEFF/, "") : undefined;
}

/** 读出一份文件, path 是绝对路径 */
export function readDoc(path: string): DocContent {
  const stat = statSync(path, { throwIfNoEntry: false });
  if (!stat) return { kind: "missing" };
  if (!stat.isFile()) return { kind: "unknown" };
  if (imageType(path)) return { kind: "image" };
  const text = readText(path);
  if (text === undefined) return { kind: "unknown" };
  return { kind: extension(path) === "md" ? "markdown" : "text", text };
}
