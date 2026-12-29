import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import stripAnsi from "strip-ansi";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderTaskBoard } from "../src/cli/render/views/task.tsx";
import { renderReleaseSummary, renderUncheckedGates } from "../src/cli/render/views/version.tsx";
import type { BoardColumn } from "../src/services/tasks.ts";
import type { ReleaseSummary } from "../src/services/versions.ts";
import { nextCheckRecord } from "../src/store/check-records.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { openDb } from "../src/store/db/db.ts";
import { addFlag } from "../src/store/db/flags.ts";
import { addLink } from "../src/store/db/links.ts";
import { releaseVersion } from "../src/store/db/versions.ts";
import { cairnPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { writeGates } from "../src/store/schemas/gates.ts";
import { writeTask } from "../src/store/schemas/task.ts";
import { writeVersion } from "../src/store/schemas/version.ts";
import { initI18n, type Language, t } from "../src/utils/i18n.ts";
import { cairnInHome } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { errorLine, failed, ok, success, successLine } from "./utils/result.ts";

// task、version 的文字在两种输出语言下: 真命令跑在临时 HOME 里, 全局 configure.json 先写好语言, 整句比对
// 测试进程的输出语言跟着切, 同一份预期中文、英文各比一次; 中文两格宽, 看板列宽、徽章换行、截断照实际排法中英各写一份

/** 建一个临时 HOME, 全局 configure.json 写成这种输出语言 */
function homeIn(language: Language): string {
  const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  mkdirSync(join(home, ".cairn_data"));
  writeFileSync(join(home, ".cairn_data", "configure.json"), JSON.stringify({ language }));
  return home;
}

const RULE = "─".repeat(80);

describe.each([{ language: "zh-CN" as const }, { language: "en" as const }])(
  "task and version text when the output language is $language",
  ({ language }) => {
    const zh = language === "zh-CN";
    let fakeProject: FakeProject;
    let root: string;
    let home: string;

    // 照 task ls 的样例: C1 技术债、C2 Story、C4 Bug 在 V1 里开发中, C3 推迟出了版本 (T4 带 delayed)
    beforeEach(() => {
      fakeProject = fakeInit();
      root = fakeProject.root;
      home = homeIn(language);
      initI18n(language);
      const db = openDb(cairnPaths(root).db);
      createVersion(db, root, { type: "y", goal: "食材过期提醒", gates: [] });
      createCard(db, root, { type: "debt", title: "菜谱列表滚动卡顿" });
      createCard(db, root, { type: "story", title: "过期提醒推送" });
      createCard(db, root, { type: "story", title: "导出购物清单" });
      createCard(db, root, { type: "bug", title: "扫码录入时条形码识别不到" });
      db.prepare(
        "UPDATE cards SET state = 'developing', version = 'V1' WHERE id IN ('C1', 'C2', 'C4')",
      ).run();
      db.prepare("UPDATE cards SET state = 'ready' WHERE id = 'C3'").run();
      createTask(db, root, { cardId: "C1", title: "列表虚拟化" }, "en");
      createTask(db, root, { cardId: "C2", title: "推送时间计算" }, "en");
      createTask(db, root, { cardId: "C2", title: "点开跳转到食材详情" }, "en");
      createTask(db, root, { cardId: "C3", title: "生成 CSV 文件" }, "en");
      createTask(db, root, { cardId: "C4", title: "灯光暗的时候的补偿曝光" }, "en");
      db.prepare("UPDATE tasks SET state = 'doing' WHERE id = 'T3'").run();
      db.prepare("UPDATE tasks SET state = 'verifying' WHERE id = 'T5'").run();
      addFlag(db, "T4", "delayed");
      db.close();
    });

    afterEach(() => {
      initI18n("en");
      fakeProject.cleanup();
      rmSync(home, { recursive: true, force: true });
    });

    const run = (...args: string[]) => cairnInHome(home, {}, root, ...args);
    const lines = async (...args: string[]) => (await run(...args)).stdout.split("\n");

    it("task ls without a terminal: a section per state, state names, the Delayed badge", async () => {
      expect(await lines("task", "ls")).toEqual([
        t("task.state.todo"),
        RULE,
        `C1 菜谱列表滚动卡顿  ${t("card.type.debt")}   V1`,
        "│  T1 列表虚拟化",
        "",
        `C2 过期提醒推送  ${t("card.type.story")}   V1`,
        "│  T2 推送时间计算",
        "",
        `C3 导出购物清单  ${t("card.type.story")}   ${t("task.board.delayed")}`,
        "│  T4 生成 CSV 文件",
        "",
        t("task.state.doing"),
        RULE,
        `C2 过期提醒推送  ${t("card.type.story")}   V1`,
        "│  T3 点开跳转到食材详情",
        "",
        t("task.state.verifying"),
        RULE,
        `C4 扫码录入时条形码识别不到  ${t("card.type.bug")}   V1`,
        "│  T5 灯光暗的时候的补偿曝光",
        "",
      ]);
      expect(await run("task", "ls", "-s", "done")).toEqual(ok(`${t("task.board.empty")}\n`));
    });

    it("task show: fact names, section names, (missing), state names in the history", async () => {
      const db = openDb(cairnPaths(root).db);
      addBlock(db, "T3", "T2");
      addLink(db, "T3", "C4");
      db.prepare(
        "INSERT INTO history (kind, object_id, from_state, to_state, message, at) VALUES ('task', 'T3', 'todo', 'doing', NULL, '2026-10-15T01:00:00.000Z')",
      ).run();
      db.close();
      const paths = taskPaths(root, "C2", "T3");
      writeTask(paths.json, {
        title: "点开跳转到食材详情",
        description: "没有食材时回到首页",
        materials: [{ source: "https://x.y/z" }],
        verification: ["点通知能跳到详情", { tag: "样例", text: "验收.md" }],
      });
      expect(await lines("task", "show", "T3")).toEqual([
        `T3 点开跳转到食材详情  ${t("task.state.doing")}`,
        `${t("task.show.fact.card")}: C2 过期提醒推送 · ${t("task.show.fact.version")}: V1`,
        "没有食材时回到首页",
        "",
        t("task.show.section.verification"),
        "│  1. 点通知能跳到详情",
        "│  2. [样例] 验收.md",
        "",
        t("task.show.section.materials"),
        `│  ${paths.handoff}`,
        `│  ${paths.implementation} ${t("task.show.missing")}`,
        "│  https://x.y/z",
        "",
        t("task.show.section.dependencies"),
        "│  └─ T2 推送时间计算",
        "│     └─  T3 点开跳转到食材详情",
        "",
        t("task.show.section.links"),
        "│  C4 扫码录入时条形码识别不到",
        "",
        t("task.show.section.history"),
        expect.stringMatching(
          new RegExp(
            `^│ {2}\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} {2}${t("task.state.todo")} → ${t("task.state.doing")}$`,
          ),
        ),
        "",
        paths.json,
        "",
      ]);
    });

    it("task show: the state, Locked and flag badges after the title", async () => {
      const db = openDb(cairnPaths(root).db);
      db.prepare("UPDATE tasks SET locked = 1 WHERE id = 'T5'").run();
      addFlag(db, "T5", "review");
      db.close();
      expect((await lines("task", "show", "T5"))[0]).toBe(
        `T5 灯光暗的时候的补偿曝光  ${t("task.state.verifying")}   ${t("task.show.locked")}   ${t("task.flag.review")}`,
      );
      expect((await lines("task", "show", "T4")).slice(0, 2)).toEqual([
        `T4 生成 CSV 文件  ${t("task.state.todo")}   ${t("task.flag.delayed")}`,
        `${t("task.show.fact.card")}: C3 导出购物清单`,
      ]);
    });

    // 标记实施方。提示文字两种语言各比一次
    it("task assign says who the task is assigned to and the worktree; refuses user with --worktree and a todo task", async () => {
      const worktree = "/Users/me/wt/没有的 t3";
      expect(await run("task", "assign", "T3", "agent")).toEqual(
        success(t("task.assigned.agent", { id: "T3" })),
      );
      expect(await run("task", "assign", "T3", "subagent", "--worktree", worktree)).toEqual(
        success(
          t("task.assigned.withWorktree", {
            assigned: t("task.assigned.subagent", { id: "T3" }),
            path: worktree,
          }),
        ),
      );
      expect(await run("task", "assign", "T3", "user")).toEqual(
        success(t("task.assigned.user", { id: "T3" })),
      );
      expect(await run("task", "assign", "T3", "user", "--worktree", worktree)).toEqual(
        failed(t("task.worktreeNeedsAgent")),
      );
      expect(await run("task", "assign", "T2", "agent")).toEqual(
        failed(t("task.cannot.assign", { id: "T2", state: "todo", allowed: "doing | verifying" })),
      );
    });

    it("task assign user says what the check found and labels it; refuses a result without user or on a doing task", async () => {
      const db = openDb(cairnPaths(root).db);
      db.prepare("UPDATE tasks SET state = 'verifying' WHERE id = 'T5'").run();
      db.close();
      for (const result of ["passed", "failed"] as const) {
        expect(await run("task", "assign", "T5", "user", `--${result}`)).toEqual(
          success(t(`task.assigned.${result}`, { id: "T5" })),
        );
        expect((await lines("task", "ls")).filter((line) => /T5 /.test(line))).toEqual([
          `│  T5 灯光暗的时候的补偿曝光  ${t(`common.assignee.${result}`)}`,
        ]);
        expect((await lines("task", "show", "T5"))[0]).toBe(
          `T5 灯光暗的时候的补偿曝光  ${t("task.state.verifying")}   ${t(`common.assignee.${result}`)}`,
        );
      }
      // 不带结果的, 说的是谁在核; 实现中的说谁在做, 见上一个用例
      expect(await run("task", "assign", "T5", "agent")).toEqual(
        success(t("task.assigned.verifyingAgent", { id: "T5" })),
      );
      expect(await run("task", "assign", "T5", "subagent", "--worktree", "/wt/t5")).toEqual(
        success(
          t("task.assigned.withWorktree", {
            assigned: t("task.assigned.verifyingSubagent", { id: "T5" }),
            path: "/wt/t5",
          }),
        ),
      );
      expect(await run("task", "assign", "T5", "user")).toEqual(
        success(t("task.assigned.verifyingUser", { id: "T5" })),
      );
      expect((await lines("task", "show", "T5"))[0]).toBe(
        `T5 灯光暗的时候的补偿曝光  ${t("task.state.verifying")}   ${t("common.assignee.user")}`,
      );
      expect(await run("task", "assign", "T5", "agent", "--passed")).toEqual(
        failed(t("common.checkResult.needsUser")),
      );
      expect(await run("task", "assign", "T3", "user", "--passed")).toEqual(
        failed(t("task.resultNeedsVerifying")),
      );
    });

    it("task assign --help says what it marks, what <who> and --worktree take", async () => {
      // commander 按 80 列折行, 折行处换回一个空格再整句比
      const help = (await run("task", "assign", "--help")).stdout.replace(/\s+/g, " ");
      expect(help).toBe(
        [
          "Usage: cairn task assign [options] <task> <who>",
          t("task.help.assign"),
          `Arguments: task ${t("task.help.taskId")}`,
          `who ${t("task.help.who")} (choices: "agent", "subagent", "user")`,
          `Options: --worktree <path> ${t("task.help.worktree")}`,
          `--passed ${t("common.checkResult.help.passed")}`,
          `--failed ${t("common.checkResult.help.failed")}`,
          "-h, --help display help for command ",
        ].join(" "),
      );
    });

    it("task ls and task show mark the tasks agents are doing, only while they are doing or verifying", async () => {
      const db = openDb(cairnPaths(root).db);
      // T1 待开始、T2 完成、T4 废弃的数据也在库里: T1 只显示路径, 结束了的都不显示
      db.prepare(
        "UPDATE tasks SET assignee = 'subagent', worktree = '/Users/me/wt/t' WHERE id <> 'T5'",
      ).run();
      db.prepare("UPDATE tasks SET assignee = 'agent' WHERE id = 'T5'").run();
      db.prepare("UPDATE tasks SET state = 'done' WHERE id = 'T2'").run();
      db.prepare("UPDATE tasks SET state = 'dropped' WHERE id = 'T4'").run();
      db.close();
      expect(await lines("task", "ls", "-a")).toEqual([
        t("task.state.todo"),
        RULE,
        `C1 菜谱列表滚动卡顿  ${t("card.type.debt")}   V1`,
        "│  T1 列表虚拟化",
        "",
        t("task.state.doing"),
        RULE,
        `C2 过期提醒推送  ${t("card.type.story")}   V1`,
        `│  T3 点开跳转到食材详情  ${t("common.assignee.subagent")}   ${t("task.board.worktree")}`,
        "",
        t("task.state.verifying"),
        RULE,
        `C4 扫码录入时条形码识别不到  ${t("card.type.bug")}   V1`,
        `│  T5 灯光暗的时候的补偿曝光  ${t("common.assignee.agent")}`,
        "",
        t("task.state.done"),
        RULE,
        `C2 过期提醒推送  ${t("card.type.story")}   V1`,
        "│  T2 推送时间计算",
        "",
        t("task.state.dropped"),
        RULE,
        `C3 导出购物清单  ${t("card.type.story")}   ${t("task.board.delayed")}`,
        "│  T4 生成 CSV 文件",
        "",
      ]);
      const card = (name: string) => `${t("task.show.fact.card")}: ${name}`;
      const version = `${t("task.show.fact.version")}: V1`;
      const worktree = `${t("task.show.fact.worktree")}: /Users/me/wt/t`;
      const head = async (id: string) => (await lines("task", "show", id)).slice(0, 2);
      expect(await head("T3")).toEqual([
        `T3 点开跳转到食材详情  ${t("task.state.doing")}   ${t("common.assignee.subagent")}`,
        `${card("C2 过期提醒推送")} · ${version} · ${worktree}`,
      ]);
      expect(await head("T5")).toEqual([
        `T5 灯光暗的时候的补偿曝光  ${t("task.state.verifying")}   ${t("common.assignee.agent")}`,
        `${card("C4 扫码录入时条形码识别不到")} · ${version}`,
      ]);
      expect(await head("T1")).toEqual([
        `T1 列表虚拟化  ${t("task.state.todo")}`,
        `${card("C1 菜谱列表滚动卡顿")} · ${version} · ${worktree}`,
      ]);
      expect(await head("T2")).toEqual([
        `T2 推送时间计算  ${t("task.state.done")}`,
        `${card("C2 过期提醒推送")} · ${version}`,
      ]);
      expect(await head("T4")).toEqual([
        `T4 生成 CSV 文件  ${t("task.state.dropped")}   ${t("task.flag.delayed")}`,
        card("C3 导出购物清单"),
      ]);
    });

    // 标成 user 的只在验证中显示, 意思是要用户来做
    it("task ls and task show mark a user's task only while it is verifying", async () => {
      const db = openDb(cairnPaths(root).db);
      db.prepare("UPDATE tasks SET assignee = 'user' WHERE id IN ('T3', 'T5')").run();
      db.close();
      expect((await lines("task", "ls")).filter((line) => /T[35] /.test(line))).toEqual([
        "│  T3 点开跳转到食材详情",
        `│  T5 灯光暗的时候的补偿曝光  ${t("common.assignee.user")}`,
      ]);
      expect([
        (await lines("task", "show", "T3"))[0],
        (await lines("task", "show", "T5"))[0],
      ]).toEqual([
        `T3 点开跳转到食材详情  ${t("task.state.doing")}`,
        `T5 灯光暗的时候的补偿曝光  ${t("task.state.verifying")}   ${t("common.assignee.user")}`,
      ]);
    });

    it("task show: the assignee badge comes after the state, before Locked and the flag; the worktree comes last in the facts", async () => {
      const db = openDb(cairnPaths(root).db);
      db.prepare(
        "UPDATE tasks SET locked = 1, assignee = 'agent', worktree = '../wt t5' WHERE id = 'T5'",
      ).run();
      addFlag(db, "T5", "review");
      db.close();
      expect((await lines("task", "show", "T5")).slice(0, 2)).toEqual([
        `T5 灯光暗的时候的补偿曝光  ${t("task.state.verifying")}   ${t("common.assignee.agent")}   ${t("task.show.locked")}   ${t("task.flag.review")}`,
        `${t("task.show.fact.card")}: C4 扫码录入时条形码识别不到 · ${t("task.show.fact.version")}: V1 · ${t("task.show.fact.worktree")}: ../wt t5`,
      ]);
    });

    it("task add prints the added line; task verify without verification says so and what is next", async () => {
      expect(await run("task", "add", "C2", "通知权限被关掉时不报错")).toEqual(
        success(
          `${t("task.added", { id: "T6", card: "C2" })}\n  ${taskPaths(root, "C2", "T6").handoff}`,
        ),
      );
      const db = openDb(cairnPaths(root).db);
      db.prepare("UPDATE tasks SET state = 'doing' WHERE id = 'T2'").run();
      db.close();
      expect(await run("task", "verify", "T2")).toEqual(
        success(
          [
            t("task.moved", { id: "T2", from: "doing", to: "verifying" }),
            t("task.verification.none"),
            t("common.checkRecord", { path: nextCheckRecord(taskPaths(root, "C2", "T2").checks) }),
            t("task.verification.handOver"),
          ].join("\n"),
        ),
      );
    });

    it("refuses task start from the wrong state and while the card is not developing", async () => {
      expect((await run("task", "start", "T3")).stderr).toBe(
        `${errorLine(t("task.cannot.start", { id: "T3", state: "doing", allowed: "todo" }))}\n`,
      );
      expect(await run("task", "start", "T4")).toEqual(
        failed(
          t("common.refusal.devCardFirst", {
            card: "C3",
            state: "ready",
            can: t("task.can.start"),
          }),
        ),
      );
    });

    it("version ls: the empty hint", async () => {
      expect(await run("version", "ls", "-r")).toEqual(ok(`${t("version.empty")}\n`));
    });

    it("version show of a released version and version review: badges, facts, sections, next line", async () => {
      const db = openDb(cairnPaths(root).db);
      createVersion(db, root, { type: "z", goal: "首版", gates: ["手动回归"] });
      releaseVersion(db, "V2", "0.0.1");
      db.prepare(
        "UPDATE versions SET verified_at = '2026-10-15T01:00:00.000Z' WHERE id = 'V1'",
      ).run();
      db.close();
      const released = versionPaths(root, "V2");
      writeVersion(released.json, { goal: "首版", build: "2026-10-20.1", tag: "v0.0.1" });
      writeGates(released.gates, [{ item: "手动回归", check: true }]);
      writeFileSync(released.release, "# 0.0.1\n\n首版\n");
      expect(await lines("version", "show", "0.0.1")).toEqual([
        `0.0.1  V2   ${t("version.badge.released")}`,
        "首版",
        `${t("version.fact.build")}: 2026-10-20.1 | ${t("version.fact.tag")}: v0.0.1`,
        "",
        t("version.section.changelog"),
        "│  # 0.0.1",
        "│",
        "│  首版",
        "",
        t("version.section.gates"),
        "│  1. ✓ 手动回归",
        "",
        released.release,
        "",
      ]);
      writeVersion(versionPaths(root, "V1").json, {
        goal: "食材过期提醒",
        criteria: ["冰箱里过期的食材比以前少"],
      });
      const developing = t("card.state.developing");
      expect(await lines("version", "review", "v1")).toEqual([
        `V1  ${t("version.type.y")}   ${t("version.badge.verified")}`,
        "食材过期提醒",
        "",
        t("version.section.criteria"),
        "│  1. 冰箱里过期的食材比以前少",
        "",
        t("version.section.cards"),
        `│  C1 菜谱列表滚动卡顿 (${developing})`,
        `│  C2 过期提醒推送 (${developing})`,
        `│  C4 扫码录入时条形码识别不到 (${developing})`,
        "",
        t("common.checkRecord", { path: nextCheckRecord(versionPaths(root, "V1").checks) }),
        t("version.review.nextRelease", { number: "V1" }),
        "",
      ]);
    });

    describe("in a real terminal", () => {
      let term: PtyTerminal | undefined;

      afterEach(() => {
        term?.dispose();
        term = undefined;
      });

      /** 在 cols 格宽的终端里跑 cairn <args>, PAGER=cat 直接打印; 返回打出的每一行, 去掉行尾空格 (反色徽章后面那格也是) 和末尾的空行 */
      async function show(cols: number, ...args: string[]): Promise<string[]> {
        term = openPty(cols, 60, { HOME: home, PAGER: "cat", LESS: undefined });
        term.run(root, ...args);
        expect(await term.exited()).toBe(0);
        return term.buffer().join("\n").replace(/ +$/gm, "").trimEnd().split("\n");
      }

      it("task ls draws the board: three 38-cell columns at 120, badges whole right after the title", async () => {
        expect(await show(120, "task", "ls")).toEqual(
          zh
            ? [
                "待开始                                 │ 实现中                                 │ 验证中",
                "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
                "C1 菜谱列表滚动卡顿  技术债   V1       │ C2 过期提醒推送  Story   V1            │ C4 扫码录入时条形码识别不到  Bug   V1",
                "│  T1 列表虚拟化                       │ │  T3 点开跳转到食材详情               │ │  T5 灯光暗的时候的补偿曝光",
                "                                       │                                        │",
                "C2 过期提醒推送  Story   V1            │                                        │",
                "│  T2 推送时间计算                     │                                        │",
                "                                       │                                        │",
                "C3 导出购物清单  Story   已推迟        │                                        │",
                "│  T4 生成 CSV 文件                    │                                        │",
              ]
            : [
                "Todo                                   │ Doing                                  │ Verifying",
                "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
                "C1 菜谱列表滚动卡顿  Tech Debt   V1    │ C2 过期提醒推送  Story   V1            │ C4 扫码录入时条形码识别不到  Bug   V1",
                "│  T1 列表虚拟化                       │ │  T3 点开跳转到食材详情               │ │  T5 灯光暗的时候的补偿曝光",
                "                                       │                                        │",
                "C2 过期提醒推送  Story   V1            │                                        │",
                "│  T2 推送时间计算                     │                                        │",
                "                                       │                                        │",
                "C3 导出购物清单  Story   Delayed       │                                        │",
                "│  T4 生成 CSV 文件                    │                                        │",
              ],
        );
      });

      it("task show wraps the badges after the title in a narrow terminal", async () => {
        const db = openDb(cairnPaths(root).db);
        db.prepare("UPDATE tasks SET locked = 1 WHERE id = 'T5'").run();
        addFlag(db, "T5", "review");
        db.close();
        expect((await show(40, "task", "show", "T5")).slice(0, 3)).toEqual(
          zh
            ? [
                "T5 灯光暗的时候的补偿曝光  验证中",
                "已封存   待审查",
                "卡片: C4 扫码录入时条形码识别不到 ·",
              ]
            : [
                "T5 灯光暗的时候的补偿曝光  Verifying",
                "Locked   Needs Review",
                "card: C4 扫码录入时条形码识别不到 ·",
              ],
        );
      });

      it("card pick asks which version, greying out a verified version and Z for a story", async () => {
        const db = openDb(cairnPaths(root).db);
        createVersion(db, root, { type: "z", gates: [] });
        db.prepare(
          "UPDATE versions SET verified_at = '2026-10-15T01:00:00.000Z' WHERE id = 'V1'",
        ).run();
        db.close();
        term = openPty(100, 24, { HOME: home });
        term.run(root, "card", "pick", "C3");
        const question = t("version.prompt.pickQuestion");
        await term.waitFor(question);
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          "│",
          `◆  ${question}`,
          `│  ○ V2  ${t("version.type.z")} (${t("version.prompt.storyNotInPatch")})`,
          `│  ○ V1  ${t("version.type.y")}  食材过期提醒 (${t("version.prompt.verifiedUnverifyFirst")})`,
          `│  ● ${t("version.prompt.newVersion")}`,
          // clack 自己写的操作提示, 写死英文
          "│  ↑/↓ to navigate • Enter: confirm",
          "└",
        ]);
      });

      it("version release lists unchecked gates and the summary with the number it gives, confirms in the output language", async () => {
        // V1 里 C1 废弃、C2 和 C4 完成, 还有一个没勾的检查点, 已确认; 没有发布过的版本, 摘要不写基准
        const db = openDb(cairnPaths(root).db);
        db.prepare("UPDATE cards SET state = 'dropped' WHERE id = 'C1'").run();
        db.prepare("UPDATE cards SET state = 'done' WHERE id IN ('C2', 'C4')").run();
        db.prepare("UPDATE versions SET verified_at = '2026-10-15T01:00:00.000Z'").run();
        db.close();
        writeGates(versionPaths(root, "V1").gates, [{ item: "手动回归", check: false }]);
        term = openPty(100, 40, { HOME: home });
        term.run(root, "version", "release", "V1", "-m", "扫码更快了");
        const anyway = t("version.prompt.releaseAnyway");
        const confirm = t("version.prompt.releaseQuestion", { id: "V1", number: "0.1.0" });
        const startNumber = t("version.prompt.startNumber");
        await term.waitFor(anyway);
        await term.press("\r");
        await term.waitFor(startNumber);
        await term.press("\r");
        await term.waitFor(confirm);
        await term.press("\r");
        expect(await term.exited()).toBe(0);
        const md = versionPaths(root, "V1").release;
        const done = t("card.state.done");
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          t("version.release.uncheckedGates"),
          "│  ○ 手动回归",
          "│",
          `◇  ${anyway}`,
          `│  ${t("common.yes")}`,
          "│",
          `◇  ${startNumber}`,
          "│  0.1.0",
          t("version.release.summary"),
          `│  ${t("version.release.firstHead", { id: "V1", number: "0.1.0", type: t("version.type.y") })}`,
          `│  C1 菜谱列表滚动卡顿 (${t("card.state.dropped")})  ${t("version.release.notInChangelog")}`,
          `│  C2 过期提醒推送 (${done})`,
          `│  C4 扫码录入时条形码识别不到 (${done})`,
          "│",
          `◇  ${confirm}`,
          `│  ${t("common.yes")}`,
          successLine(t("version.released", { id: "V1", number: "0.1.0" })),
          `  ${md}`,
          `  ${t("version.addBuildLater", { number: "0.1.0" })}`,
        ]);
      });
    });
  },
);

