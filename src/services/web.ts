import { existsSync, mkdirSync } from "node:fs";
import { basename } from "node:path";
import { hasCairnDir } from "../store/locate.ts";
import { cairnDataPaths, cairnPaths, globalDataPaths } from "../store/paths.ts";
import { readProject } from "../store/schemas/project.ts";
import {
  type Appearance,
  type Editor,
  type ProjectWeb,
  type RecentProject,
  readProjectWeb,
  readWeb,
  type Web,
  writeProjectWeb,
  writeWeb,
} from "../store/schemas/web.ts";
import { now } from "../utils/time.ts";
import { type Folder, identifyFolder, identifyNewFolder } from "./folders.ts";
import { type InitAnswers, initProject, listPlaced, type PlacedPath } from "./init.ts";

// 网页自己记的: 读和改用户目录里的 web.json

/** 读出 web.json, 还没有就是空的 */
function loadWeb(home: string): Web {
  const file = globalDataPaths(home).web;
  return existsSync(file) ? readWeb(file) : {};
}

/** 修改 web.json, 没给的项留着, 给 undefined 的去掉 */
export function changeWeb(home: string, change: Web): void {
  const web = loadWeb(home);
  const paths = globalDataPaths(home);
  mkdirSync(paths.dir, { recursive: true });
  writeWeb(paths.web, { ...web, ...change });
}

/** 把项目记到最近打开的最前面, 同一个编号、同一个文件夹只留这一条, 返回它 */
export function rememberProject(home: string, root: string): RecentProject {
  const { id, title } = readProject(cairnPaths(root).project);
  const opened = { id, title, path: root, openedAt: now() };
  const recent = loadWeb(home).recent ?? [];
  const others = recent.filter((project) => project.id !== id && project.path !== root);
  changeWeb(home, { recent: [opened, ...others] });
  return opened;
}

/** 描述最近打开的一个项目现在缺什么: 文件夹不在了, 或者里面没有 .cairn/ 了; 都在时没有 missing */
export type FoundProject = RecentProject & { missing?: "folder" | "project" };

/** 看一个最近打开的项目还在不在 */
function checkProject(project: RecentProject): FoundProject {
  if (hasCairnDir(project.path)) return project;
  return { ...project, missing: existsSync(project.path) ? "project" : "folder" };
}

/** 读出项目现在的名称, 读不出来时用记下的 */
function currentTitle({ path, title }: RecentProject): string {
  try {
    return readProject(cairnPaths(path).project).title;
  } catch {
    return title;
  }
}

/** 列出最近打开的项目, 最新的在前, 名称是现在的 */
export function listRecentProjects(home: string): FoundProject[] {
  return (loadWeb(home).recent ?? []).map((project) =>
    checkProject({ ...project, title: currentTitle(project) }),
  );
}

/** 按编号从最近打开里找项目, 找不到返回 undefined */
export function findRecentProject(home: string, id: string): FoundProject | undefined {
  const project = loadWeb(home).recent?.find((project) => project.id === id);
  return project && checkProject(project);
}

/** 从最近打开里去掉一个项目, 它的文件夹和用户目录里的数据不动 */
export function forgetProject(home: string, id: string): void {
  changeWeb(home, { recent: loadWeb(home).recent?.filter((project) => project.id !== id) });
}

/** 描述打开一个文件夹的结果, 是项目时带编号和名称 */
export type Opened =
  | { kind: "project"; id: string; title: string }
  | Exclude<Folder, { kind: "project" }>;

/** 是项目就记到最近打开, 不是的什么都不做 */
function openIfProject(home: string, folder: Folder): Opened {
  if (folder.kind !== "project") return folder;
  const { id, title } = rememberProject(home, folder.root);
  return { kind: "project", id, title };
}

/** 打开一个文件夹, 在项目里面的打开那个项目 */
export function openFolder(home: string, path: string): Opened {
  return openIfProject(home, identifyFolder(home, path));
}

/** 看新建项目时选的文件夹, 自己已经是项目就打开它 */
export function openNewFolder(home: string, path: string): Opened {
  return openIfProject(home, identifyNewFolder(home, path));
}

/** 描述新建好的项目, placed 是放了什么、跳过了什么 */
export type CreatedProject = { kind: "created"; id: string; title: string; placed: PlacedPath[] };

/** 在一个文件夹里新建项目并记到最近打开, 名称空着时用文件夹名; 这时不能建了就返回它是什么 */
export function createProject(
  home: string,
  path: string,
  answers: InitAnswers,
): CreatedProject | Opened {
  const opened = openNewFolder(home, path);
  if (opened.kind !== "folder") return opened;
  const filled = {
    ...answers,
    title: answers.title.trim() || basename(opened.path),
    description: answers.description.trim(),
  };
  const placed = listPlaced(initProject(opened.path, filled, home));
  const { id, title } = rememberProject(home, opened.path);
  return { kind: "created", id, title, placed };
}

/** 读出外观, 没设过是跟随系统 */
export function loadAppearance(home: string): Appearance {
  return loadWeb(home).appearance ?? "system";
}

/** 读出打开文字文件用的编辑器, 没设过是系统的文本编辑器 */
export function loadEditor(home: string): Editor {
  return loadWeb(home).editor ?? "system";
}

/** 读出侧栏收没收起, 没存过是展开 */
export function loadSidebarCollapsed(home: string): boolean {
  return loadWeb(home).sidebarCollapsed ?? false;
}

/** 存下侧栏收没收起, 展开时去掉这一项 */
export function saveSidebarCollapsed(home: string, collapsed: boolean): void {
  changeWeb(home, { sidebarCollapsed: collapsed || undefined });
}

/** 右边一栏默认占两栏的百分之几 */
const HALF = 50;

/** 读出列表右边的预览占两栏的百分之几, 没存过是一半 */
export function loadPreviewWidth(home: string): number {
  return loadWeb(home).previewWidth ?? HALF;
}

/** 存下列表右边的预览占两栏的百分之几, 正好一半时去掉这一项 */
export function savePreviewWidth(home: string, width: number): void {
  changeWeb(home, { previewWidth: width === HALF ? undefined : width });
}

/** 读出收件箱右边一栏占两栏的百分之几, 没存过是一半 */
export function loadInboxWidth(home: string): number {
  return loadWeb(home).inboxWidth ?? HALF;
}

/** 存下收件箱右边一栏占两栏的百分之几, 正好一半时去掉这一项 */
export function saveInboxWidth(home: string, width: number): void {
  changeWeb(home, { inboxWidth: width === HALF ? undefined : width });
}

/** 读出一个项目的 web.json, 还没有就是空的 */
export function loadProjectWeb(home: string, id: string): ProjectWeb {
  const file = cairnDataPaths(home, id).web;
  return existsSync(file) ? readProjectWeb(file) : {};
}

/** 修改一个项目的 web.json, 没给的项留着, 给 undefined 的去掉 */
export function changeProjectWeb(home: string, id: string, change: ProjectWeb): void {
  const web = loadProjectWeb(home, id);
  const paths = cairnDataPaths(home, id);
  mkdirSync(paths.dir, { recursive: true });
  writeProjectWeb(paths.web, { ...web, ...change });
}
