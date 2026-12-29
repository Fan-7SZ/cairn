import { afterEach, describe, expect, it } from "vitest";
import {
  TASK_FLAGS,
  TASK_STATES,
  taskBackOptions,
  taskBackTargets,
  taskFlagName,
  taskStateName,
  tasksCan,
} from "../src/domain/task.ts";
import { initI18n, t } from "../src/utils/i18n.ts";

afterEach(() => {
  initI18n("en");
});

// Task 状态的显示名: 每个状态一个, 按输出语言取

describe("taskStateName", () => {
  /** 现在的输出语言下每个状态的名字, 顺序照 TASK_STATES */
  const names = () => [
    t("task.state.todo"),
    t("task.state.doing"),
    t("task.state.verifying"),
    t("task.state.done"),
    t("task.state.dropped"),
  ];

  it("names every task state", () => {
    expect(TASK_STATES.map(taskStateName)).toEqual(names());
  });

  it("names them in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    expect(TASK_STATES.map(taskStateName)).toEqual(names());
  });
});

// Task 每个状态能退回到哪些状态: 验证中先实现中再待开始, 实现中、完成只能回待开始, 待开始、废弃不能退

describe("taskBackTargets", () => {
  it("lists where every task state can go back to", () => {
    expect(TASK_STATES.map(taskBackTargets)).toEqual([
      [],
      ["todo"],
      ["doing", "todo"],
      ["todo"],
      [],
    ]);
  });
});

// task back 不给 --to 时的选项: taskBackTargets 给的那几个状态, 实现中排第一

describe("taskBackOptions", () => {
  it("offers doing then todo while verifying, and only todo from doing or done", () => {
    expect(taskBackOptions("verifying")).toEqual([
      { state: "doing", allowed: true },
      { state: "todo", allowed: true },
    ]);
    expect(taskBackOptions("doing")).toEqual([{ state: "todo", allowed: true }]);
    expect(taskBackOptions("done")).toEqual([{ state: "todo", allowed: true }]);
  });

  it("has nothing for todo and dropped", () => {
    expect(taskBackOptions("todo")).toEqual([]);
    expect(taskBackOptions("dropped")).toEqual([]);
  });
});

// Task 的标记: 取值和 task show 徽章用的显示名, 按输出语言取

describe("task flags", () => {
  it("are delayed and review, shown as Delayed and Needs Review", () => {
    expect(TASK_FLAGS).toEqual(["delayed", "review"]);
    expect(TASK_FLAGS.map(taskFlagName)).toEqual([t("task.flag.delayed"), t("task.flag.review")]);
  });

  it("are shown as 随卡片推迟 and 待审查 when the output language is Chinese", () => {
    initI18n("zh-CN");
    expect(TASK_FLAGS.map(taskFlagName)).toEqual([t("task.flag.delayed"), t("task.flag.review")]);
  });
});

// 卡片不在开发中时, 拒绝句里 Task 这一步的说法

describe("tasksCan", () => {
  it("says can start, can be assigned, can be verified, can be finished", () => {
    expect((["start", "assign", "verify", "finish"] as const).map(tasksCan)).toEqual([
      t("task.can.start"),
      t("task.can.assign"),
      t("task.can.verify"),
      t("task.can.finish"),
    ]);
  });

  it("says 能开始, 能标记谁在做, 能验证, 能完成 in Chinese, to follow 才 in the refusal", () => {
    initI18n("zh-CN");
    expect((["start", "assign", "verify", "finish"] as const).map(tasksCan)).toEqual([
      t("task.can.start"),
      t("task.can.assign"),
      t("task.can.verify"),
      t("task.can.finish"),
    ]);
  });
});
