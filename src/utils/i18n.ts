import i18next from "i18next";
import en from "../i18n/en/index.ts";
import zhCN from "../i18n/zh-CN/index.ts";

// 按语言取用户看得到的文字

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof en };
  }
}

/** 列出 cairn 支持的语言 */
export type Language = "en" | "zh-CN";

/** 按输出语言初始化翻译, 之后 t 取这种语言的文字 */
export function initI18n(language: Language): void {
  // 资源直接给, initAsync 关掉, init 返回前就设好了语言
  void i18next.init({
    lng: language,
    resources: { en: { translation: en }, "zh-CN": { translation: zhCN } },
    initAsync: false,
    // 默认会把 <title> 转成 &lt;title&gt;, 终端里不要
    interpolation: { escapeValue: false },
  });
}

/** 按输出语言取文字 */
export const t = i18next.t;

/** 返回现在的输出语言 */
export function currentLanguage(): Language {
  return i18next.language as Language;
}

/** 返回按指定语言取文字的函数, 写项目文件时用 */
export function fixedT(language: Language) {
  return i18next.getFixedT(language);
}
