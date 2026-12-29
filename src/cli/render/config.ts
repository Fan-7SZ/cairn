// 这里不 import ink: commands/config.ts 一启动就加载这个文件
import { languageName } from "../../domain/language.ts";
import { CONFIGURABLE_COMMANDS, type Level } from "../../domain/permissions.ts";
import { type PlatformChoice, platformName } from "../../domain/platform.ts";
import {
  LANGUAGE_SETTINGS,
  type LanguageSetting,
  type Settings,
  type SettingsChanges,
} from "../../services/config.ts";
import { t } from "../../utils/i18n.ts";

// cairn config 的字符串画法

/** 返回看板里一项语言的名字 */
export function languageSettingName(setting: LanguageSetting): string {
  switch (setting) {
    case "project":
      return t("config.language.project");
    case "output":
      return t("config.language.output");
  }
}

/** 返回看板里平台的值, 没选过时是未选择 */
export function platformValue(platform: PlatformChoice | null): string {
  return platform === null ? t("config.notSelected") : platformName(platform);
}

/** 拼出 config 结束时列出的改动: 先档位, 再平台和两项语言 */
export function renderChanges(saved: Settings, changes: SettingsChanges): string[] {
  const levels = CONFIGURABLE_COMMANDS.flatMap((command) => {
    const level: Level | undefined = changes.levels[command];
    return level === undefined ? [] : [`${command}: ${saved.levels[command]} → ${level}`];
  });
  const platform =
    changes.platform === undefined
      ? []
      : [
          `${t("config.platform")}: ${platformValue(saved.platform)} → ${platformName(changes.platform)}`,
        ];
  const languages = LANGUAGE_SETTINGS.flatMap((setting) => {
    const language = changes.languages[setting];
    if (language === undefined) return [];
    const from = languageName(saved.languages[setting]);
    return [`${languageSettingName(setting)}: ${from} → ${languageName(language)}`];
  });
  return [...levels, ...platform, ...languages];
}
