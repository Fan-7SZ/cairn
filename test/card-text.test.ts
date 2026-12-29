import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderToString } from "ink";
import { createElement as h } from "react";
import stripAnsi from "strip-ansi";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  openTriage,
  pressTriageKey,
  TriageBoardView,
  type TriageCandidate,
} from "../src/cli/render/views/box.tsx";
import { createCard, createEpic, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import type { CardRow } from "../src/store/db/cards.ts";
import { openDb } from "../src/store/db/db.ts";
import { addLink } from "../src/store/db/links.ts";
import { cairnPaths, cardPaths } from "../src/store/paths.ts";
import { writeCard } from "../src/store/schemas/card.ts";
import { initI18n, type Language, t } from "../src/utils/i18n.ts";
import { cairnInHome } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { trimFrame } from "./utils/frame.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { errorLine, failed, ok, success } from "./utils/result.ts";

// card、box、pool、epic 的文字在两种输出语言下: 真命令跑在临时 HOME 里, 全局 configure.json 先写好语言, 整句比对
// 测试进程的输出语言跟着切, 同一份预期中文、英文各比一次; 中文两格宽, 表格的列宽照实际排法中英各写一份

/** 建一个临时 HOME, 全局 configure.json 写成这种输出语言 */
function homeIn(language: Language): string {
  const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  mkdirSync(join(home, ".cairn_data"));
  writeFileSync(join(home, ".cairn_data", "configure.json"), JSON.stringify({ language }));
  return home;
}

// 未分组那段前面的横线
const SEP = "-".repeat(80);

describe.each([{ language: "zh-CN" as const }, { language: "en" as const }])(
  "card text when the output language is $language",
  ({ language }) => {
    const zh = language === "zh-CN";
    let fakeProject: FakeProject;
    let root: string;
    let home: string;

    beforeEach(() => {
      fakeProject = fakeInit();
      root = fakeProject.root;
      home = homeIn(language);
      initI18n(language);
    });

    afterEach(() => {
      initI18n("en");
      fakeProject.cleanup();
      rmSync(home, { recursive: true, force: true });
    });

    /** 在临时 HOME 里跑 cairn, 只要 stdout 的各行 */
    const lines = async (...args: string[]) =>
      (await cairnInHome(home, {}, root, ...args)).stdout.split("\n");

    it("pool ls: headers, type and state names, column widths by display width", async () => {
      const db = openDb(cairnPaths(root).db);
      const epic = createEpic(db, "食材库", "录入和过期提醒");
      db.prepare(
        "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
      ).run();
      createCard(db, root, { type: "debt", title: "列表滚动卡顿", epicId: epic, state: "pool" });
      createCard(db, root, { type: "story", title: "过期提醒推送", epicId: epic });
      db.prepare("UPDATE cards SET state = 'developing', version = 'V1' WHERE id = 'C2'").run();
      createCard(db, root, { type: "bug", title: "扫码识别不到", state: "pool" });
      addLink(db, "C3", "C2");
      addBlock(db, "C3", "C1");
      db.close();
      expect(await lines("pool", "ls")).toEqual(
        zh
          ? [
              ">  E1 食材库",
              "   录入和过期提醒",
              "",
              "│  编号  类型    标题          状态      版本  依赖   关联",
              "│",
              "│  C1    技术债  列表滚动卡顿   待办池",
              "│  C2    Story   过期提醒推送   开发中   V1           C3",
              "",
              SEP,
              "编号  类型  标题          状态      版本  依赖   关联",
              "",
              "C3    Bug   扫码识别不到   待办池         C1     C2",
              "",
            ]
          : [
              ">  E1 食材库",
              "   录入和过期提醒",
              "",
              "│  id  type       title         state         version  blocked by  links",
              "│",
              "│  C1  Tech Debt  列表滚动卡顿   In Pool",
              "│  C2  Story      过期提醒推送   Developing   V1                   C3",
              "",
              SEP,
              "id  type  title         state      version  blocked by  links",
              "",
              "C3  Bug   扫码识别不到   In Pool            C1          C2",
              "",
            ],
      );
    });

    // 标记了谁在核的卡片, 标签跟在状态后面
    it("pool ls and card show: who is checking a validating card, after the state", async () => {
      const db = openDb(cairnPaths(root).db);
      db.prepare(
        "INSERT INTO versions VALUES ('V4', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
      ).run();
      for (const title of ["导出 CSV", "账目搜索", "月度报表", "分类统计"]) {
        createCard(db, root, { type: "story", title });
      }
      db.prepare("UPDATE cards SET state = 'validating', version = 'V4'").run();
      for (const [id, who] of [
        ["C1", "agent"],
        ["C2", "subagent"],
        ["C3", "user"],
      ]) {
        db.prepare(`UPDATE cards SET assignee = '${who}' WHERE id = '${id}'`).run();
      }
      for (const result of ["passed", "failed"]) {
        const id = createCard(db, root, { type: "story", title: "预算提醒" });
        db.prepare(
          "UPDATE cards SET state = 'validating', version = 'V4', assignee = 'user', check_result = ? WHERE id = ?",
        ).run(result, id);
      }
      db.close();
      expect(await lines("pool", "ls")).toEqual(
        zh
          ? [
              SEP,
              "编号  类型   标题      状态                     版本  依赖   关联",
              "",
              "C1    Story  导出 CSV   确认中   agent          V4",
              "C2    Story  账目搜索   确认中   子 agent       V4",
              "C3    Story  月度报表   确认中   需要人工操作   V4",
              "C4    Story  分类统计   确认中                  V4",
              "C5    Story  预算提醒   确认中   核对通过       V4",
              "C6    Story  预算提醒   确认中   核对没通过     V4",
              "",
            ]
          : [
              SEP,
              "id  type   title     state                               version  blocked by  links",
              "",
              "C1  Story  导出 CSV   Validating   Agent                 V4",
              "C2  Story  账目搜索   Validating   Subagent              V4",
              "C3  Story  月度报表   Validating   Needs Manual Action   V4",
              "C4  Story  分类统计   Validating                         V4",
              "C5  Story  预算提醒   Validating   Checks Passed         V4",
              "C6  Story  预算提醒   Validating   Checks Failed         V4",
              "",
            ],
      );
      const head = async (id: string) => (await lines("card", "show", id))[0];
      const state = t("card.state.validating");
      const heads: (string | undefined)[] = [];
      for (const id of ["C1", "C2", "C3", "C4", "C5", "C6"]) heads.push(await head(id));
      expect(heads).toEqual([
        `C1 导出 CSV  ${state}   ${t("common.assignee.agent")}`,
        `C2 账目搜索  ${state}   ${t("common.assignee.subagent")}`,
        `C3 月度报表  ${state}   ${t("common.assignee.user")}`,
        `C4 分类统计  ${state}`,
        `C5 预算提醒  ${state}   ${t("common.assignee.passed")}`,
        `C6 预算提醒  ${state}   ${t("common.assignee.failed")}`,
      ]);
    });

    // 提示文字两种语言各比一次
    it("card assign says who the card is assigned to; refuses a card that is not validating; --help", async () => {
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { type: "story", title: "x" });
      createCard(db, root, { type: "story", title: "y" });
      db.prepare("UPDATE cards SET state = 'validating' WHERE id = 'C1'").run();
      db.prepare("UPDATE cards SET state = 'developing' WHERE id = 'C2'").run();
      db.close();
      const run = (...args: string[]) => cairnInHome(home, {}, root, "card", "assign", ...args);
      expect([
        await run("C1", "agent"),
        await run("C1", "subagent"),
        await run("C1", "user"),
        await run("C1", "user", "--passed"),
        await run("C1", "user", "--failed"),
        await run("C1", "agent", "--passed"),
        await run("C2", "agent"),
      ]).toEqual([
        success(t("card.assigned.agent", { id: "C1" })),
        success(t("card.assigned.subagent", { id: "C1" })),
        success(t("card.assigned.user", { id: "C1" })),
        success(t("card.assigned.passed", { id: "C1" })),
        success(t("card.assigned.failed", { id: "C1" })),
        failed(t("common.checkResult.needsUser")),
        failed(t("card.cannot.assign", { id: "C2", state: "developing", allowed: "validating" })),
      ]);
      // commander 按 80 列折行, 折行处换回一个空格再整句比
      const help = (await run("--help")).stdout.replace(/\s+/g, " ");
      expect(help).toBe(
        [
          "Usage: cairn card assign [options] <card> <who>",
          t("card.help.assign"),
          `Arguments: card ${t("card.help.cardId")}`,
          `who ${t("card.help.who")} (choices: "agent", "subagent", "user")`,
          `Options: --passed ${t("common.checkResult.help.passed")}`,
          `--failed ${t("common.checkResult.help.failed")}`,
          "-h, --help display help for command ",
        ].join(" "),
      );
    });

    it("pool ls: the empty hint and Epic … not found", async () => {
      expect(await cairnInHome(home, {}, root, "pool", "ls")).toEqual(ok(`${t("pool.empty")}\n`));
      expect(await cairnInHome(home, {}, root, "pool", "ls", "-e", "没有的")).toEqual(
        failed(t("epic.notFound", { id: "没有的" })),
      );
    });

    it("box ls: headers, type names, the links column; the empty hint", async () => {
      expect(await cairnInHome(home, {}, root, "box", "ls")).toEqual(ok(`${t("box.empty")}\n`));
      const db = openDb(cairnPaths(root).db);
      const epic = createEpic(db, "初始化与项目");
      createCard(db, root, { type: "bug", title: "init 在非空目录没拦住", epicId: epic });
      createCard(db, root, { type: "debt", title: "pool ls 的表格要处理中文宽度" });
      createCard(db, root, { title: "给 status 加颜色" });
      addLink(db, "C2", "C1");
      db.close();
      expect(await lines("box", "ls")).toEqual(
        zh
          ? [
              ">  E1 初始化与项目",
              "",
              "│  编号  类型  标题                   依赖   关联",
              "│",
              "│  C1    Bug   init 在非空目录没拦住         C2",
              "",
              SEP,
              "编号  类型    标题                          依赖   关联",
              "",
              "C2    技术债  pool ls 的表格要处理中文宽度         C1",
              "C3    —       给 status 加颜色",
              "",
            ]
          : [
              ">  E1 初始化与项目",
              "",
              "│  id  type  title                  blocked by  links",
              "│",
              "│  C1  Bug   init 在非空目录没拦住              C2",
              "",
              SEP,
              "id  type       title                         blocked by  links",
              "",
              "C2  Tech Debt  pool ls 的表格要处理中文宽度              C1",
              "C3  —          给 status 加颜色",
              "",
            ],
      );
    });

    it("card show: state and Locked badges, fact names, section names", async () => {
      const db = openDb(cairnPaths(root).db);
      const epic = createEpic(db, "会员");
      const c = createCard(db, root, { type: "spike", title: "要不要做会员", epicId: epic });
      const up = createCard(db, root, { type: "debt", title: "列表滚动卡顿" });
      const task = createTask(db, root, { cardId: c, title: "问问用户" }, "en");
      db.prepare(
        `UPDATE cards SET state = 'done', product_bound = 1, locked = 1 WHERE id = '${c}'`,
      ).run();
      db.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${task}'`).run();
      db.prepare(
        `INSERT INTO history (kind, object_id, from_state, to_state, message, at) VALUES ('card', '${c}', 'exploring', 'done', '不做', '2026-10-13T08:20:00.000Z')`,
      ).run();
      addBlock(db, c, up);
      addLink(db, c, up);
      db.close();
      const paths = cardPaths(root, c);
      writeCard(paths.json, {
        title: "要不要做会员",
        description: "先问清楚有没有人要",
        materials: [{ source: "https://example.com/research" }],
        acceptance: ["写清结论"],
      });
      const out = await lines("card", "show", c);
      expect(out.slice(0, 22)).toEqual([
        `${c} 要不要做会员  ${t("card.state.done")}   ${t("card.show.locked")}`,
        [
          `${t("card.show.fact.type")}: ${t("card.type.spike")}`,
          `${t("card.show.fact.version")}: product`,
          `${t("card.show.fact.epic")}: E1 会员`,
        ].join(" | "),
        "先问清楚有没有人要",
        "",
        t("card.show.section.materials"),
        "│  https://example.com/research",
        "",
        t("card.show.section.acceptance"),
        "│  1. 写清结论",
        "",
        t("card.show.section.tasks"),
        `│  ${task} 问问用户 (${t("task.state.done")})`,
        "",
        t("card.show.section.dependencies"),
        `│  └─ ${up} 列表滚动卡顿`,
        `│     └─  ${c} 要不要做会员`,
        "",
        t("card.show.section.links"),
        `│  ${up} 列表滚动卡顿`,
        "",
        t("card.show.section.history"),
        expect.stringMatching(
          new RegExp(
            `^│ {2}\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} {2}${t("card.state.exploring")} → ${t("card.state.done")} {2}不做$`,
          ),
        ),
      ]);
      expect(out.slice(22)).toEqual(["", paths.json, ""]);
    });

    it("refuses a move from the wrong state with the sentence of that move", async () => {
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { type: "story", title: "x", state: "pool" });
      db.prepare(
        "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
      ).run();
      createCard(db, root, { type: "story", title: "y" });
      db.prepare("UPDATE cards SET state = 'ready' WHERE id = 'C2'").run();
      db.close();
      const refusal = async (...args: string[]) =>
        (await cairnInHome(home, {}, root, ...args)).stderr;
      expect([
        await refusal("card", "refine", "C2"),
        await refusal("card", "ready", "C1"),
        await refusal("card", "pick", "C1", "-i", "V1"),
        await refusal("card", "dev", "C1"),
        await refusal("card", "validate", "C1"),
        await refusal("card", "done", "C1", "-m", "x"),
        await refusal("card", "delay", "C1", "-m", "x"),
      ]).toEqual(
        [
          t("card.cannot.refine", { id: "C2", state: "ready", allowed: "pool" }),
          t("card.cannot.ready", { id: "C1", state: "pool", allowed: "refining" }),
          t("card.cannot.pick", { id: "C1", state: "pool", allowed: "ready" }),
          t("card.cannot.dev", { id: "C1", state: "pool", allowed: "discussing" }),
          t("card.cannot.validate", {
            id: "C1",
            state: "pool",
            allowed: "developing | validating",
          }),
          t("card.cannot.finish", { id: "C1", state: "pool", allowed: "validating" }),
          t("card.cannot.delay", {
            id: "C1",
            state: "pool",
            allowed: "discussing | developing | validating | exploring",
          }),
        ].map((text) => `${errorLine(text)}\n`),
      );
    }, 30_000);

    describe("prompts in a real terminal", () => {
      let term: PtyTerminal;

      beforeEach(() => {
        term = openPty(100, 24, { HOME: home });
      });

      afterEach(() => {
        term.dispose();
      });

      it("pool add asks for the title, then the type with the type names", async () => {
        term.run(root, "pool", "add");
        await term.waitFor(t("pool.titleQuestion"));
        await term.press("x\r");
        await term.waitFor(t("card.typeQuestion"));
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          "│",
          `◇  ${t("pool.titleQuestion")}`,
          "│  x",
          "│",
          `◆  ${t("card.typeQuestion")}`,
          `│  ● ${t("card.type.story")}`,
          `│  ○ ${t("card.type.bug")}`,
          `│  ○ ${t("card.type.debt")}`,
          `│  ○ ${t("card.type.spike")}`,
          // clack 自己写的操作提示, 写死英文
          "│  ↑/↓ to navigate • Enter: confirm",
          "└",
        ]);
      });

      it("box add -e asks before creating a new epic, Yes / No in the output language", async () => {
        term.run(root, "box", "add", "x", "-t", "story", "-e", "视图");
        const question = t("epic.newEpicQuestion", { name: "视图" });
        await term.waitFor(question);
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          "│",
          `◆  ${question}`,
          `│  ● ${t("common.yes")} / ○ ${t("common.no")}`,
          "└",
        ]);
        await term.press("n");
        expect(await term.exited()).toBe(1);
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          "│",
          `◇  ${question}`,
          `│  ${t("common.no")}`,
          `└  ${t("common.prompt.cancelled")}`,
        ]);
      });
    });
  },
);

