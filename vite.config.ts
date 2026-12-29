import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defaultClientConditions, defaultServerConditions, defineConfig } from "vite";
import packageJson from "./package.json" with { type: "json" };

// source 是 package.json 的 imports 里自己起的条件名, 带上它 #core/ 读 src/ 的源码, 不带读编译好的 dist/
export default defineConfig(({ command }) => ({
  plugins: [
    tailwindcss(),
    // Storybook 也读这份配置, 它和 React Router 的插件不能一起开
    !process.env.STORYBOOK && reactRouter(),
  ],
  resolve: { conditions: ["source", ...defaultClientConditions] },
  environments: {
    ssr: {
      resolve: {
        conditions: ["source", ...defaultServerConditions],
        // 用户装 cairn 时只有 dependencies, 别的包都打进构建出来的文件
        ...(command === "build" && {
          noExternal: true,
          external: Object.keys(packageJson.dependencies),
        }),
      },
      // 打进来的话找不到迁移 SQL, 译文也不是启动的那一份
      build: { rolldownOptions: { external: [/^#core\//] } },
    },
  },
}));
