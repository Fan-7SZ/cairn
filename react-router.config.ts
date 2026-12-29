import type { Config } from "@react-router/dev/config";

// 构建时会清空 buildDirectory, 不能和 tsc 的输出放同一个文件夹
export default {
  appDirectory: "src/web/app",
  buildDirectory: "dist/web/build",
} satisfies Config;
