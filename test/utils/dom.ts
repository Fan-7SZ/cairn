import { builtinEnvironments } from "vitest/runtime";

// 给要点击网页的测试装上 jsdom, 只管 import 它的那个测试文件; 要写在最前面, React 加载时就看有没有浏览器
// 不用 // @vitest-environment jsdom: 那样模块按浏览器的方式转换, new URL("./migrate/", import.meta.url) 会被改写, 读不到迁移 SQL
// 不拆掉: 每个测试文件在自己的进程里跑, 跑完就没了, 先拆掉的话 React 收尾时会报没有 window

await builtinEnvironments.jsdom.setup(globalThis, {});