/** box triage 的候选卡: C1 没类型, C2 技术债在分组里 */
function triageCandidates(): TriageCandidate[] {
  const row = (id: string, type: CardRow["type"], epic_id: string | null): CardRow => ({
    id,
    type,
    state: "inbox",
    epic_id,
    version: null,
    product_bound: 0,
    locked: 0,
    confirmed_on: null,
    dup_of: null,
    created_at: "2026-10-13T00:00:00.000Z",
    updated_at: "2026-10-13T00:00:00.000Z",
    assignee: null,
    check_result: null,
  });
  return [
    { card: { title: "给 status 加颜色" }, row: row("C1", null, null), epic: null },
    {
      card: { title: "pool ls 的表格要处理中文宽度", description: "中文两格宽" },
      row: row("C2", "debt", "E1"),
      epic: { id: "E1", name: "视图" },
    },
  ];
}

describe("box triage board in Chinese", () => {
  // 进程内画一帧: 输出语言是中文时页头、卡片的标签、按键提示和选类型条都是中文, 按显示宽度折行
  beforeEach(() => {
    initI18n("zh-CN");
  });

  afterEach(() => {
    initI18n("en");
  });

  const draw = (state: ReturnType<typeof openTriage>, columns = 60) =>
    trimFrame(
      stripAnsi(
        renderToString(h(TriageBoardView, { state, candidates: triageCandidates(), rows: 40 }), {
          columns,
        }),
      ),
    ).split("\n");

  it("draws the head, the card labels and the pick hints", () => {
    const state = ["right", "space"].reduce(
      (s, key) => pressTriageKey(s, key as "right" | "space"),
      openTriage(triageCandidates()),
    );
    expect(draw(state)).toEqual([
      "过目收件箱",
      "已挑中 1/2",
      "─".repeat(56),
      "",
      " C1    C2",
      "",
      "C2 pool ls 的表格要处理中文宽度  技术债   已挑中",
      "| 分组: E1 视图",
      "| 描述: 中文两格宽",
      "",
      "─".repeat(56),
      "← → 切换   ↑ ↓ 滚动   空格 挑中 / 取消   Enter 结束",
      "Esc 退出",
    ]);
  });

  it("draws 无 for a missing epic and description, and the type selector", () => {
    const state = pressTriageKey(openTriage(triageCandidates()), "space");
    // 这一帧没有折行, 只看文字; 整帧的排法在上一条
    expect(draw(state).slice(6)).toEqual([
      "C1 给 status 加颜色 —",
      `| ${t("box.triage.epic")}: ${t("box.triage.unset")}`,
      `| ${t("box.triage.description")}: ${t("box.triage.unset")}`,
      "",
      "─".repeat(56),
      [
        `${t("box.triage.selectType")}  ${t("card.type.story")}`,
        t("card.type.bug"),
        t("card.type.debt"),
        t("card.type.spike"),
        t("box.triage.dismiss"),
      ].join("   "),
      [t("box.triage.hint.choose"), t("box.triage.hint.confirm"), t("box.triage.hint.quit")].join(
        "   ",
      ),
    ]);
  });
});