// 进程内画看板和发布摘要: 两种语言下各一帧, 宽度不同的徽章让标题截在不同的地方

/** 照 task ls 的样例, 加一张推迟出版本的卡 */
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
        tasks: [{ id: "T4", title: "灯光暗的时候的补偿曝光和对焦失败时的自动重试" }],
      },
    ],
  },
];

/** 发布摘要的两个版本: 废弃的卡后面注明不列入变更记录, 长标题折行 */
const summary: ReleaseSummary = {
  id: "V2",
  type: "y",
  base: "0.0.1",
  number: "0.1.0",
  first: false,
  cards: [
    { id: "C3", title: "菜谱列表滚动卡顿", state: "dropped", type: "debt" },
    { id: "C5", title: "过期提醒推送到手机通知栏和手表和手环", state: "done", type: "story" },
  ],
};

describe.each([{ language: "zh-CN" as const }, { language: "en" as const }])(
  "task board and release summary drawn when the output language is $language",
  ({ language }) => {
    const zh = language === "zh-CN";

    beforeEach(() => {
      initI18n(language);
    });

    afterEach(() => {
      initI18n("en");
    });

    it("draws the task board at 80: column names, the Delayed badge, the empty column", () => {
      expect(stripAnsi(renderTaskBoard(sample, 80)).split("\n")).toEqual(
        zh
          ? [
              "待开始                                 │ 实现中                                 │ 验证中",
              "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
              "C3 菜谱列表滚动卡顿  技术债   0.1.0    │ —                                      │ C2 扫码录入时条形码识别…  Bug   0.1.0",
              "│  T5 列表虚拟化                       │                                        │ │  T4 灯光暗的时候的补偿曝光和对焦失败",
              "                                       │                                        │ │     时的自动重试",
              "C7 导出购物清单  Story   已推迟        │                                        │",
              "│  T6 生成 CSV 文件                    │                                        │",
            ]
          : [
              "Todo                                   │ Doing                                  │ Verifying",
              "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
              "C3 菜谱列表滚动卡…  Tech Debt   0.1.0  │ —                                      │ C2 扫码录入时条形码识别…  Bug   0.1.0",
              "│  T5 列表虚拟化                       │                                        │ │  T4 灯光暗的时候的补偿曝光和对焦失败",
              "                                       │                                        │ │     时的自动重试",
              "C7 导出购物清单  Story   Delayed       │                                        │",
              "│  T6 生成 CSV 文件                    │                                        │",
            ],
      );
      const empty: BoardColumn[] = sample.map((c) => ({ state: c.state, groups: [] }));
      expect(renderTaskBoard(empty, 80)).toBe(t("task.board.empty"));
    });

    it("draws the release summary and the unchecked gates, wrapping a long title under itself", () => {
      expect(stripAnsi(renderReleaseSummary(summary, 40)).split("\n")).toEqual(
        zh
          ? [
              "发布摘要",
              "│  V2 → 0.1.0  Y 新功能, 基准 0.0.1",
              "│  C3 菜谱列表滚动卡顿 (废弃)",
              "│  不列入变更记录",
              // 标题里没有空格, 放不下时整段换到下一行, 状态再换一行 (Ink 只在空格处折)
              "│  C5",
              "│  过期提醒推送到手机通知栏和手表和手环",
              "│  (完成)",
            ]
          : [
              "release summary",
              "│  V2 → 0.1.0  Y Minor, from 0.0.1",
              "│  C3 菜谱列表滚动卡顿 (Dropped)  not in",
              "│  changelog",
              // 标题里没有空格, 放不下时整段换到下一行, 状态再换一行 (Ink 只在空格处折)
              "│  C5",
              "│  过期提醒推送到手机通知栏和手表和手环",
              "│  (Done)",
            ],
      );
      const head = t("version.release.head", {
        id: "V2",
        number: "0.1.0",
        type: t("version.type.y"),
        base: "0.0.1",
      });
      expect(stripAnsi(renderReleaseSummary({ ...summary, cards: [] }, 40)).split("\n")).toEqual([
        t("version.release.summary"),
        `│  ${head}`,
        `│  ${t("version.release.noCards")}`,
      ]);
      expect(stripAnsi(renderUncheckedGates(["手动回归"], 40)).split("\n")).toEqual([
        t("version.release.uncheckedGates"),
        "│  ○ 手动回归",
      ]);
    });
  },
);
