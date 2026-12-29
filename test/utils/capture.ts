import stripAnsi from "strip-ansi";
import { vi } from "vitest";

/**
 * 给会 process.exit 的函数 (fail 之类) 用的两个 spy:
 * exit 换成抛 "exit" 来模拟 "后面不会执行"; console.error 收进返回的数组, 颜色码剥掉
 * 用完在 afterEach 里 vi.restoreAllMocks()
 */
export function spyFail(): string[] {
  const lines: string[] = [];
  vi.spyOn(console, "error").mockImplementation((line: string) => {
    lines.push(stripAnsi(line));
  });
  vi.spyOn(process, "exit").mockImplementation(() => {
    throw new Error("exit");
  });
  return lines;
}
