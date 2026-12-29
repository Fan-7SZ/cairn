import stringWidth from "string-width";
import stripAnsi from "strip-ansi";
import { afterEach, describe, expect, it } from "vitest";
import { renderTaskBoard } from "../src/cli/render/views/task.tsx";
import type { BoardColumn } from "../src/services/tasks.ts";
import { initI18n, t } from "../src/utils/i18n.ts";

const columns: BoardColumn[] = [
  {
    state: "todo",
    groups: [
      {
        card: { id: "C5", title: "过期提醒推送", type: "story", version: "0.1.0", delayed: false },
        tasks: [{ id: "T2", title: "点开跳转到食材详情" }],
      },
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
    ],
  },
  {
    state: "doing",
    groups: [
      {
        card: { id: "C5", title: "过期提醒推送", type: "story", version: "0.1.0", delayed: false },
        tasks: [{ id: "T1", title: "推送时间计算" }],
      },
    ],
  },
  {
    state: "verifying",
    groups: [
      {
        card: {
          id: "C2",
          title: "扫码录入时条形码识别不到",
          type: "bug",
          version: null,
          delayed: false,
        },
        tasks: [{ id: "T4", title: "灯光暗的时候的补偿曝光" }],
      },
    ],
  },
];

/** 一行里分隔竖线所在的格 (按显示宽度数) */
function bars(line: string): number[] {
  const out: number[] = [];
  let x = 0;
  for (const ch of line) {
    if (ch === "│") out.push(x);
    x += stringWidth(ch);
  }
  return out;
}

/** 最宽一行的显示宽度 */
const widest = (lines: string[]) => Math.max(...lines.map((line) => stringWidth(line)));

