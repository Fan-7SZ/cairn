import type { CheckResult } from "#core/domain/assignee.ts";
import type { Seen } from "#core/services/unchanged.ts";

// 在版本页上做一步操作时提交什么

/** 描述一次提交, what 是做哪一步, seen 是页面看到的样子 */
export type VersionRequest =
  | { what: "verify" | "unverify"; seen: Seen }
  /** 标核对的结果, 需要人工操作是 null */
  | { what: "check"; seen: Seen; result: CheckResult | null }
  /** message 是版本说明; 起始版本号改过才有; 构建号、git 标签没填是空串 */
  | {
      what: "release";
      seen: Seen;
      message: string;
      startNumber?: string;
      build: string;
      tag: string;
    }
  /** into 是并进哪个版本 */
  | { what: "merge"; seen: Seen; into: string }
  | { what: "remove"; seen: Seen };
