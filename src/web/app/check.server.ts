import type { LoaderFunctionArgs } from "react-router";
import {
  addCheckRecord,
  type CheckRecordRef,
  checkRecordAccess,
  editCheckRecord,
  readToCheck,
  type WrittenCheckRecord,
} from "#core/services/check-records.ts";
import type { Ctx } from "#core/services/context.ts";
import type { Changed, Done } from "#core/services/unchanged.ts";
import type { HistoryKind } from "#core/store/db/history.ts";
import type { AddCheckRequest, EditCheckRequest } from "./check-request.ts";
import { lockReason } from "./components/lock-texts.ts";
import { linkedFiles } from "./load.server.ts";
import { submitResult } from "./submit.server.ts";
import type { SubmitResult } from "./submit-result.ts";

// 核对记录的几个页面共用: 认出核对的是谁、哪一份, 写一轮

/** 描述核对的是哪张卡片、哪个 Task、哪个版本 */
export type CheckOwner = { kind: HistoryKind; id: string };

/** 按网址里的编号认出核对记录属于哪张卡片、哪个 Task、哪个版本 */
export function checkOwner({ card, task, version = "" }: LoaderFunctionArgs["params"]): CheckOwner {
  if (task !== undefined) return { kind: "task", id: task };
  if (card !== undefined) return { kind: "card", id: card };
  return { kind: "version", id: version };
}

/** 按网址认出是哪一份核对记录 */
export function checkRef({
  params,
  request,
}: Pick<LoaderFunctionArgs, "params" | "request">): CheckRecordRef {
  return {
    file: params.file ?? "",
    from: new URL(request.url).searchParams.get("from") ?? undefined,
  };
}

/** 读出核对时对照的内容, 和它、md 里写到的真有的文件 */
export function loadToCheck(ctx: Ctx, { kind, id }: CheckOwner, md?: string) {
  const toCheck = readToCheck(ctx, kind, id);
  const items = "items" in toCheck ? toCheck.items : undefined;
  return { toCheck, files: linkedFiles({ items, md }) };
}

/** 还能写时执行 write, 不能写时返回写给人看的原因 */
function writeCheck<Now>(
  ctx: Ctx,
  { kind, id }: CheckOwner,
  write: () => Done<WrittenCheckRecord> | Changed<Now>,
): SubmitResult<WrittenCheckRecord, Now> {
  return submitResult(() => {
    // 用例抛的是命令行的说法, 在它之前换成网页的
    const reason = lockReason(checkRecordAccess(ctx, kind, id));
    if (reason !== undefined) throw new Error(reason);
    return write();
  });
}

/** 添加一轮核对记录 */
export function addCheck(ctx: Ctx, owner: CheckOwner, { text }: AddCheckRequest) {
  return writeCheck<never>(ctx, owner, () => ({
    kind: "done",
    value: addCheckRecord(ctx, owner.kind, owner.id, text),
  }));
}

/** 改写最后一轮核对记录 */
export function editCheck(
  ctx: Ctx,
  owner: CheckOwner,
  ref: CheckRecordRef,
  { seen, text }: EditCheckRequest,
) {
  return writeCheck(ctx, owner, () => editCheckRecord(ctx, owner.kind, owner.id, ref, seen, text));
}
