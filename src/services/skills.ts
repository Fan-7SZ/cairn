import {
  existsSync,
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmdirSync,
  rmSync,
  statSync,
} from "node:fs";
import { dirname, join } from "node:path";
import writeFileAtomic from "write-file-atomic";
import {
  findGuideSection,
  GUIDE_END,
  type GuideSection,
  removeGuideSection,
  replaceGuideSection,
  sameGuideSection,
} from "../domain/guide.ts";
import { PLATFORMS, type Platform, type PlatformChoice } from "../domain/platform.ts";
import { guideFilePath, skillDir } from "../store/paths.ts";
import {
  copySkillFile,
  readGuideTemplate,
  SKILLS,
  skillTemplateFile,
  skillTemplateFiles,
  writeGuide,
} from "../store/templates.ts";
import { fileHash } from "../utils/hash.ts";
import { type Language, t } from "../utils/i18n.ts";
import { type Changed, type Done, editIfUnchanged } from "./unchanged.ts";

// skill sync 的用例: 和模板比较, 找出别的平台留下的, 按方案写盘

/** 列出一项要做的事 */
export type Action = "add" | "update" | "delete";

/** 描述一个 skill 文件要做的事, path 相对 skill 文件夹 */
export type SkillFile = { path: string; action: Action };

/** 描述一个平台要动的 skill 文件和说明文件 */
export type PlatformDiff = {
  platform: Platform;
  skills: { name: string; files: SkillFile[] }[];
  guide: Action | null;
};

/** 描述 skill sync 算出来的方案 */
export type SyncPlan = {
  root: string;
  /** 和哪种语言的模板比 */
  language: Language;
  /** 项目选的平台, 没有记录时是 null */
  platform: PlatformChoice | null;
  /** 选中的平台排在最前面 */
  platforms: PlatformDiff[];
};

/** 比较项目里的一个 skill 文件和模板文件, 判断要做什么 */
function fileAction(path: string, template: string): Action | null {
  if (!existsSync(path)) return "add";
  const same = statSync(path).isFile() && fileHash(path) === fileHash(template);
  return same ? null : "update";
}

/** 按 actionOf 判断每个 skill 文件要做什么, 只留要动的 */
function diffSkills(
  root: string,
  platform: Platform,
  language: Language,
  actionOf: (path: string, template: string) => Action | null,
): PlatformDiff["skills"] {
  return SKILLS.flatMap((name) => {
    const dir = skillDir(root, platform, name);
    const files = skillTemplateFiles(platform, language, name).flatMap((path) => {
      const template = skillTemplateFile(platform, language, name, path);
      const action = actionOf(join(dir, path), template);
      return action === null ? [] : [{ path, action }];
    });
    return files.length === 0 ? [] : [{ name, files }];
  });
}

/** 读出说明文件和其中的 cairn 一节, 没闭合就抛错 */
function readGuideSection(path: string): { text: string; section: GuideSection } {
  const text = readFileSync(path, "utf8");
  const section = findGuideSection(text);
  if (section.kind === "unclosed") {
    throw new Error(t("skill.missingEnd", { marker: GUIDE_END, path }));
  }
  return { text, section };
}

/** 判断选中的平台的说明文件要做什么, 不能写就抛错 */
function guideAction(root: string, platform: Platform, language: Language): Action | null {
  const path = guideFilePath(root, platform);
  if (!existsSync(path)) return "add";
  // 报错和 init.ts 的 checkGuideFile 用同一句
  if (statSync(path).isDirectory()) throw new Error(t("init.guideIsDirectory", { path }));
  const { text, section } = readGuideSection(path);
  if (section.kind !== "found") return "add";
  return sameGuideSection(text, section, readGuideTemplate(platform, language)) ? null : "update";
}

/** 比较选中的平台的 skill 和说明文件, 不能写就抛错 */
function diffChosen(root: string, platform: Platform, language: Language): PlatformDiff {
  return {
    platform,
    skills: diffSkills(root, platform, language, fileAction),
    guide: guideAction(root, platform, language),
  };
}

/** 列出一个平台在项目里已有的 skill 文件和说明文件, 软链换成实际的路径 */
function realFiles(root: string, platform: Platform, language: Language): string[] {
  const skills = SKILLS.flatMap((name) =>
    skillTemplateFiles(platform, language, name).map((path) =>
      join(skillDir(root, platform, name), path),
    ),
  );
  return [...skills, guideFilePath(root, platform)]
    .filter((path) => existsSync(path))
    .map((path) => realpathSync(path));
}