describe("renderTaskBoard", () => {
  it("keeps every column 38 cells wide below 120 cols: the board at 120, five columns 202 cells", () => {
    const at120 = stripAnsi(renderTaskBoard(columns, 120));
    for (const width of [20, 80]) {
      const lines = stripAnsi(renderTaskBoard(columns, width)).split("\n");
      expect(lines.join("\n")).toBe(at120);
      expect(lines[0]).toBe(`${"Todo".padEnd(38)} │ ${"Doing".padEnd(38)} │ Verifying`);
      expect(lines[1]).toBe(`${"─".repeat(39)}┼${"─".repeat(40)}┼${"─".repeat(39)}`);
      // 表头和每一行的两根分隔竖线都在第 39、80 格, 空格子也画
      for (const line of [lines[0], ...lines.slice(2)]) {
        expect(bars(line)).toEqual(expect.arrayContaining([39, 80]));
      }
      expect(widest(lines)).toBe(120);
    }
    const five: BoardColumn[] = [
      ...columns,
      {
        state: "done",
        groups: [
          {
            card: {
              id: "C9",
              title: "导出购物清单",
              type: "story",
              version: "0.1.0",
              delayed: false,
            },
            tasks: [{ id: "T7", title: "生成 CSV 文件" }],
          },
        ],
      },
      { state: "dropped", groups: [] },
    ];
    const lines = stripAnsi(renderTaskBoard(five, 80)).split("\n");
    expect(lines[0]).toBe(
      ["Todo", "Doing", "Verifying", "Done"].map((name) => `${name.padEnd(38)} │ `).join("") +
        "Dropped",
    );
    expect(lines[1]).toBe(
      ["─".repeat(39), "─".repeat(40), "─".repeat(40), "─".repeat(40), "─".repeat(39)].join("┼"),
    );
    for (const line of [lines[0], ...lines.slice(2)]) {
      expect(bars(line)).toEqual(expect.arrayContaining([39, 80, 121, 162]));
    }
    expect(widest(lines)).toBe(202);
  });

  it("lays out three 38-cell columns at 80 cols: badges kept, titles truncated, tasks wrapped", () => {
    const long: BoardColumn[] = [
      {
        state: "todo",
        groups: [
          {
            card: {
              id: "C5",
              title: "过期提醒推送到手机通知栏",
              type: "story",
              version: "0.1.0",
              delayed: false,
            },
            tasks: [{ id: "T2", title: "点开跳转到食材详情, 没有食材时回到首页" }],
          },
          columns[0].groups[1],
        ],
      },
      {
        state: "doing",
        groups: [
          {
            card: {
              id: "C5",
              title: "过期提醒推送到手机通知栏",
              type: "story",
              version: "0.1.0",
              delayed: false,
            },
            tasks: [{ id: "T1", title: "推送时间计算" }],
          },
        ],
      },
      {
        state: "verifying",
        groups: [
          {
            card: columns[2].groups[0].card,
            tasks: [{ id: "T4", title: "灯光暗的时候的补偿曝光和对焦失败时的自动重试" }],
          },
        ],
      },
    ];
    expect(stripAnsi(renderTaskBoard(long, 80)).split("\n")).toEqual([
      "Todo                                   │ Doing                                  │ Verifying",
      "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
      "C5 过期提醒推送到手机…  Story   0.1.0  │ C5 过期提醒推送到手机…  Story   0.1.0  │ C2 扫码录入时条形码识别不到  Bug",
      // Task 行前面一根竖线, 标出这是卡片下面的列表; 折行在空格处断, 中文连续一段按宽度硬切, 续行和标题对齐
      "│  T2 点开跳转到食材详情,              │ │  T1 推送时间计算                     │ │  T4 灯光暗的时候的补偿曝光和对焦失败",
      "│     没有食材时回到首页               │                                        │ │     时的自动重试",
      // 同一列里两张卡片之间空一行
      "                                       │                                        │",
      "C3 菜谱列表滚动卡…  Tech Debt   0.1.0  │                                        │",
      "│  T5 列表虚拟化                       │                                        │",
    ]);
  });

  it("wraps task titles with Ink's wrap: breaks at spaces, a run without spaces is cut at the width", () => {
    const one: BoardColumn[] = [
      {
        state: "todo",
        groups: [
          {
            card: { id: "C1", title: "x", type: "story", version: null, delayed: false },
            tasks: [
              {
                id: "T1",
                title: "列表虚拟化, 一屏只渲染可见的那几行再加上下各两行缓冲区滚动时复用画好的行",
              },
              { id: "T2", title: "fix the push scheduler so that it fires at eight" },
              { id: "T3", title: "看 https://github.com/me/zhusha/pull/12345678 那个" },
            ],
          },
        ],
      },
    ];
    const lines = stripAnsi(renderTaskBoard(one, 30)).split("\n").slice(3);
    expect(lines).toEqual([
      // 一列至少 38 格, 标题区 32 格; wrap-ansi 只在空格处断, 中文连续一段当一个词, 比一行宽就按宽度硬切
      "│  T1 列表虚拟化,",
      "│     一屏只渲染可见的那几行再加上下各",
      "│     两行缓冲区滚动时复用画好的行",
      "│  T2 fix the push scheduler so that",
      "│     it fires at eight",
      "│  T3 看 https://github.com/me/zhusha/",
      "│     pull/12345678 那个",
    ]);
  });

  it("widens the columns with the terminal and stops truncating", () => {
    const lines = stripAnsi(renderTaskBoard(columns, 140)).split("\n");
    expect(lines[2]).toContain("C5 过期提醒推送");
    expect(lines[2]).toContain("C2 扫码录入时条形码识别不到");
  });

  // 卡片行的徽章紧跟标题 (和 card show 的标题行一样), 数据用 task ls 的样例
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
          card: {
            id: "C5",
            title: "过期提醒推送",
            type: "story",
            version: "0.1.0",
            delayed: false,
          },
          tasks: [
            { id: "T1", title: "推送时间计算" },
            { id: "T2", title: "点开跳转到食材详情" },
            { id: "T3", title: "通知权限被关掉时不报错" },
          ],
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

  it("puts the badges right after a title that fits, blank after them up to the bar", () => {
    const lines = stripAnsi(renderTaskBoard(sample, 120)).split("\n");
    expect(lines[2].startsWith("C3 菜谱列表滚动卡…  Tech Debt   0.1.0  │ ")).toBe(true);
    expect(lines[5].startsWith("C5 过期提醒推送  Story   0.1.0         │ ")).toBe(true);
  });

  it("truncates a title that does not fit and keeps the badges whole right after the …", () => {
    const lines = stripAnsi(renderTaskBoard(sample, 120)).split("\n");
    expect(lines[2].endsWith("│ C2 扫码录入时条形码识别…  Bug   0.1.0")).toBe(true);
  });

  // 推迟出版本的卡片, 卡片行在版本徽章的位置画反色 Delayed; 整帧照 task ls 的样例
  it("draws an inverse Delayed where the version badge goes for a delayed card", () => {
    const delayed: BoardColumn[] = sample.map((c) =>
      c.state === "todo"
        ? {
            ...c,
            groups: [
              ...c.groups,
              {
                card: {
                  id: "C7",
                  title: "导出购物清单",
                  type: "story",
                  version: null,
                  delayed: true,
                },
                tasks: [{ id: "T6", title: "生成 CSV 文件" }],
              },
            ],
          }
        : c,
    );
    expect(stripAnsi(renderTaskBoard(delayed, 120)).split("\n")).toEqual([
      "Todo                                   │ Doing                                  │ Verifying",
      "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
      "C3 菜谱列表滚动卡…  Tech Debt   0.1.0  │ —                                      │ C2 扫码录入时条形码识别…  Bug   0.1.0",
      "│  T5 列表虚拟化                       │                                        │ │  T4 灯光暗的时候的补偿曝光",
      "                                       │                                        │",
      "C5 过期提醒推送  Story   0.1.0         │                                        │",
      "│  T1 推送时间计算                     │                                        │",
      "│  T2 点开跳转到食材详情               │                                        │",
      "│  T3 通知权限被关掉时不报错           │                                        │",
      "                                       │                                        │",
      "C7 导出购物清单  Story   Delayed       │                                        │",
      "│  T6 生成 CSV 文件                    │                                        │",
    ]);
  });

  it("wraps the whole badge group to the next line when id + … + badges do not fit", () => {
    const one: BoardColumn[] = [
      {
        state: "todo",
        groups: [
          {
            // 每列至少 38 格, 版本号很长时 id + … + 徽章才放不下
            card: {
              id: "C12",
              title: "short title",
              type: "bug",
              version: "20261211.20261211.20261211",
              delayed: false,
            },
            tasks: [],
          },
        ],
      },
      { state: "doing", groups: [] },
      { state: "verifying", groups: [] },
    ];
    const lines = stripAnsi(renderTaskBoard(one, 60)).split("\n");
    expect(lines[2]).toBe(`${"C12 short title".padEnd(38)} │ ${"—".padEnd(38)} │ —`);
    expect(lines[3]).toBe(`${" Bug   20261211.20261211.20261211".padEnd(38)} │ ${"".padEnd(38)} │`);
  });

  it("shows — in an empty column and a hint when everything is empty", () => {
    const empty: BoardColumn[] = columns.map((c) => ({ state: c.state, groups: [] }));
    expect(stripAnsi(renderTaskBoard(empty, 80))).toBe(t("task.board.empty"));
    const one: BoardColumn[] = [columns[1], { state: "verifying", groups: [] }];
    expect(stripAnsi(renderTaskBoard(one, 60)).split("\n")[2]).toMatch(/^C5 .* │ —$/);
  });
});

