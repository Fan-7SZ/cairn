import type { Language } from "../utils/i18n.ts";

// 能选的语言和它们的显示名, 按终端的语言环境判断输出语言

/** 列出能选的语言, 按选项的顺序 */
export const LANGUAGES: readonly Language[] = ["en", "zh-CN"];

/** 取 LC_ALL、LC_MESSAGES、LANG 里第一个有值的, zh 开头是简体中文, 否则是英文 */
export function languageFromEnv(env: NodeJS.ProcessEnv): Language {
  const locale = env.LC_ALL || env.LC_MESSAGES || env.LANG || "";
  return locale.startsWith("zh") ? "zh-CN" : "en";
}

/** 返回语言的显示名, 两种语言都用自己的写法, 不随输出语言翻译 */
export function languageName(language: Language): string {
  switch (language) {
    case "en":
      return "English";
    case "zh-CN":
      return "简体中文";
  }
}
