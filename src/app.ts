#!/usr/bin/env node
import { homedir } from "node:os";
import { fail } from "./cli/context.ts";
import { buildProgram } from "./cli/program.ts";

// 解析并执行命令, 出错交给 fail 打印并退出; 建命令树时读输出语言出的错同样交给 fail
// 不用顶层 await: 提问等不到回答时 promise 不落地, 顶层 await 会让进程以退出码 13 退出
try {
  buildProgram(homedir()).parseAsync().catch(fail);
} catch (error) {
  fail(error);
}
