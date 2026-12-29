import { randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { findGuideSection } from "../domain/guide.ts";
import {
  guideFileOf,
  type Platform,
  type PlatformChoice,
  skillsDirOf,
} from "../domain/platform.ts";
import { createCairnDir } from "../store/create.ts";
import { mainPathOf } from "../store/locate.ts";
import { cairnDataPaths, cairnPaths, guideFilePath, skillDir } from "../store/paths.ts";
import { writeConfigure } from "../store/schemas/configure.ts";
import { copySkill, SKILLS, writeGuide } from "../store/templates.ts";
import { type Language, t } from "../utils/i18n.ts";

// cairn init 的用例: 检查和写盘

/** 描述一个文件夹能不能建 .cairn/ */
export type InitTarget =
  | { kind: "free" }
  /** 在附属 worktree 里, main 是主工作区里对应的位置 */
  | { kind: "worktree"; main: string }
  /** 自己已经有 .cairn/ */
  | { kind: "exists" };

/** 判断能不能在这个文件夹建 .cairn/, 只看它自己, 不看上级 */
export function initTargetOf(root: string): InitTarget {
  const main = mainPathOf(root);
  if (main !== null) return { kind: "worktree", main };
  return existsSync(cairnPaths(root).dir) ? { kind: "exists" } : { kind: "free" };
}

/** 检查能不能在这个文件夹建 .cairn/, 不能就抛错 */
export function checkInitTarget(root: string): void {
  const target = initTargetOf(root);
  switch (target.kind) {
    case "free":
      break;
    case "worktree":
      throw new Error(t("init.insideWorktree", { target: target.main }));
    case "exists":
      throw new Error(t("init.alreadyExists", { root }));
  }
}

export type InitAnswers = {
  title: string;
  description: string;
  /** agent 用哪个平台 */
  platform: PlatformChoice;
  /** 项目语言 */
  language: Language;
};

/** 列出一项放没放的结果 */
export type Placed = "create" | "append" | "skip";

export type InitResult = {
  /** 项目文件夹 */
  root: string;
  /** 选的平台 */
  platform: PlatformChoice;
  /** 每个 skill 文件夹放没放 */
  skills: { name: string; placed: "create" | "skip" }[];
  /** 说明文件放没放, 选了不使用时是 null */
  guide: Placed | null;
};

/** 描述清单里的一行, path 从项目文件夹算起 */
export type PlacedPath = { placed: Placed; path: string };

/** 按先后列出建项目时放了什么、跳过了什么 */
export function listPlaced({ platform, skills, guide }: InitResult): PlacedPath[] {
  const placed: PlacedPath[] = [{ placed: "create", path: ".cairn/" }];
  if (platform !== "none" && guide) {
    for (const skill of skills) {
      placed.push({ placed: skill.placed, path: `${skillsDirOf(platform)}/${skill.name}/` });
    }
    placed.push({ placed: guide, path: guideFileOf(platform) });
  }
  return placed;
}

/** 生成一个没用过的项目 id */
export function newProjectId(
  home: string,
  random: () => string = () => randomBytes(4).toString("hex"),
): string {
  let id = random();
  while (existsSync(cairnDataPaths(home, id).dir)) {
    id = random();
  }
  return id;
}

/**
 * 检查选中的说明文件能不能写 (写盘之前), 不能就抛错: 已存在而且是目录 (statSync 跟随软链) 就抛 "Guide file is a directory: <绝对路径>"
 */
function checkGuideFile(root: string, platform: Platform): void {
  const path = guideFilePath(root, platform);
  if (existsSync(path) && statSync(path).isDirectory()) {
    throw new Error(t("init.guideIsDirectory", { path }));
  }
}

/** 放项目语言的 skill 文件夹, 返回每个放没放 */
function placeSkills(root: string, platform: Platform, language: Language): InitResult["skills"] {
  return SKILLS.map((name) => {
    const dir = skillDir(root, platform, name);
    if (existsSync(dir)) return { name, placed: "skip" as const };
    copySkill(platform, language, name, dir);
    return { name, placed: "create" as const };
  });
}

/** 放项目语言的说明文件, 返回放没放 */
function placeGuide(root: string, platform: Platform, language: Language): Placed {
  const path = guideFilePath(root, platform);
  if (!existsSync(path)) {
    writeGuide(platform, language, path);
    return "create";
  }
  if (findGuideSection(readFileSync(path, "utf8")).kind !== "none") return "skip";
  writeGuide(platform, language, path);
  return "append";
}

/** 按回答建项目, 返回各项放没放 */
export function initProject(root: string, answers: InitAnswers, home: string): InitResult {
  const { platform, language } = answers;
  let skills: InitResult["skills"] = [];
  let guide: Placed | null = null;
  if (platform !== "none") {
    checkGuideFile(root, platform);
    skills = placeSkills(root, platform, language);
    guide = placeGuide(root, platform, language);
  }
  const id = newProjectId(home);
  // 只传这三个: createCairnDir 会把它们原样写进 project.json
  createCairnDir(root, { id, title: answers.title, description: answers.description });
  const paths = cairnDataPaths(home, id);
  mkdirSync(paths.dir, { recursive: true });
  writeConfigure(paths.configure, { language, platform });
  return { root, platform, skills, guide };
}
