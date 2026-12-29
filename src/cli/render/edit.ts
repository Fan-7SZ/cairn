import { t } from "../../utils/i18n.ts";
import { success } from "./shared/badge.ts";

// 四个 edit 看板保存之后的输出; 这里不 import ink: 命令层静态 import 这个文件

/** 返回 edit 保存之后的 Success 行 */
export function savedLine(path: string): string {
  return success(t("common.edit.saved", { path }));
}
