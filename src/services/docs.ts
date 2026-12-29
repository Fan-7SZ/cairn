import type { Material } from "../domain/materials.ts";
import { versionLabel } from "../domain/version.ts";
import { getRowById } from "../store/db/cards.ts";
import { getTaskById } from "../store/db/tasks.ts";
import { cardPaths, taskPaths, versionPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { readTask } from "../store/schemas/task.ts";
import { readVersion } from "../store/schemas/version.ts";
import type { Ctx } from "./context.ts";
import { projectInfo } from "./project.ts";
import { getVersion } from "./versions.ts";

// 一份文档在所属的卡片、Task、版本、项目里是什么

/** 指明一份文档属于谁 */
export type DocOwner = { kind: "card" | "task" | "version"; id: string } | { kind: "project" };

/** 列出 cairn 自己起名字的几份文档 */
export type DocRole = "handoff" | "implementation" | "changelog";

/** 描述文档页头写的几样: 所属的编号, 项目没有编号; 不是 cairn 起名字的没有 role, 资料里没写的没有 description */
export type DocInfo = { owner?: string; role?: DocRole; description?: string };

/** 取出资料里给这份文档写的描述 */
function descriptionOf(materials: Material[] | undefined, path: string): string | undefined {
  return materials?.find(({ source, description }) => source === path && description)?.description;
}

/** 查出一份文档属于谁、叫什么、资料里怎么描述它 */
export function docInfo(ctx: Ctx, owner: DocOwner, path: string): DocInfo {
  switch (owner.kind) {
    case "project":
      return { description: descriptionOf(projectInfo(ctx).materials, path) };
    case "card": {
      const { id } = getRowById(ctx.db, owner.id);
      const { materials } = readCard(cardPaths(ctx.root, id).json);
      return { owner: id, description: descriptionOf(materials, path) };
    }
    case "task": {
      const { id, card_id } = getTaskById(ctx.db, owner.id);
      const { json, handoff, implementation } = taskPaths(ctx.root, card_id, id);
      const role =
        path === handoff ? "handoff" : path === implementation ? "implementation" : undefined;
      return { owner: id, role, description: descriptionOf(readTask(json).materials, path) };
    }
    case "version": {
      const row = getVersion(ctx, owner.id);
      const { json, release } = versionPaths(ctx.root, row.id);
      const role = row.released_at !== null && path === release ? "changelog" : undefined;
      const { materials } = readVersion(json);
      return { owner: versionLabel(row), role, description: descriptionOf(materials, path) };
    }
  }
}
