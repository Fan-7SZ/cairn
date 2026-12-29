import { cancel, isCancel, select, text } from "@clack/prompts";
import { languageName } from "../../domain/language.ts";
import { PLATFORM_CHOICES, type PlatformChoice, platformName } from "../../domain/platform.ts";
import type { InitAnswers } from "../../services/init.ts";
import { type Language, t } from "../../utils/i18n.ts";

// init 的引导式提问

/** 列出平台的选项, 其他平台后面举几个例子 */
export function platformOptions(): { value: PlatformChoice; label: string }[] {
  return PLATFORM_CHOICES.map((value) => ({
    value,
    label: value === "agents" ? t("init.otherPlatforms") : platformName(value),
  }));
}

/** 指定默认选中的平台 */
export const DEFAULT_PLATFORM: PlatformChoice = "claude";

/** 列出项目语言的选项, 显示名不随输出语言翻译 */
export function languageOptions(): { value: Language; label: string }[] {
  return [
    { value: "en", label: languageName("en") },
    { value: "zh-CN", label: languageName("zh-CN") },
  ];
}

/** 依次问项目名称、描述、平台和项目语言, 项目语言默认选中输出语言, 取消返回 null */
export async function askInit(
  defaultTitle: string,
  defaultLanguage: Language,
): Promise<InitAnswers | null> {
  const title = await text({
    message: t("init.question.title"),
    placeholder: defaultTitle,
    defaultValue: defaultTitle,
  });
  if (isCancel(title)) {
    cancel(t("common.prompt.cancelled"));
    return null;
  }

  const description = await text({
    message: t("init.question.description"),
    validate: (value) => (value?.trim() ? undefined : t("common.prompt.required")),
  });
  if (isCancel(description)) {
    cancel(t("common.prompt.cancelled"));
    return null;
  }

  const platform = await select<PlatformChoice>({
    message: t("init.question.platform"),
    options: platformOptions(),
    initialValue: DEFAULT_PLATFORM,
  });
  if (isCancel(platform)) {
    cancel(t("common.prompt.cancelled"));
    return null;
  }

  // 选了不使用也问: 交接单、release.md 的段标题也按它
  const language = await select<Language>({
    message: t("init.question.language"),
    options: languageOptions(),
    initialValue: defaultLanguage,
  });
  if (isCancel(language)) {
    cancel(t("common.prompt.cancelled"));
    return null;
  }

  return {
    title: title.trim() || defaultTitle,
    description: description.trim(),
    platform,
    language,
  };
}
