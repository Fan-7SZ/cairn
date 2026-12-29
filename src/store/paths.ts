import { isAbsolute, join } from "node:path";
import { guideFileOf, type Platform, skillsDirOf } from "../domain/platform.ts";
import { t } from "../utils/i18n.ts";

// 计算 cairn 读写本地文件要用的绝对路径

/** 描述项目根和 .cairn/ 里固定文件、子目录的路径 */
export type CairnPaths = {
  /** 项目根的绝对路径 */
  root: string;
  /** .cairn/ 本身 */
  dir: string;
  gitignore: string; // .gitignore, 让 git 忽略整个 .cairn/
  db: string; // cairn.db, 存状态和对象间关系
  project: string; // project.json, 存项目描述和产品层文档
  gateTemplate: string; // gate-template.json, 全局检查点模板
  cards: string; // cards/ 目录, 每张卡片一个子目录
  versions: string; // versions/ 目录, 每个版本一个子目录
};

/** 计算 .cairn/ 和里面固定文件、子目录的路径, root 不是绝对路径就抛错 */
export function cairnPaths(root: string): CairnPaths {
  if (!isAbsolute(root)) {
    throw new Error(t("common.store.rootNotAbsolute", { root }));
  }
  const dir = join(root, ".cairn");
  return {
    root,
    dir,
    gitignore: join(dir, ".gitignore"),
    db: join(dir, "cairn.db"),
    project: join(dir, "project.json"),
    gateTemplate: join(dir, "gate-template.json"),
    cards: join(dir, "cards"),
    versions: join(dir, "versions"),
  };
}

/** 计算一个 skill 的目录路径 */
export function skillDir(root: string, platform: Platform, name: string): string {
  return join(root, skillsDirOf(platform), name);
}

/** 计算平台的说明文件的路径 */
export function guideFilePath(root: string, platform: Platform): string {
  return join(root, guideFileOf(platform));
}

/** 描述一张卡片目录里的固定路径 */
export type CardPaths = {
  dir: string; // 卡片目录
  json: string; // card.json
  checks: string; // checks/ 目录, 核对记录, 一轮一个文件
  tasks: string; // tasks/ 目录, 每个 Task 一个子目录
};

/** 计算一张卡片的目录和里面固定文件的路径 */
export function cardPaths(root: string, cardId: string): CardPaths {
  const dir = join(cairnPaths(root).cards, cardId);
  return {
    dir,
    json: join(dir, "card.json"),
    checks: join(dir, "checks"),
    tasks: join(dir, "tasks"),
  };
}

/** 描述一个 Task 目录里的固定路径 */
export type TaskPaths = {
  dir: string; // Task 目录
  json: string; // task.json
  handoff: string; // handoff.md, 交接单
  implementation: string; // implementation.md, 实施文档
  checks: string; // checks/ 目录, 核对记录, 一轮一个文件
};

export function taskPaths(root: string, cardId: string, taskId: string): TaskPaths {
  const dir = join(cardPaths(root, cardId).tasks, taskId);
  return {
    dir,
    json: join(dir, "task.json"),
    handoff: join(dir, "handoff.md"),
    implementation: join(dir, "implementation.md"),
    checks: join(dir, "checks"),
  };
}

/** 描述一个版本目录里的固定路径 */
export type VersionPaths = {
  dir: string; // 版本目录
  json: string; // version.json
  gates: string; // gates.json, 这个版本的检查点清单
  release: string; // release.md, 变更记录
  checks: string; // checks/ 目录, 核对记录, 一轮一个文件
};

/** 计算一个版本的目录和里面固定文件的路径 */
export function versionPaths(root: string, id: string): VersionPaths {
  const dir = join(cairnPaths(root).versions, id);
  return {
    dir,
    json: join(dir, "version.json"),
    gates: join(dir, "gates.json"),
    release: join(dir, "release.md"),
    checks: join(dir, "checks"),
  };
}

/** 计算用户目录里 .cairn_data 的路径, home 不是绝对路径就抛错 */
function cairnDataDir(home: string): string {
  if (!isAbsolute(home)) {
    throw new Error(t("common.store.homeNotAbsolute", { home }));
  }
  return join(home, ".cairn_data");
}

/** 描述用户目录里一个项目的数据路径 */
export type CairnDataPaths = {
  dir: string; // 这个项目在用户目录里的数据目录
  configure: string; // configure.json, 每条命令给 agent 的档位、项目语言和平台
  web: string; // web.json, 网页里聚焦的版本和上次打开收件箱的时间
};

/** 计算用户目录里这个项目的数据目录和里面文件的路径, home 不是绝对路径就抛错 */
export function cairnDataPaths(home: string, id: string): CairnDataPaths {
  const dir = join(cairnDataDir(home), id);
  return { dir, configure: join(dir, "configure.json"), web: join(dir, "web.json") };
}

/** 描述用户目录里所有项目共用的数据路径 */
export type GlobalDataPaths = {
  dir: string; // .cairn_data 本身
  configure: string; // configure.json, 输出语言
  web: string; // web.json, 网页最近打开的项目和外观
};

/** 计算用户目录里 .cairn_data 和所有项目共用的文件的路径, home 不是绝对路径就抛错 */
export function globalDataPaths(home: string): GlobalDataPaths {
  const dir = cairnDataDir(home);
  return { dir, configure: join(dir, "configure.json"), web: join(dir, "web.json") };
}
