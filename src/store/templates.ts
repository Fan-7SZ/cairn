import {
  appendFileSync,
  cpSync,
  existsSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { guideAppendix } from "../domain/guide.ts";
import type { Platform } from "../domain/platform.ts";
import type { Language } from "../utils/i18n.ts";

// 读取、复制 cairn 自带的 skill 和说明文件模板

/** 返回一种语言、平台那一版模板目录的 URL */
export function templateDir(platform: Platform, language: Language): URL {
  const key = `${language}/${platform}` as const;
  switch (key) {
    case "en/claude":
      return new URL("../templates/en/claude/", import.meta.url);
    case "en/codex":
      return new URL("../templates/en/codex/", import.meta.url);
    case "en/dsh":
      return new URL("../templates/en/dsh/", import.meta.url);
    case "en/antigravity":
      return new URL("../templates/en/antigravity/", import.meta.url);
    case "en/agents":
      return new URL("../templates/en/agents/", import.meta.url);
    case "zh-CN/claude":
      return new URL("../templates/zh-CN/claude/", import.meta.url);
    case "zh-CN/codex":
      return new URL("../templates/zh-CN/codex/", import.meta.url);
    case "zh-CN/dsh":
      return new URL("../templates/zh-CN/dsh/", import.meta.url);
    case "zh-CN/antigravity":
      return new URL("../templates/zh-CN/antigravity/", import.meta.url);
    case "zh-CN/agents":
      return new URL("../templates/zh-CN/agents/", import.meta.url);
  }
}

/** 列出 cairn 自带的 skill */
export const SKILLS = [
  "cairn-guide",
  "cairn-refine",
  "cairn-spike",
  "cairn-plan",
  "cairn-dispatch",
  "cairn-implement",
  "cairn-verify",
  "cairn-version-check",
];

/** 返回一个 skill 模板目录的 URL */
function skillTemplate(platform: Platform, language: Language, name: string): URL {
  return new URL(`skills/${name}/`, templateDir(platform, language));
}

/** 读出一种语言、平台那一版的说明文件模板 */
export function readGuideTemplate(platform: Platform, language: Language): string {
  return readFileSync(new URL("guide.md", templateDir(platform, language)), "utf8");
}

/** 把说明文件模板写进说明文件, 已有就追加到末尾 */
export function writeGuide(platform: Platform, language: Language, path: string): void {
  const text = readGuideTemplate(platform, language);
  if (!existsSync(path)) {
    writeFileSync(path, text, { flag: "wx" });
    return;
  }
  appendFileSync(path, guideAppendix(readFileSync(path, "utf8"), text));
}

/** 列出一个 skill 模板的全部文件, 按路径排序 */
export function skillTemplateFiles(platform: Platform, language: Language, name: string): string[] {
  const dir = fileURLToPath(skillTemplate(platform, language, name));
  return readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => statSync(join(dir, path)).isFile())
    .sort();
}

/** 计算模板里一个 skill 文件的绝对路径 */
export function skillTemplateFile(
  platform: Platform,
  language: Language,
  name: string,
  file: string,
): string {
  return join(fileURLToPath(skillTemplate(platform, language, name)), file);
}

/** 把一个 skill 模板文件夹复制到 dir */
export function copySkill(platform: Platform, language: Language, name: string, dir: string): void {
  cpSync(skillTemplate(platform, language, name), dir, { recursive: true });
}

/** 把模板里的一个 skill 文件复制到 path */
export function copySkillFile(
  platform: Platform,
  language: Language,
  name: string,
  file: string,
  path: string,
): void {
  cpSync(skillTemplateFile(platform, language, name, file), path);
}
