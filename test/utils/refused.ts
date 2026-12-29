import { RefusedError } from "../../src/services/errors.ts";

/**
 * 跑 fn, 接住它抛的 RefusedError, 返回种类和数据以及 message (事实部分)
 * 抛别的错原样往外抛; 不抛错时抛 "did not refuse", 测试照样红
 */
export function refusalOf(fn: () => unknown): {
  refusal: RefusedError["refusal"];
  message: string;
} {
  try {
    fn();
  } catch (error) {
    if (error instanceof RefusedError) return { refusal: error.refusal, message: error.message };
    throw error;
  }
  throw new Error("did not refuse");
}
