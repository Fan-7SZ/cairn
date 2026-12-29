import { existsSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { type ActionFunctionArgs, data, type LoaderFunctionArgs } from "react-router";
import type { Item } from "#core/domain/items.ts";
import { isUrl, splitLinks } from "#core/domain/links.ts";
import type { Material } from "#core/domain/materials.ts";
import { explainDbError, openProjectAt, type ProjectContext } from "#core/services/context.ts";
import { listFocusVersions } from "#core/services/focus.ts";
import { hasNewCards } from "#core/services/inbox.ts";
import { countAttention } from "#core/services/overview.ts";
import { cardTree, projectTree, taskTree } from "#core/services/tree.ts";
import { findRecentProject } from "#core/services/web.ts";
import { sidebarCounts } from "#core/services/web-lists.ts";
import { NotFoundError } from "#core/store/db/ids.ts";
import { JsonFileError } from "#core/store/json.ts";
import type { SidebarData } from "./components/app-sidebar.tsx";
import type { ListedMaterial } from "./components/material-list.tsx";
import { codePath } from "./doc-links.ts";
import { previewedId } from "./list-view.ts";
import type { LoadedTree, PageError } from "./page-error.ts";

// loader、action 共用: 打开网址里的项目, 把报错转成错误页认得的几种

/** 生成给错误页的错误; 普通 Error 的内容到不了浏览器, data() 的可以 */
export function pageError(error: PageError, status: number) {
  return data(error, { status });
}

/** 按种类转换读数据时抛出的错 */
function pageErrorFrom(error: Error) {
  switch (true) {
    case error instanceof JsonFileError:
      return pageError({ kind: "invalidFile", file: error.file, problems: error.details }, 500);
    case error instanceof NotFoundError:
      return pageError({ kind: "notFound", id: error.id }, 404);
    default:
      return pageError({ kind: "unexpected", message: error.message }, 500);
  }
}

/** 执行 run, 抛出的错转成错误页认得的几种 */
export async function withPageErrors<T>(run: () => T | Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    // data()、重定向不是 Error, 原样放过
    throw error instanceof Error ? pageErrorFrom(error) : error;
  }
}

type Args = LoaderFunctionArgs | ActionFunctionArgs;

/** 按网址里的编号找到项目文件夹, 交给 run; 不开库 */
export function withProjectRoot<T>(
  { params }: Args,
  run: (root: string) => T | Promise<T>,
): Promise<T> {
  return withPageErrors(async () => {
    const project = findRecentProject(homedir(), params.project ?? "");
    if (project === undefined) throw pageError({ kind: "projectNotFound" }, 404);
    const { path, missing } = project;
    if (missing) throw pageError({ kind: "projectNotFound", path }, 404);
    try {
      return await run(path);
    } catch (error) {
      throw explainDbError(error, path);
    }
  });
}

/** 打开网址里的项目交给 run, 用完关库 */
export function withProject<T>(
  args: Args,
  run: (project: ProjectContext) => T | Promise<T>,
): Promise<T> {
  return withProjectRoot(args, async (root) => {
    using project = openProjectAt(root, homedir());
    return await run(project);
  });
}

/** 用 read 读出网址里写的要预览的那一条, 没写、没有这个编号都是没有预览 */
export function loadPreview<T>({ request }: Args, read: (id: string) => T): T | undefined {
  const id = previewedId(new URL(request.url).searchParams);
  if (id === undefined) return undefined;
  try {
    return read(id);
  } catch (error) {
    if (error instanceof NotFoundError) return undefined;
    throw error;
  }
}

/** 给每项资料标上本地文件在不在 */
export function listMaterials(materials: Material[]): ListedMaterial[] {
  return materials.map((material) => ({
    ...material,
    missing: !isUrl(material.source) && !existsSync(material.source),
  }));
}

/** 取出一条内容里写的绝对路径 */
function itemPaths(item: Item): string[] {
  const parts = splitLinks(typeof item === "string" ? item : item.text);
  return parts.flatMap((part) => (part.kind === "path" ? [part.path] : []));
}

/** 取出一份 md 里可能是行内代码的绝对路径 */
function markdownPaths(md: string): string[] {
  // 不管反引号怎么配对, 每两个之间都试一遍: 多取的画不成链接, 漏了的点不了
  return md.split("`").flatMap((code) => codePath(code.trim()) ?? []);
}

/** 列出一页的条目和 md 里写到的绝对路径中, 真有的文件 */
export function linkedFiles({ items = [], md = "" }: { items?: Item[]; md?: string }): string[] {
  const paths = new Set([...items.flatMap(itemPaths), ...markdownPaths(md)]);
  // 太长、没权限的路径 statSync 会抛错, 先用 existsSync 挡掉
  return [...paths].filter((path) => existsSync(path) && statSync(path).isFile());
}

/** 按网址里的编号读出侧栏的树; 读不出来时不抛错, 右边的内容照常 */
export function loadTree(
  project: ProjectContext,
  { card, task, version }: Args["params"],
): LoadedTree {
  try {
    if (task !== undefined) return taskTree(project, task);
    if (card !== undefined) return cardTree(project, card);
    return projectTree(project, version);
  } catch (error) {
    return { kind: "error", error: pageErrorFrom(error as Error).data };
  }
}

/** 查侧栏上的圆点、数字和聚焦的版本; 查不出来就不写, 侧栏照常 */
export function loadSidebar(root: string): SidebarData | undefined {
  try {
    using project = openProjectAt(root, homedir());
    return {
      hasNewCards: hasNewCards(project),
      counts: { attention: countAttention(project), ...sidebarCounts(project) },
      versions: listFocusVersions(project),
    };
  } catch {
    return undefined;
  }
}
