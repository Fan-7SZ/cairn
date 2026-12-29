import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// 跑全部测试之前构建一份 cairn, 跑完删掉

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const SOURCES = [
  "src",
  "package.json",
  "tsconfig.json",
  "vite.config.ts",
  "react-router.config.ts",
];

/** 记构建目录的环境变量, 跑测试的进程继承它 */
const BUILD_DIR = "CAIRN_E2E_BUILD";

/** 返回构建出来的 app.js 的路径 */
export function builtApp(): string {
  const dir = process.env[BUILD_DIR];
  if (dir === undefined) throw new Error(`${BUILD_DIR} is not set: run npm run test:e2e`);
  return join(dir, "dist", "app.js");
}

/** 在临时目录里跑 npm run build, 返回清理的函数; 全局的 cairn 指着仓库的 dist/, 不能在仓库里构建 */
export default function buildCairn(): () => void {
  const dir = mkdtempSync(join(tmpdir(), "cairn-e2e-build-"));
  const cleanup = () => rmSync(dir, { recursive: true, force: true });
  try {
    for (const name of SOURCES) cpSync(join(ROOT, name), join(dir, name), { recursive: true });
    symlinkSync(join(ROOT, "node_modules"), join(dir, "node_modules"));
    execFileSync("npm", ["run", "build"], { cwd: dir, encoding: "utf8", stdio: "pipe" });
  } catch (error) {
    cleanup();
    const { stdout = "", stderr = "" } = error as { stdout?: string; stderr?: string };
    throw new Error(`npm run build failed:\n${stdout}${stderr}`, { cause: error });
  }
  process.env[BUILD_DIR] = dir;
  return cleanup;
}
