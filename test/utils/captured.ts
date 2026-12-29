/** 跑 fn, 返回它抛的错; 不抛时抛 "expected to throw", 测试照样红 */
export function captured(fn: () => unknown): unknown {
  try {
    fn();
  } catch (error) {
    return error;
  }
  throw new Error("expected to throw");
}

/** 返回 JSON.parse 对这段文字报的错 */
export function parseError(text: string): string {
  try {
    JSON.parse(text);
  } catch (error) {
    return (error as Error).message;
  }
  throw new Error(`${text} parsed`);
}
