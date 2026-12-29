import { t } from "../../utils/i18n.ts";
import type { Db } from "./db.ts";

/** 列出 counters.kind 的取值 */
export type IdKind = "card" | "task" | "epic" | "version";

const PREFIX: Record<IdKind, string> = { card: "C", task: "T", epic: "E", version: "V" };

/** 描述按编号找不到卡片、Task 或版本的错误 */
export class NotFoundError extends Error {
  readonly id: string;

  constructor(id: string, message: string) {
    super(message);
    this.name = "NotFoundError";
    this.id = id;
  }
}

/** 把卡片、Task 或版本编号转成大写, 别的原样返回 */
export function normalizeId(ref: string): string {
  return /^[CTV]\d+$/i.test(ref) ? ref.toUpperCase() : ref;
}

/** 读出这一类下一个要发的编号, 不发出去; counters 里没有这一类就抛错 */
export function peekId(db: Db, kind: IdKind): string {
  const next = db.prepare("SELECT next FROM counters WHERE kind = ?").pluck().get(kind) as
    | number
    | undefined;
  if (next === undefined) {
    throw new Error(t("common.store.noCounter", { kind }));
  }
  return `${PREFIX[kind]}${next}`;
}

/** 发一个新编号, counters 里没有这一类就抛错 */
export function nextId(db: Db, kind: IdKind): string {
  const next = db
    .prepare("UPDATE counters SET next = next + 1 WHERE kind = ? RETURNING next - 1")
    .pluck()
    .get(kind) as number | undefined;
  if (next === undefined) {
    throw new Error(t("common.store.noCounter", { kind }));
  }
  return `${PREFIX[kind]}${next}`;
}
