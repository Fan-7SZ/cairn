import type { Ctx } from "#core/services/context.ts";
import { type Changed, type Done, runIfUnchanged, type Seen } from "#core/services/unchanged.ts";
import {
  assignVersion,
  commitRelease,
  deleteVersion,
  mergeVersion,
  prepareRelease,
  type ReleaseInput,
  unverifyVersion,
  verifyVersion,
} from "#core/services/versions.ts";
import { writePicked } from "./edit.server.ts";
import type { VersionRequest } from "./version-request.ts";

// 在版本页上做一步操作: 调对应的用例

/** 发布一个版本, 返回给的版本号 */
function releaseVersion(ctx: Ctx, ref: string, input: ReleaseInput): string {
  return commitRelease(ctx, prepareRelease(ctx, ref), input).number;
}

/** 执行一次提交, ref 是版本的编号或版本号 */
export function applyVersionRequest(
  ctx: Ctx,
  ref: string,
  request: VersionRequest,
): Done<unknown> | Changed<Seen> {
  switch (request.what) {
    case "verify":
      return runIfUnchanged(ctx, "version", ref, request.seen, () => verifyVersion(ctx, ref));
    case "unverify":
      return runIfUnchanged(ctx, "version", ref, request.seen, () => unverifyVersion(ctx, ref));
    case "check": {
      const { seen, result } = request;
      return runIfUnchanged(ctx, "version", ref, seen, () =>
        assignVersion(ctx, ref, { assignee: "user", result }),
      );
    }
    case "release": {
      const { seen, message, startNumber, build, tag } = request;
      return runIfUnchanged(ctx, "version", ref, seen, () =>
        releaseVersion(ctx, ref, { message, startNumber, build, tag }),
      );
    }
    case "merge": {
      const { seen, into } = request;
      return runIfUnchanged(ctx, "version", ref, seen, () =>
        writePicked(() => mergeVersion(ctx, ref, into)),
      );
    }
    case "remove":
      return runIfUnchanged(ctx, "version", ref, request.seen, () => deleteVersion(ctx, ref));
  }
}
