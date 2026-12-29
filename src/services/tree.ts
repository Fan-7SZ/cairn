import { existsSync } from "node:fs";
import type { CardType } from "../domain/card.ts";
import { fileName, isUrl, urlHost } from "../domain/links.ts";
import type { Material } from "../domain/materials.ts";
import { versionLabel } from "../domain/version.ts";
import { cardDetail } from "./cards.ts";
import type { Ctx } from "./context.ts";
import { listEpicSummaries } from "./epics.ts";
import { projectInfo } from "./project.ts";
import { taskDetail } from "./tasks.ts";
import { getVersion, listVersionSummaries } from "./versions.ts";

// 网页侧栏的树: 一张卡, 或者整个项目

/** 描述一份本地文件和它在不在 */
export type TreeFile = { path: string; missing: boolean };

/** 描述树里的一项资料 */
export type TreeMaterial =
  | ({ kind: "file"; name: string } & TreeFile)
  | { kind: "link"; name: string; url: string };

/** 描述一张卡的树, openTask 是正打开的 Task */
export type CardTree = {
  kind: "card";
  id: string;
  type: CardType | null;
  title: string;
  materials: TreeMaterial[];
  tasks: { id: string; title: string | null }[];
  openTask?: { id: string; handoff: TreeFile; implementation: TreeFile };
};

/** 描述项目的树, openVersion 是正打开的版本 */
export type ProjectTree = {
  kind: "project";
  unreleased: { id: string; label: string }[];
  released: { id: string; label: string }[];
  epics: { id: string; name: string }[];
  materials: TreeMaterial[];
  openVersion?: string;
};

/** 转换一项资料: 本地文件写文件名, 链接写描述, 没有描述写域名 */
function treeMaterial({ source, description }: Material): TreeMaterial {
  if (isUrl(source)) {
    return { kind: "link", name: description ?? urlHost(source), url: source };
  }
  return { kind: "file", name: fileName(source), path: source, missing: !existsSync(source) };
}

/** 读出一张卡的树 */
export function cardTree(ctx: Ctx, id: string): CardTree {
  const { row, card, tasks, titleOf } = cardDetail(ctx, id);
  return {
    kind: "card",
    id: row.id,
    type: row.type,
    title: card.title,
    materials: (card.materials ?? []).map(treeMaterial),
    tasks: tasks.map((task) => ({ id: task.id, title: titleOf(task.id) })),
  };
}

/** 读出一个 Task 所在卡片的树, 带上它的交接单和实施文档 */
export function taskTree(ctx: Ctx, id: string): CardTree {
  const task = taskDetail(ctx, id);
  return {
    ...cardTree(ctx, task.row.card_id),
    openTask: {
      id: task.row.id,
      handoff: { path: task.handoffPath, missing: task.handoffMissing },
      implementation: { path: task.implementationPath, missing: task.implementationMissing },
    },
  };
}

/** 读出项目的树, 给了 version 就标出正打开的是它 */
export function projectTree(ctx: Ctx, version?: string): ProjectTree {
  const listed = (which: "unreleased" | "released") =>
    listVersionSummaries(ctx, which).map(({ row }) => ({ id: row.id, label: versionLabel(row) }));
  return {
    kind: "project",
    unreleased: listed("unreleased"),
    released: listed("released"),
    epics: listEpicSummaries(ctx).map(({ id, name }) => ({ id, name })),
    materials: projectInfo(ctx).materials.map(treeMaterial),
    ...(version !== undefined && { openVersion: getVersion(ctx, version).id }),
  };
}
