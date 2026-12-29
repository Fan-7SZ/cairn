// 提交以后服务端返回的几种结果

/** 描述一次提交的结果, 除了 done 都没有执行 */
export type SubmitResult<Value = unknown, Now = unknown> =
  | { kind: "done"; value: Value }
  /** 和页面看到的不一样, now 是现在的样子 */
  | { kind: "changed"; now: Now }
  /** 要改的那一条不在列表里了; 带 id 时是整个对象都不在了 */
  | { kind: "gone"; id?: string }
  /** 规则不让做 */
  | { kind: "refused"; reason: string };
