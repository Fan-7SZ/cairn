import { explainDbError } from "#core/services/context.ts";
import type { Changed, Done, Gone } from "#core/services/unchanged.ts";
import { NotFoundError } from "#core/store/db/ids.ts";
import type { SubmitResult } from "./submit-result.ts";

// action 用: 把用例的结果和抛出的错转成页面认得的几种

/** 执行 run, 抛出的错也当成结果返回, 不落到错误页; 会写库的要给项目根 */
export function submitResult<Value, Now>(
  run: () => Done<Value> | Changed<Now> | Gone<unknown>,
  root?: string,
): SubmitResult<Value, Now> {
  try {
    const result = run();
    return result.kind === "gone" ? { kind: "gone" } : result;
  } catch (error) {
    if (error instanceof NotFoundError) return { kind: "gone", id: error.id };
    const explained = root === undefined ? error : explainDbError(error, root);
    return { kind: "refused", reason: (explained as Error).message };
  }
}
