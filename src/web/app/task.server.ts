import type { TaskState } from "#core/domain/task.ts";
import type { Ctx } from "#core/services/context.ts";
import { listDependents, listRelated } from "#core/services/related.ts";
import {
  assignTask,
  commitBackTask,
  dropTask,
  finishTaskDirectly,
  finishTaskWithoutImplementation,
  prepareBackTask,
  removeTask,
  startTask,
  type TaskMove,
  type TaskView,
  taskAccess,
  taskDetail,
  verifyTask,
} from "#core/services/tasks.ts";
import { type Changed, type Done, runIfUnchanged, type Seen } from "#core/services/unchanged.ts";
import { linkedFiles, listMaterials } from "./load.server.ts";
import type { TaskRequest } from "./task-request.ts";

// 读出一个 Task 要显示的内容; 在 Task 页上做一步操作: 调对应的用例

/** 读出一个 Task 显示在哪都要的内容, detail 是它的详情 */
export function taskContent(ctx: Ctx, detail: TaskView) {
  const { row, task, card } = detail;
  return {
    id: row.id,
    state: row.state,
    flag: detail.flag,
    assignment: detail.assignment,
    worktree: detail.worktree,
    card: card.id,
    version: card.versionId && card.version ? { id: card.versionId, label: card.version } : null,
    title: task.title,
    description: task.description ?? "",
    handoff: { path: detail.handoffPath, missing: detail.handoffMissing },
    implementation: { path: detail.implementationPath, missing: detail.implementationMissing },
    materials: listMaterials(task.materials ?? []),
    verification: task.verification ?? [],
    files: linkedFiles({ items: task.verification }),
    blockedBy: listRelated(ctx, row.id, "blockedBy"),
    dependents: listDependents(ctx, row.id),
    links: listRelated(ctx, row.id, "links"),
    access: taskAccess(row),
  };
}

/** 把 Task 退回到 to */
function backTo(ctx: Ctx, id: string, to: TaskState, reason: string): TaskMove {
  return commitBackTask(ctx, prepareBackTask(ctx, id, to).row, to, reason.trim()).move;
}

/** 执行一次提交, id 是 Task 编号 */
export function applyTaskRequest(
  ctx: Ctx,
  id: string,
  request: TaskRequest,
): Done<unknown> | Changed<Seen> {
  switch (request.what) {
    case "start":
      return runIfUnchanged(ctx, "task", id, request.seen, () => startTask(ctx, id));
    case "verify":
      return runIfUnchanged(ctx, "task", id, request.seen, () => verifyTask(ctx, id).move);
    case "check": {
      const { seen, result } = request;
      return runIfUnchanged(ctx, "task", id, seen, () => {
        // 标记整个换掉, 工作区要带上, 核完还要照它合回
        const { worktree } = taskDetail(ctx, id).row;
        return assignTask(ctx, id, { assignee: "user", result, worktree });
      });
    }
    case "finish": {
      const conclusion = request.conclusion.trim();
      return runIfUnchanged(ctx, "task", id, request.seen, () =>
        finishTaskWithoutImplementation(ctx, id, conclusion),
      );
    }
    case "finishDirectly": {
      const conclusion = request.conclusion.trim();
      return runIfUnchanged(ctx, "task", id, request.seen, () =>
        finishTaskDirectly(ctx, id, conclusion),
      );
    }
    case "back":
      return runIfUnchanged(ctx, "task", id, request.seen, () =>
        backTo(ctx, id, "doing", request.reason),
      );
    case "revert":
      return runIfUnchanged(ctx, "task", id, request.seen, () =>
        backTo(ctx, id, "todo", request.reason),
      );
    case "drop": {
      const reason = request.reason.trim();
      return runIfUnchanged(ctx, "task", id, request.seen, () => dropTask(ctx, id, reason).move);
    }
    case "remove":
      return runIfUnchanged(ctx, "task", id, request.seen, () => removeTask(ctx, id));
  }
}
