import { defineConfig } from "@playwright/test";

// 对着构建出来的 cairn web 开浏览器跑

export default defineConfig({
  testDir: "e2e",
  // 每次都先在临时目录里构建, 不碰仓库的 dist/
  globalSetup: "./e2e/utils/build.ts",
  outputDir: "test-results",
  fullyParallel: true,
  workers: 3,
  // 不重试: 有时过有时不过的要查清原因
  retries: 0,
  // 一条测试走完整个流程, 中间要起几十次命令行
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    // 用本机的 Chrome, 不下载浏览器
    channel: "chrome",
    locale: "en-US",
    viewport: { width: 1280, height: 900 },
    trace: "retain-on-failure",
  },
  projects: [
    { name: "main", testIgnore: "offline.spec.ts" },
    // 停掉以后要在同一个端口重开, 别的测试同时在起网页时端口会被占走, 所以最后单独跑
    { name: "offline", testMatch: "offline.spec.ts", dependencies: ["main"] },
  ],
});
