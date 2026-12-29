import { findCard } from "./db/cards.ts";
import type { Db } from "./db/db.ts";
import { findTask } from "./db/tasks.ts";
import { cardPaths, taskPaths } from "./paths.ts";
import { readCard } from "./schemas/card.ts";
import { readTask } from "./schemas/task.ts";

/** 按编号查卡片或 Task 的标题, 找不到返回 null */
export function findTitle(db: Db, root: string, id: string): string | null {
  if (/^C\d+$/.test(id)) {
    return findCard(db, id) === undefined ? null : readCard(cardPaths(root, id).json).title;
  }
  if (/^T\d+$/.test(id)) {
    const task = findTask(db, id);
    return task === undefined ? null : readTask(taskPaths(root, task.card_id, id).json).title;
  }
  return null;
}
