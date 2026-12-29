import stripAnsi from "strip-ansi";
import { describe, expect, it } from "vitest";
import { renderTaskSections } from "../src/cli/render/views/task.tsx";
import type { BoardColumn } from "../src/services/tasks.ts";
import { t } from "../src/utils/i18n.ts";

// 不是终端或认出是 agent 时 task ls 的上下排; 数据用 task ls 的样例

const sample: BoardColumn[] = [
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
        card: { id: "C5", title: "过期提醒推送", type: "story", version: "0.1.0", delayed: false },
        tasks: [
          { id: "T1", title: "推送时间计算" },
          { id: "T2", title: "点开跳转到食材详情" },
          { id: "T3", title: "通知权限被关掉时不报错" },
        ],
      },
      {
        card: { id: "C7", title: "导出购物清单", type: "story", version: null, delayed: true },
        tasks: [{ id: "T6", title: "生成 CSV 文件" }],
      },
    ],
  },
  { state: "doing", groups: [] },
  {
    state: "verifying",
    groups: [
      {
        card: {
          id: "C2",
          title: "扫码录入时条形码识别不到",
          type: "bug",
          version: "0.1.0",
          delayed: false,
        },
        tasks: [{ id: "T4", title: "灯光暗的时候的补偿曝光" }],
      },
    ],
  },
];

const RULE = "─".repeat(80);

describe("renderTaskSections", () => {
  it("puts each state in its own section, one under another, tasks under their card and a dash for an empty state", () => {
    expect(stripAnsi(renderTaskSections(sample)).split("\n")).toEqual([
      t("task.state.todo"),
      RULE,
      `C3 菜谱列表滚动卡顿  ${t("card.type.debt")}   0.1.0`,
      "│  T5 列表虚拟化",
      "",
      `C5 过期提醒推送  ${t("card.type.story")}   0.1.0`,
      "│  T1 推送时间计算",
      "│  T2 点开跳转到食材详情",
      "│  T3 通知权限被关掉时不报错",
      "",
      `C7 导出购物清单  ${t("card.type.story")}   ${t("task.board.delayed")}`,
      "│  T6 生成 CSV 文件",
      "",
      t("task.state.doing"),
      RULE,
      "—",
      "",
      t("task.state.verifying"),
      RULE,
      `C2 扫码录入时条形码识别不到  ${t("card.type.bug")}   0.1.0`,
      "│  T4 灯光暗的时候的补偿曝光",
    ]);
  });

  it("draws a single section when there is one state (-s)", () => {
    expect(stripAnsi(renderTaskSections([sample[2]])).split("\n")).toEqual([
      t("task.state.verifying"),
      RULE,
      `C2 扫码录入时条形码识别不到  ${t("card.type.bug")}   0.1.0`,
      "│  T4 灯光暗的时候的补偿曝光",
    ]);
    expect(stripAnsi(renderTaskSections([sample[1], sample[2]])).split("\n")).toEqual([
      t("task.state.doing"),
      RULE,
      "—",
      "",
      t("task.state.verifying"),
      RULE,
      `C2 扫码录入时条形码识别不到  ${t("card.type.bug")}   0.1.0`,
      "│  T4 灯光暗的时候的补偿曝光",
    ]);
  });

  it("keeps a card title longer than 80 cols whole and a long task title on one line", () => {
    const cardTitle = `很长的卡片标题${"长".repeat(60)}结尾`;
    const taskTitle = `fix the push scheduler so that it fires at eight ${"x".repeat(80)} end`;
    const long: BoardColumn[] = [
      {
        state: "todo",
        groups: [
          {
            card: { id: "C12", title: cardTitle, type: "story", version: "0.2.0", delayed: false },
            tasks: [{ id: "T30", title: taskTitle }],
          },
        ],
      },
    ];
    expect(stripAnsi(renderTaskSections(long)).split("\n")).toEqual([
      t("task.state.todo"),
      RULE,
      `C12 ${cardTitle}  ${t("card.type.story")}   0.2.0`,
      `│  T30 ${taskTitle}`,
    ]);
  });

  // 上下排时标签也跟在标题后面, 标题再长也不折行
  it("puts the labels of assigned tasks after the title, also after a title longer than the rule", () => {
    const taskTitle = `很长的 Task 标题${"长".repeat(60)}结尾`;
    const assigned: BoardColumn[] = [
      {
        state: "doing",
        groups: [
          {
            card: {
              id: "C5",
              title: "过期提醒推送",
              type: "story",
              version: "0.1.0",
              delayed: false,
            },
            tasks: [
              {
                id: "T1",
                title: "推送时间计算",
                assignment: { assignee: "agent", result: null, worktree: null },
              },
              { id: "T2", title: "点开跳转到食材详情" },
              {
                id: "T3",
                title: "通知权限被关掉时不报错",
                assignment: { assignee: "subagent", result: null, worktree: "/Users/me/wt/t3" },
              },
              {
                id: "T4",
                title: taskTitle,
                assignment: { assignee: "agent", result: null, worktree: "/Users/me/wt/t4" },
              },
            ],
          },
        ],
      },
    ];
    expect(stripAnsi(renderTaskSections(assigned)).split("\n")).toEqual([
      t("task.state.doing"),
      RULE,
      `C5 过期提醒推送  ${t("card.type.story")}   0.1.0`,
      `│  T1 推送时间计算  ${t("common.assignee.agent")}`,
      "│  T2 点开跳转到食材详情",
      `│  T3 通知权限被关掉时不报错  ${t("common.assignee.subagent")}   ${t("task.board.worktree")}`,
      `│  T4 ${taskTitle}  ${t("common.assignee.agent")}   ${t("task.board.worktree")}`,
    ]);
  });

  // 验证中标成 user 的
  it("puts Needs Manual Action after the title of a verifying task the user has to act on", () => {
    const waiting: BoardColumn[] = [
      {
        state: "verifying",
        groups: [
          {
            card: { id: "C2", title: "扫码录入", type: "bug", version: "0.1.0", delayed: false },
            tasks: [
              {
                id: "T4",
                title: "灯光暗的时候的补偿曝光",
                assignment: { assignee: "user", result: null, worktree: null },
              },
              { id: "T5", title: "点开跳转到食材详情" },
              {
                id: "T6",
                title: "推送时间计算",
                assignment: { assignee: "user", result: "passed", worktree: null },
              },
              {
                id: "T7",
                title: "推送时间计算",
                assignment: { assignee: "user", result: "failed", worktree: null },
              },
            ],
          },
        ],
      },
    ];
    expect(stripAnsi(renderTaskSections(waiting)).split("\n")).toEqual([
      t("task.state.verifying"),
      RULE,
      `C2 扫码录入  ${t("card.type.bug")}   0.1.0`,
      `│  T4 灯光暗的时候的补偿曝光  ${t("common.assignee.user")}`,
      "│  T5 点开跳转到食材详情",
      `│  T6 推送时间计算  ${t("common.assignee.passed")}`,
      `│  T7 推送时间计算  ${t("common.assignee.failed")}`,
    ]);
  });

  it("prints No tasks when every state is empty", () => {
    const empty: BoardColumn[] = sample.map((c) => ({ state: c.state, groups: [] }));
    expect(renderTaskSections(empty)).toBe(t("task.board.empty"));
    expect(renderTaskSections([{ state: "done", groups: [] }])).toBe(t("task.board.empty"));
  });
});
