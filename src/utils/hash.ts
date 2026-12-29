import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

/** 计算文件内容的 sha256 */
export function fileHash(path: string): string {
  return createHash("sha256").update(readFileSync(path)).digest("hex");
}
