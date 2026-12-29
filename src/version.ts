import { readFileSync } from "node:fs";

/** cairn 的版本号, 只写在 package.json 里 */
export const VERSION: string = JSON.parse(
  // src/ 和 dist/ 的上一层都是 package.json 所在的目录
  readFileSync(new URL("../package.json", import.meta.url), "utf8"),
).version;
