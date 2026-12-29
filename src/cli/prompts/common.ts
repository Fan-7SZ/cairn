import { settings } from "@clack/core";
import { cancel, isCancel, updateSettings } from "@clack/prompts";
import { initI18n, type Language, t } from "../../utils/i18n.ts";

// 提问共用的取消处理, 和按输出语言设好提问的文字、取消键

/** 按输出语言初始化翻译, 设好 clack 自带的取消、出错提示和取消键 */
export function applyLanguage(language: Language): void {
  initI18n(language);
  // clack 按键名认 Esc 时会先把 Yes / No 翻过来再取消, 改成按序列认就只取消
  settings.aliases.delete("escape");
  updateSettings({
    // 两个 Esc 连着来时 Node 并成一个键
    aliases: { "\x1b": "cancel", "\x1b\x1b": "cancel" },
    messages: { cancel: t("common.clack.cancel"), error: t("common.clack.error") },
  });
}

/** 返回提问的回答, 取消就安静退出 */
export function orExit<T>(value: T): Exclude<T, symbol> {
  if (isCancel(value)) process.exit(0);
  return value as Exclude<T, symbol>;
}

/** 返回提问的回答, 取消就提示已取消并退出 */
export function orCancel<T>(value: T): Exclude<T, symbol> {
  if (isCancel(value)) {
    cancel(t("common.prompt.cancelled"));
    process.exit(1);
  }
  return value as Exclude<T, symbol>;
}
