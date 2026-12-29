import { rmSync } from "node:fs";
import { addBlock, listOpenBlocked, removeBlock } from "../store/db/blocks.ts";
import type { Db } from "../store/db/db.ts";
import { normalizeId } from "../store/db/ids.ts";
import { addLink, getObjectId, removeLink } from "../store/db/links.ts";
import { t } from "../utils/i18n.ts";

// 卡片和 Task 共用的依赖和关联

/** 列出报错里的对象名 */
export type ObjectLabel = "Card" | "Task";

/** 返回对象名在输出语言里的说法 */
export function objectName(label: ObjectLabel): string {
  switch (label) {
    case "Card":
      return t("common.object.card");
    case "Task":
      return t("common.object.task");
  }
}

/** 加一条依赖, 返回挡它的编号 */
export function addBlocker(db: Db, label: ObjectLabel, id: string, by: string): string {
  const blocker = getObjectId(db, by);
  if (blocker === id) {
    throw new Error(t("common.relations.blockSelf", { object: objectName(label), id }));
  }
  addBlock(db, id, blocker);
  return blocker;
}

/** 描述废弃或删除一个对象后不再被它挡的 */
export type Released = { by: string; ids: string[] };

/** 列出这些对象各自挡着的、没结束的 */
export function releasedBy(db: Db, ids: string[]): Released[] {
  return ids.map((by) => ({ by, ids: listOpenBlocked(db, by) })).filter((r) => r.ids.length > 0);
}

/** 删掉一条依赖, 返回挡它的编号 */
export function removeBlocker(db: Db, id: string, by: string): string {
  const blocker = normalizeId(by);
  removeBlock(db, id, blocker);
  return blocker;
}

/** 加一条关联, 返回记下的目标 */
export function addLinkTarget(db: Db, id: string, target: string): string {
  const t = getObjectId(db, target);
  addLink(db, id, t);
  return t;
}

/** 删掉一条关联, 返回规范化后的目标 */
export function removeLinkTarget(db: Db, id: string, target: string): string {
  const t = normalizeId(target);
  removeLink(db, id, t);
  return t;
}

/** 描述新建时要加的依赖和关联 */
export type RelationInput = { link: string[]; blockedBy: string[] };

/** 描述新建时加上了的依赖和关联 */
export type AddedRelations = { blockedBy: string[]; links: string[] };

/** 新建对象, 并加上依赖和关联 */
export function createWithRelations(
  db: Db,
  label: ObjectLabel,
  input: RelationInput,
  create: () => string,
  dirOf: (id: string) => string,
): { id: string; relations: AddedRelations } {
  const relations: AddedRelations = { blockedBy: [], links: [] };
  let created: string | undefined;
  try {
    const id = db
      .transaction(() => {
        created = create();
        for (const by of input.blockedBy)
          relations.blockedBy.push(addBlocker(db, label, created, by));
        for (const target of input.link) relations.links.push(addLinkTarget(db, created, target));
        return created;
      })
      .immediate();
    return { id, relations };
  } catch (error) {
    if (created !== undefined) rmSync(dirOf(created), { recursive: true, force: true });
    throw error;
  }
}
