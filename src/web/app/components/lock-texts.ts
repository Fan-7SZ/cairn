import type { EditAccess } from "#core/services/context.ts";
import { t } from "#core/utils/i18n.ts";

// 不能改的地方写的原因

/** 说出为什么不能改, 能改时没有 */
export function lockReason({ lock }: EditAccess): string | undefined {
  switch (lock) {
    case undefined:
      return undefined;
    case "done":
      return t("web.lock.done");
    case "dropped":
      return t("web.lock.dropped");
    case "locked":
      return t("web.lock.locked");
    case "verified":
      return t("web.lock.verified");
    case "released":
      return t("web.lock.released");
  }
}

/** 说出资料为什么不能改, 或者为什么只能添加 */
export function materialLockReason(access: EditAccess): string | undefined {
  if (access.can !== "add") return lockReason(access);
  switch (access.lock) {
    case "done":
      return t("web.lock.doneAddOnly");
    case "dropped":
      return t("web.lock.droppedAddOnly");
  }
}

/** 说出怎样能再改, 只有还能解开的有 */
export function unlockHint({ lock }: EditAccess): string | undefined {
  return lock === "verified" ? t("web.lock.verified") : undefined;
}
