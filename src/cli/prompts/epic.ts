import { cancel, confirm, isCancel } from "@clack/prompts";
import { t } from "../../utils/i18n.ts";

// 按名称新建分组前的确认提问

export async function confirmNewEpic(name: string): Promise<void> {
  const yes = await confirm({
    message: t("epic.newEpicQuestion", { name }),
    active: t("common.yes"),
    inactive: t("common.no"),
  });
  if (isCancel(yes) || !yes) {
    cancel(t("common.prompt.cancelled"));
    process.exit(1);
  }
}
