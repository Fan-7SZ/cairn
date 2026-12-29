import type { Assignee, CheckResult } from "../../domain/assignee.ts";
import type { TaskAssignment, TaskState } from "../../domain/task.ts";
import { t } from "../../utils/i18n.ts";
import { now } from "../../utils/time.ts";
import type { Db } from "./db.ts";
import { NotFoundError, normalizeId } from "./ids.ts";

// tasks 表的查询和改动

/** 描述 tasks 表的一行 */
export type TaskRow = {
  id: string;
  card_id: string;
  state: TaskState;
  locked: 0 | 1;
  created_at: string;
  updated_at: string;
  assignee: Assignee | null;
  worktree: string | null;
  check_result: CheckResult | null;
};

/** 描述 listTasks 的筛选条件 */
export type TaskFilter = {
  cardId?: string;
  state?: TaskState | readonly TaskState[];
};

/** 按条件列出 Task */
export function listTasks(db: Db, filter: TaskFilter = {}): TaskRow[] {
  const clauses: string[] = [];
  const params: string[] = [];
  if (filter.cardId !== undefined) {
    clauses.push("card_id = ?");
    params.push(filter.cardId);
  }
  if (filter.state !== undefined) {
    const states = typeof filter.state === "string" ? [filter.state] : filter.state;
    if (states.length === 0) return [];
    clauses.push(`state IN (${states.map(() => "?").join(", ")})`);
    params.push(...states);
  }
  const where = clauses.length === 0 ? "" : `WHERE ${clauses.join(" AND ")}`;
  return db
    .prepare(`SELECT * FROM tasks ${where} ORDER BY CAST(substr(id, 2) AS INTEGER)`)
    .all(...params) as TaskRow[];
}

/** 按编号找 Task, 找不到返回 undefined */
export function findTask(db: Db, taskId: string): TaskRow | undefined {
  return db.prepare("SELECT * FROM tasks WHERE id = ?").get(normalizeId(taskId)) as
    | TaskRow
    | undefined;
}

/** 按编号取 Task, 找不到就抛错 */
export function getTaskById(db: Db, taskId: string): TaskRow {
  const id = normalizeId(taskId);
  const row = findTask(db, id);
  if (row === undefined) {
    throw new NotFoundError(id, t("common.store.taskNotFound", { id }));
  }
  return row;
}

/** 修改 Task 的状态, 没改到就抛错 */
export function updateTaskState(db: Db, taskId: string, state: TaskState): void {
  const { changes } = db
    .prepare("UPDATE tasks SET state = ?, updated_at = ? WHERE id = ?")
    .run(state, now(), taskId);
  if (changes === 0) {
    throw new Error(t("common.store.taskNotUpdated", { id: taskId }));
  }
}

/** 修改 Task 上谁在做的标记, 给 null 就清掉, 没改到就抛错 */
export function updateTaskAssignment(
  db: Db,
  taskId: string,
  assignment: TaskAssignment | null,
): void {
  const { changes } = db
    .prepare(
      "UPDATE tasks SET assignee = ?, check_result = ?, worktree = ?, updated_at = ? WHERE id = ?",
    )
    .run(
      assignment?.assignee ?? null,
      assignment?.result ?? null,
      assignment?.worktree ?? null,
      now(),
      taskId,
    );
  if (changes === 0) {
    throw new Error(t("common.store.taskNotUpdated", { id: taskId }));
  }
}

/** 清掉卡片下 Task 上 agent、子 agent 在做的标记, 人标的和 worktree 的路径留着 */
export function clearAgentAssignments(db: Db, cardId: string): void {
  db.prepare(
    "UPDATE tasks SET assignee = NULL, updated_at = ? WHERE card_id = ? AND assignee IN ('agent', 'subagent')",
  ).run(now(), cardId);
}

/** 删掉一个 Task 在库里的全部记录 */
export function rmTask(db: Db, taskId: string): void {
  db.prepare("DELETE FROM flags WHERE object_id = ?").run(taskId);
  db.prepare("DELETE FROM links WHERE object_id = ? OR target = ?").run(taskId, taskId);
  db.prepare("DELETE FROM blocks WHERE blocked_id = ? OR blocker_id = ?").run(taskId, taskId);
  db.prepare("DELETE FROM history WHERE kind = 'task' AND object_id = ?").run(taskId);
  db.prepare("DELETE FROM tasks WHERE id = ?").run(taskId);
}