/** 列出没选的平台留下的 skill 文件和 cairn 一节, seen 里的实际文件跳过, 看过的记进 seen */
function diffLeftover(
  root: string,
  platform: Platform,
  language: Language,
  seen: Set<string>,
): PlatformDiff {
  const deleteOnce = (path: string): Action | null => {
    if (!existsSync(path) || !statSync(path).isFile()) return null;
    const real = realpathSync(path);
    if (seen.has(real)) return null;
    seen.add(real);
    return "delete";
  };
  const guide = guideFilePath(root, platform);
  const action = deleteOnce(guide);
  return {
    platform,
    skills: diffSkills(root, platform, language, deleteOnce),
    guide: action !== null && readGuideSection(guide).section.kind === "found" ? action : null,
  };
}

/** 算出 skill sync 的方案: 选中的平台和项目语言的模板比, 别的平台留下的都删, 不能写就抛错 */
export function planSkillSync(
  root: string,
  language: Language,
  platform: PlatformChoice | null,
): SyncPlan {
  if (platform === null) return { root, language, platform, platforms: [] };
  const chosen = PLATFORMS.filter((each) => each === platform);
  const others = PLATFORMS.filter((each) => each !== platform);
  // 选中的平台用到的文件都不能删, 已经是最新的也算
  const seen = new Set(chosen.flatMap((each) => realFiles(root, each, language)));
  return {
    root,
    language,
    platform,
    platforms: [
      ...chosen.map((each) => diffChosen(root, each, language)),
      ...others.map((each) => diffLeftover(root, each, language, seen)),
    ],
  };
}

/** 统计方案里要动的项数 */
export function countSyncItems(platforms: PlatformDiff[]): number {
  return platforms.reduce((sum, { skills, guide }) => {
    const files = skills.flatMap((skill) => skill.files);
    return sum + files.length + (guide === null ? 0 : 1);
  }, 0);
}

/** 从 dir 往上删空文件夹, 到项目根、软链或不空的为止 */
function removeEmptyDirs(root: string, dir: string): void {
  if (dir === root || lstatSync(dir).isSymbolicLink() || readdirSync(dir).length > 0) return;
  rmdirSync(dir);
  removeEmptyDirs(root, dirname(dir));
}

/** 删掉说明文件里的 cairn 一节, 只剩空白就删掉整个文件 */
function deleteGuide(path: string): void {
  const { text, section } = readGuideSection(path);
  if (section.kind !== "found") return;
  const rest = removeGuideSection(text, section);
  if (rest.trim() === "") {
    // 软链指向的文件也要删掉, 只删软链的话那一节还在
    rmSync(realpathSync(path));
    return;
  }
  writeFileAtomic.sync(path, rest);
}

/** 按方案写一个说明文件 */
function writeGuideAction(
  platform: Platform,
  language: Language,
  path: string,
  action: Action,
): void {
  if (action === "delete") {
    deleteGuide(path);
    return;
  }
  if (action === "update") {
    const { text, section } = readGuideSection(path);
    if (section.kind === "found") {
      const template = readGuideTemplate(platform, language);
      writeFileAtomic.sync(path, replaceGuideSection(text, section, template));
      return;
    }
  }
  writeGuide(platform, language, path);
}

/** 按方案写 skill 文件和说明文件 */
export function commitSkillSync({ root, language, platforms }: SyncPlan): void {
  // 选中的平台在最前面, 所以先写完再删
  for (const { platform, skills, guide } of platforms) {
    for (const { name, files } of skills) {
      const dir = skillDir(root, platform, name);
      for (const { path, action } of files) {
        const file = join(dir, path);
        if (action === "delete") {
          rmSync(file);
          removeEmptyDirs(root, dirname(file));
        } else {
          copySkillFile(platform, language, name, path, file);
        }
      }
    }
    if (guide !== null) {
      writeGuideAction(platform, language, guideFilePath(root, platform), guide);
    }
  }
}

/** 按方案写盘, seen 是页面列出的方案, 和现在的 plan 一样才写; 返回写了几项, 已经没有要写的是 0 */
export function syncIfUnchanged(plan: SyncPlan, seen: SyncPlan): Done<number> | Changed<SyncPlan> {
  const count = countSyncItems(plan.platforms);
  if (count === 0) return { kind: "done", value: count };
  return editIfUnchanged(
    () => plan,
    seen,
    () => {
      commitSkillSync(plan);
      return count;
    },
  );
}
