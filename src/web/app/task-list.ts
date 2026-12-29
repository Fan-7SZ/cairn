import { type TaskState, taskStateName } from "#core/domain/task.ts";
import type { TaskListRow } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import type { ListField, ListShape } from "./list-view.ts";
import { versionField, versionRank } from "./version-field.ts";

// Task 页能怎么排、怎么筛

/** 描述 Task 页读到的数据 */
export type TasksData = {
  rows: TaskListRow[];
  /** 聚焦的版本, 从新到旧 */
  focused: string[];
};

/** 描述按状态分的组, 待开始的分成能开始的 todo 和开始不了的 blocked */
type StateGroup = TaskState | "blocked";

/** 返回 Task 在哪一组 */
function stateGroupOf({ state, startGaps }: TaskListRow): StateGroup {
  if (startGaps === undefined) return state;
  return startGaps.blockedBy.length > 0 || startGaps.cardNotDeveloping ? "blocked" : "todo";
}

/** 生成「状态」这一项 */
function stateField(): ListField<TaskListRow> {
  return {
    key: "state",
    name: t("web.property.state"),
    choices: [
      { value: "verifying", label: taskStateName("verifying") },
      { value: "doing", label: taskStateName("doing") },
      { value: "todo", label: t("web.lists.todo") },
      { value: "blocked", label: t("web.lists.blocked") },
      { value: "done", label: taskStateName("done"), ended: true },
      { value: "dropped", label: taskStateName("dropped"), ended: true },
    ] satisfies { value: StateGroup; label: string; ended?: boolean }[],
    fixed: true,
    valueFrom: stateGroupOf,
  };
}

/** 返回卡片显示的名称 */
export function cardLabel({ id, title }: TaskListRow["card"]): string {
  return `${id} ${title}`;
}

/** 生成「卡片」这一项, 按版本类型再按编号 */
function cardField(rows: TaskListRow[]): ListField<TaskListRow> {
  const cards = new Map(rows.map(({ card }) => [card.id, card]));
  return {
    key: "card",
    name: t("web.property.card"),
    choices: [...cards.values()]
      .toSorted(
        (a, b) =>
          versionRank(a.version) - versionRank(b.version) ||
          Number(a.id.slice(1)) - Number(b.id.slice(1)),
      )
      .map((card) => ({ value: card.id, label: cardLabel(card) })),
    valueFrom: ({ card }) => card.id,
  };
}

/** 生成 Task 页的排法和筛选 */
export function taskShape({ rows, focused }: TasksData): ListShape<TaskListRow> {
  const state = stateField();
  return {
    groupings: [
      { name: t("web.lists.byState"), field: state },
      { name: t("web.lists.byCard"), field: cardField(rows) },
    ],
    filters: [state, versionField(rows, focused, ({ card }) => card.version)],
    order: state,
    rankOf: ({ card }) => versionRank(card.version),
  };
}