// 标记了 agent 或子 agent 在做的 Task, 标题后面跟反色标签; 一列放不下时标题不截断, 标签整组换到下一行, 从标题起点开始
describe("renderTaskBoard with assigned tasks", () => {
  afterEach(() => {
    initI18n("en");
  });

  const worktree = "/Users/me/wt/t3";
  const assigned: BoardColumn[] = [
    { state: "todo", groups: [] },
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
            // 人在做的和没标记过的: 只有编号和标题
            { id: "T2", title: "点开跳转到食材详情" },
            {
              id: "T3",
              title: "通知权限被关掉时不报错",
              assignment: { assignee: "subagent", result: null, worktree },
            },
            // 只放得下第一个标签时也是整组换行
            {
              id: "T8",
              title: "推送时间计算",
              assignment: { assignee: "subagent", result: null, worktree },
            },
            {
              id: "T9",
              title: "通知权限被关掉时不报错而且要在下次打开时提醒一次",
              assignment: { assignee: "subagent", result: null, worktree },
            },
          ],
        },
        {
          // 推迟的卡片: Delayed 只在卡片行, Task 行只有实施方标签
          card: { id: "C7", title: "导出购物清单", type: "story", version: null, delayed: true },
          tasks: [
            {
              id: "T6",
              title: "生成 CSV 文件",
              assignment: { assignee: "subagent", result: null, worktree: null },
            },
          ],
        },
      ],
    },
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
          tasks: [
            {
              id: "T4",
              title: "灯光暗的时候的补偿曝光",
              assignment: { assignee: "agent", result: null, worktree: null },
            },
          ],
        },
      ],
    },
  ];

  it("puts the labels after the title, and moves the whole group under the title when they do not fit", () => {
    expect(stripAnsi(renderTaskBoard(assigned, 120)).split("\n")).toEqual([
      "Todo                                   │ Doing                                  │ Verifying",
      "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
      "—                                      │ C5 过期提醒推送  Story   0.1.0         │ C2 扫码录入时条形码识别…  Bug   0.1.0",
      "                                       │ │  T1 推送时间计算  Agent              │ │  T4 灯光暗的时候的补偿曝光  Agent",
      "                                       │ │  T2 点开跳转到食材详情               │",
      "                                       │ │  T3 通知权限被关掉时不报错           │",
      "                                       │ │      Subagent   Worktree             │",
      "                                       │ │  T8 推送时间计算                     │",
      "                                       │ │      Subagent   Worktree             │",
      "                                       │ │  T9 通知权限被关掉时不报错而且要在下 │",
      "                                       │ │     次打开时提醒一次                 │",
      "                                       │ │      Subagent   Worktree             │",
      "                                       │                                        │",
      "                                       │ C7 导出购物清单  Story   Delayed       │",
      "                                       │ │  T6 生成 CSV 文件  Subagent          │",
    ]);
  });

  it("draws agent, 子 agent and worktree in Chinese, 子 agent never split over two lines", () => {
    initI18n("zh-CN");
    expect(stripAnsi(renderTaskBoard(assigned, 120)).split("\n")).toEqual([
      "待开始                                 │ 实现中                                 │ 验证中",
      "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
      "—                                      │ C5 过期提醒推送  Story   0.1.0         │ C2 扫码录入时条形码识别…  Bug   0.1.0",
      "                                       │ │  T1 推送时间计算  agent              │ │  T4 灯光暗的时候的补偿曝光  agent",
      "                                       │ │  T2 点开跳转到食材详情               │",
      "                                       │ │  T3 通知权限被关掉时不报错           │",
      "                                       │ │      子 agent   worktree             │",
      "                                       │ │  T8 推送时间计算                     │",
      "                                       │ │      子 agent   worktree             │",
      "                                       │ │  T9 通知权限被关掉时不报错而且要在下 │",
      "                                       │ │     次打开时提醒一次                 │",
      "                                       │ │      子 agent   worktree             │",
      "                                       │                                        │",
      "                                       │ C7 导出购物清单  Story   已推迟        │",
      "                                       │ │  T6 生成 CSV 文件  子 agent          │",
    ]);
  });

  // 验证中标成 user 的; 标题区 32 格, 标题加空格加标签正好 32 格时不换行, 多一格就整个换到下一行
  const waiting: BoardColumn[] = [
    {
      state: "verifying",
      groups: [
        {
          card: { id: "C2", title: "扫码录入", type: "bug", version: "0.1.0", delayed: false },
          tasks: [
            {
              id: "T1",
              title: "补偿曝光 a",
              assignment: { assignee: "user", result: null, worktree: null },
            },
            {
              id: "T2",
              title: "补偿曝光 ab",
              assignment: { assignee: "user", result: null, worktree: null },
            },
            {
              id: "T3",
              title: "灯光暗的时候的补偿曝光",
              assignment: { assignee: "user", result: null, worktree: null },
            },
            { id: "T4", title: "没人核的" },
          ],
        },
      ],
    },
  ];

  it("keeps Needs Manual Action whole: after a title that leaves room, otherwise under it from where the title starts", () => {
    expect(stripAnsi(renderTaskBoard(waiting, 38)).split("\n")).toEqual([
      "Verifying",
      "──────────────────────────────────────",
      "C2 扫码录入  Bug   0.1.0",
      "│  T1 补偿曝光 a  Needs Manual Action",
      "│  T2 补偿曝光 ab",
      "│      Needs Manual Action",
      "│  T3 灯光暗的时候的补偿曝光",
      "│      Needs Manual Action",
      "│  T4 没人核的",
    ]);
  });

  // 核对的结果, 标题加空格加标签正好 32 格时不换行, 多一格就整个换到下一行
  const checked = (result: "passed" | "failed"): BoardColumn[] => [
    {
      state: "verifying",
      groups: [
        {
          card: { id: "C2", title: "扫码录入", type: "bug", version: "0.1.0", delayed: false },
          tasks: ["补偿曝光补偿曝光", "补偿曝光补偿曝光a", "灯光暗的时候的补偿曝光"].map(
            (title, i) => ({
              id: `T${i + 1}`,
              title,
              assignment: { assignee: "user", result, worktree: null },
            }),
          ),
        },
      ],
    },
  ];

  it.each([
    ["passed", "Checks Passed"],
    ["failed", "Checks Failed"],
  ] as const)(
    "keeps the %s label whole: after a title that leaves room, otherwise under it",
    (result, label) => {
      expect(stripAnsi(renderTaskBoard(checked(result), 38)).split("\n")).toEqual([
        "Verifying",
        "──────────────────────────────────────",
        "C2 扫码录入  Bug   0.1.0",
        `│  T1 补偿曝光补偿曝光  ${label}`,
        "│  T2 补偿曝光补偿曝光a",
        `│      ${label}`,
        "│  T3 灯光暗的时候的补偿曝光",
        `│      ${label}`,
      ]);
    },
  );

  it("keeps 需要人工操作 whole in Chinese", () => {
    initI18n("zh-CN");
    expect(stripAnsi(renderTaskBoard(waiting, 38)).split("\n")).toEqual([
      "验证中",
      "──────────────────────────────────────",
      "C2 扫码录入  Bug   0.1.0",
      "│  T1 补偿曝光 a  需要人工操作",
      "│  T2 补偿曝光 ab  需要人工操作",
      "│  T3 灯光暗的时候的补偿曝光",
      "│      需要人工操作",
      "│  T4 没人核的",
    ]);
  });
});
