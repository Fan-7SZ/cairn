import { defaultServerConditions } from "vite";
import { defineConfig } from "vitest/config";

// source 让 #core/ 读 src/ 的源码, 见 vite.config.ts
const conditions = ["source", ...defaultServerConditions];

// 伪终端测试和要读标准输入的测试每跑一次 cairn 都起一个 node 进程, 机器负载高时一条测试会超过默认 5 秒
// 测试一律按英文跑, 见 test/setup.ts
export default defineConfig({
  resolve: { conditions },
  ssr: { resolve: { conditions } },
  test: {
    // 不限定的话, .cairn/ 里的测试副本和仓库里的 worktree 也会一起跑
    include: ["test/**/*.test.ts"],
    testTimeout: 30_000,
    setupFiles: ["test/setup.ts"],
  },
});
