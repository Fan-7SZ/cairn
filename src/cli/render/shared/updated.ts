import { t } from "../../../utils/i18n.ts";
import { success } from "./badge.ts";

// set 之后的 Success 行

/** 拼出 set 之后的 Success 行 */
export function updatedLine(
  subject: string,
  given: { title?: string; description?: string },
  written: { title: string; description?: string },
): string {
  const changes: string[] = [];
  if (given.title !== undefined) changes.push(`title → ${written.title}`);
  if (given.description !== undefined) {
    changes.push(
      written.description === undefined ? "description →" : `description → ${written.description}`,
    );
  }
  return success(t("common.updated", { subject, changes: changes.join(", ") }));
}
