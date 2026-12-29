import { existsSync, mkdirSync } from "node:fs";
import { languageFromEnv } from "../domain/language.ts";
import {
  currentLevels,
  type Levels,
  mergeOverrides,
  type Overrides,
  overridesOf,
  resetChanges,
} from "../domain/permissions.ts";
import type { PlatformChoice } from "../domain/platform.ts";
import { cairnDataPaths, cairnPaths, globalDataPaths } from "../store/paths.ts";
import {
  type Configure,
  readConfigure,
  readGlobalConfigure,
  writeConfigure,
  writeGlobalConfigure,
} from "../store/schemas/configure.ts";
import { readProject } from "../store/schemas/project.ts";
import type { Language } from "../utils/i18n.ts";
import type { Ctx } from "./context.ts";
import { type Changed, type Done, editIfUnchanged } from "./unchanged.ts";

// 配置的用例: 读和改用户目录里的 configure.json

/** 补建配置文件, 返回文件路径 */
export function ensureConfigure(home: string, id: string): string {
  const paths = cairnDataPaths(home, id);
  if (!existsSync(paths.configure)) {
    mkdirSync(paths.dir, { recursive: true });
    writeConfigure(paths.configure, {});
  }
  return paths.configure;
}

export type Config = {
  /** configure.json 的绝对路径 */
  file: string;
  /** 文件里存的、和默认不同的项 */
  overrides: Overrides;
  /** 每条可配置命令现在的档位 */
  current: Levels;
};

/** 读出当前配置 */
export function loadConfig(home: string, id: string): Config {
  const file = ensureConfigure(home, id);
  const overrides = readConfigure(file).commands ?? {};
  return { file, overrides, current: currentLevels(overrides) };
}

/** 修改档位, 给了项目语言、平台就一起写, 返回改完的配置 */
export function changeConfig(
  home: string,
  id: string,
  changes: Overrides,
  { language, platform }: Pick<Configure, "language" | "platform"> = {},
): Config {
  const file = ensureConfigure(home, id);
  const saved = readConfigure(file);
  const commands = mergeOverrides(saved.commands ?? {}, changes);
  // 没给的照文件里的原样写回
  writeConfigure(file, {
    ...saved,
    language: language ?? saved.language,
    platform: platform ?? saved.platform,
    commands: Object.keys(commands).length === 0 ? undefined : commands,
  });
  return loadConfig(home, id);
}

/** 读出输出语言, 没有时按终端的语言环境判断并写进全局 configure.json */
export function outputLanguage(home: string): Language {
  const paths = globalDataPaths(home);
  const saved = existsSync(paths.configure) ? readGlobalConfigure(paths.configure) : {};
  if (saved.language !== undefined) return saved.language;
  const language = languageFromEnv(process.env);
  writeOutputLanguage(home, language);
  return language;
}

/** 把输出语言写进全局 configure.json, 返回文件路径 */
function writeOutputLanguage(home: string, language: Language): string {
  const paths = globalDataPaths(home);
  const saved = existsSync(paths.configure) ? readGlobalConfigure(paths.configure) : {};
  mkdirSync(paths.dir, { recursive: true });
  writeGlobalConfigure(paths.configure, { ...saved, language });
  return paths.configure;
}

/** 读出项目语言, 没设时用输出语言, 不写进项目的 configure.json */
export function projectLanguage({ root, home }: Pick<Ctx, "root" | "home">): Language {
  const { id } = readProject(cairnPaths(root).project);
  const file = cairnDataPaths(home, id).configure;
  const saved = existsSync(file) ? readConfigure(file).language : undefined;
  return saved ?? outputLanguage(home);
}

/** 读出项目的平台, 没有记录时是 null */
export function projectPlatform({ root, home }: Pick<Ctx, "root" | "home">): PlatformChoice | null {
  const { id } = readProject(cairnPaths(root).project);
  const file = cairnDataPaths(home, id).configure;
  return (existsSync(file) ? readConfigure(file).platform : undefined) ?? null;
}

/** 列出两项语言, 按 config 看板上的顺序 */
export const LANGUAGE_SETTINGS = ["project", "output"] as const;

/** 描述一项语言: 项目语言或输出语言 */
export type LanguageSetting = (typeof LANGUAGE_SETTINGS)[number];

/** 描述两项语言的值 */
export type Languages = Record<LanguageSetting, Language>;

/** 描述现在的档位、两项语言和平台 */
export type Settings = {
  /** 每条可配置命令现在的档位 */
  levels: Levels;
  /** 两项语言; 项目没设项目语言时, project 是输出语言 */
  languages: Languages;
  /** 没有记录时是 null */
  platform: PlatformChoice | null;
};

/** 描述要改的档位、语言和平台 */
export type SettingsChanges = {
  levels: Overrides;
  languages: Partial<Languages>;
  platform?: PlatformChoice;
};

/** 读出现在的档位、两项语言和平台 */
export function loadSettings(home: string, id: string): Settings {
  const { language, platform, commands } = readConfigure(ensureConfigure(home, id));
  const output = outputLanguage(home);
  return {
    levels: currentLevels(commands ?? {}),
    languages: { project: language ?? output, output },
    platform: platform ?? null,
  };
}

/** 写进改了的档位、语言和平台, 返回写了的文件 */
export function changeSettings(
  home: string,
  id: string,
  { levels, languages, platform }: SettingsChanges,
): string[] {
  const files: string[] = [];
  const language = languages.project;
  // 档位、项目语言和平台在同一个文件, 一次写
  if (Object.keys(levels).length > 0 || language !== undefined || platform !== undefined) {
    files.push(changeConfig(home, id, levels, { language, platform }).file);
  }
  if (languages.output !== undefined) {
    files.push(writeOutputLanguage(home, languages.output));
  }
  return files;
}

/** 把档位都设回默认, seen 是页面看到的和默认不同的几条, 对得上才写 */
export function resetLevels(
  home: string,
  id: string,
  seen: Overrides,
): Done<string[]> | Changed<Overrides> {
  const { levels } = loadSettings(home, id);
  return editIfUnchanged(
    () => overridesOf(levels),
    seen,
    () => changeSettings(home, id, { levels: resetChanges(levels), languages: {} }),
  );
}
