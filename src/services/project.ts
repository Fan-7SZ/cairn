import {
  applyMaterialChange,
  type MaterialChange,
  type MaterialList,
} from "../domain/materials.ts";
import { cairnPaths } from "../store/paths.ts";
import {
  type Project,
  type ProjectEdit,
  readProject,
  writeProject,
} from "../store/schemas/project.ts";
import type { Ctx, EditTarget } from "./context.ts";

// 项目描述的用例: 读和改 project.json

/** 读出项目描述 */
export function projectInfo({ root }: Pick<Ctx, "root">): Project {
  return readProject(cairnPaths(root).project);
}

/** 修改 project.json, 返回写回后的内容 */
function rewriteProject({ root }: Ctx, fn: (project: Project) => Project): Project {
  const file = cairnPaths(root).project;
  writeProject(file, fn(readProject(file)));
  return readProject(file);
}

/** 描述项目要改的标题和描述 */
export type ProjectChange = { title?: string; description?: string };

/** 修改项目的标题和描述 */
export function setProject(ctx: Ctx, change: ProjectChange): Project {
  return rewriteProject(ctx, (project) => ({
    ...project,
    ...(change.title !== undefined ? { title: change.title } : {}),
    ...(change.description !== undefined ? { description: change.description } : {}),
  }));
}

/** 修改产品层文档列表 */
export function changeMaterials(ctx: Ctx, change: MaterialChange): MaterialList {
  const { materials } = rewriteProject(ctx, (project) => ({
    ...project,
    materials: applyMaterialChange(project.materials, change),
  }));
  return { items: materials };
}

// ---------- project edit ----------

/** 检查项目能不能编辑, 不能就抛错 */
export function prepareEditProject({ root }: Ctx): EditTarget<ProjectEdit> {
  const jsonPath = cairnPaths(root).project;
  const { id, ...data } = readProject(jsonPath);
  return { id, data, jsonPath };
}

/** 把编辑后的内容写回 project.json */
export function commitEditProject({ root }: Ctx, edit: ProjectEdit): string {
  const jsonPath = cairnPaths(root).project;
  const { id } = readProject(jsonPath);
  writeProject(jsonPath, { id, ...edit, materials: edit.materials ?? [] });
  return jsonPath;
}
