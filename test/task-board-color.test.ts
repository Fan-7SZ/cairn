import { describe, expect, it, vi } from "vitest";
import { renderTaskBoard, renderTaskSections } from "../src/cli/render/views/task.tsx";
import type { BoardColumn } from "../src/services/tasks.ts";
import { t } from "../src/utils/i18n.ts";

// 看板卡片行的徽章颜色; 上了色 Ink 不再删徽章后面的空格, 所以和剥掉颜色比的 task-board.test.ts 分开放
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 config-board.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const inverse = (s: string) => `\x1b[7m${s}\x1b[27m`;

describe("renderTaskBoard colors", () => {
  // 推迟出版本的卡片, Delayed 和版本徽章一样反色, 紧跟在类型徽章后面
  it("draws Delayed inverse in the version badge's place", () => {
    const todo: BoardColumn[] = [
      {
        state: "todo",
        groups: [
          {
            card: {
              id: "C3",
              title: "菜谱列表滚动卡顿",
              type: "debt",
              version: "0.1.0",
              delayed: false,
            },
            tasks: [{ id: "T5", title: "列表虚拟化" }],
          },
          {
            card: { id: "C7", title: "导出购物清单", type: "story", version: null, delayed: true },
            tasks: [{ id: "T6", title: "生成 CSV 文件" }],
          },
        ],
      },
    ];
    const lines = renderTaskBoard(todo, 80).split("\n");
    expect(lines[2]).toBe(
      `\x1b[34mC3\x1b[39m 菜谱列表滚动卡顿 ${inverse(` ${t("card.type.debt")} `)} ${inverse(" 0.1.0 ")}`,
    );
    expect(lines[5]).toBe(
      `\x1b[34mC7\x1b[39m 导出购物清单 ${inverse(` ${t("card.type.story")} `)} ${inverse(` ${t("task.board.delayed")} `)}`,
    );
  });

  // 实施方标签和卡片行的徽章一样反色, 一个标签一段
  it("draws the labels of an assigned task inverse", () => {
    const lines = renderTaskBoard(
      [
        {
          state: "doing",
          groups: [
            {
              card: {
                id: "C7",
                title: "导出购物清单",
                type: "story",
                version: null,
                delayed: false,
              },
              tasks: [
                {
                  id: "T6",
                  title: "生成 CSV 文件",
                  assignment: { assignee: "subagent", result: null, worktree: "/Users/me/wt/t6" },
                },
              ],
            },
          ],
        },
      ],
      80,
    ).split("\n");
    expect(lines[3]).toBe(
      `\x1b[2m│\x1b[22m  \x1b[34mT6\x1b[39m 生成 CSV 文件 ${inverse(` ${t("common.assignee.subagent")} `)} ${inverse(` ${t("task.board.worktree")} `)}`,
    );
  });
});

describe("renderTaskSections colors", () => {
  // 段头和看板的表头一样: 状态名加粗, 横线不暗色
  it("draws the state name bold and the rule plain", () => {
    const lines = renderTaskSections([
      { state: "todo", groups: [] },
      {
        state: "doing",
        groups: [
          {
            card: { id: "C7", title: "导出购物清单", type: "story", version: null, delayed: true },
            tasks: [{ id: "T6", title: "生成 CSV 文件" }],
          },
        ],
      },
    ]).split("\n");
    expect(lines.slice(0, 2)).toEqual([`\x1b[1m${t("task.state.todo")}\x1b[22m`, "─".repeat(80)]);
    expect(lines.slice(4, 6)).toEqual([`\x1b[1m${t("task.state.doing")}\x1b[22m`, "─".repeat(80)]);
  });
});
