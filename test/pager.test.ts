import { writeFileSync } from "node:fs";
import stringWidth from "string-width";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard, createEpic, createTask } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths, cardPaths } from "../src/store/paths.ts";
import { writeCard } from "../src/store/schemas/card.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { successLine, warnLine } from "./utils/result.ts";

// 测命令的输出在终端里超过一屏时交给 pager: 伪终端跑真的 cairn 和系统的 less
// 父进程可能带 PAGER、LESS (oh-my-zsh 设 PAGER=less、LESS=-R), 每条用例都显式设或删这两个

const COLS = 80;
const ROWS = 24;
/** 两屏的行数, 超过一屏 */
const LONG = ROWS * 2;
/** 一屏放得下 */
const SHORT = 3;

type Ls = "pool" | "task" | "box";

/** 造 n 行数据: pool 是待办池里的卡片, box 是收件箱里的卡片, task 是一张卡片下待开始的 Task */
function seed(root: string, ls: Ls, n: number, title = (i: number) => `第 ${i} 条`): void {
  const db = openDb(cairnPaths(root).db);
  switch (ls) {
    case "task": {
      const cardId = createCard(db, root, { type: "story", title: "拆好的卡", state: "pool" });
      for (let i = 1; i <= n; i++) createTask(db, root, { cardId, title: title(i) }, "en");
      break;
    }
    case "pool":
    case "box":
      for (let i = 1; i <= n; i++) {
        const state = ls === "pool" ? "pool" : "inbox";
        createCard(db, root, { type: "story", title: title(i), state });
      }
      break;
  }
  db.close();
}

/** 去掉末尾的空行 */
function dropTrailingEmpty(lines: string[]): string[] {
  const out = [...lines];
  while (out.length > 0 && out[out.length - 1] === "") out.pop();
  return out;
}

/** 每行去掉行尾空格, 再去掉末尾的空行 */
function tidy(lines: string[]): string[] {
  return dropTrailingEmpty(lines.map((line) => line.trimEnd()));
}

/** 直接打印的输出: cairn() 没有终端 */
async function direct(root: string, ...args: string[]): Promise<string[]> {
  const { stdout, status } = await cairn(root, ...args);
  expect(status).toBe(0);
  return tidy(stdout.split("\n"));
}

/** 不设 PAGER、LESS */
const DEFAULT_ENV = { PAGER: undefined, LESS: undefined };
/** 只设 LESS=-R (用户本机 oh-my-zsh 的设置) */
const LESS_R_ENV = { PAGER: undefined, LESS: "-R" };

/** less 按一次 → 往右挪半屏 */
const HALF = COLS / 2;
/** 程序要应用光标键模式, less 开了它, 真终端按 → ← 发的是 ESC O C / ESC O D */
const RIGHT = "\x1bOC";
const LEFT = "\x1bOD";

const widest = (lines: string[]) => Math.max(...lines.map((line) => stringWidth(line)));

/** 一行里第 from 到第 to 格 (不含 to, 按显示宽度数); 宽字符跨在切口上时 less 怎么画没测过, 数据要避开 */
function cells(line: string, from: number, to = Number.POSITIVE_INFINITY): string {
  let out = "";
  let x = 0;
  for (const ch of line) {
    const w = stringWidth(ch);
    expect((x < from && x + w > from) || (x < to && x + w > to)).toBe(false);
    if (x >= from && x < to) out += ch;
    x += w;
  }
  return out;
}

/** less -S 里的一屏: 每行从第 from 格起, 比屏幕宽的留前 cols - 1 格, 最后一格是 > */
function chopped(lines: string[], from: number, cols = COLS): string[] {
  return lines.slice(0, ROWS - 1).map((line) => {
    const rest = cells(line, from);
    return stringWidth(rest) > cols ? `${cells(rest, 0, cols - 1)}>` : rest;
  });
}

/** task ls 三列的看板宽度: 每列 38 格, 加两道分隔 */
const BOARD = 120;
/** task ls -a 五列的看板宽度 */
const BOARD_ALL = 202;
/** 窄终端: 比 task ls 的一列还窄 */
const NARROW = 20;

describe("pool ls and task ls hand long output to the pager in a terminal", () => {
  let fakeProject: FakeProject;
  let term: PtyTerminal | undefined;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    term?.dispose();
    term = undefined;
    fakeProject.cleanup();
  });

  /** 开 80×24 的终端, 在项目里起 cairn <args> */
  function start(env: NodeJS.ProcessEnv, ...args: string[]): PtyTerminal {
    return startIn(COLS, env, ...args);
  }

  /** 开 cols×24 的终端, 在项目里起 cairn <args> */
  function startIn(cols: number, env: NodeJS.ProcessEnv, ...args: string[]): PtyTerminal {
    // less 按 locale 认字符集, 不是 UTF-8 时中文显示成 <E7><AC><AC>
    term = openPty(cols, ROWS, { LC_ALL: "en_US.UTF-8", ...env });
    term.run(fakeProject.root, ...args);
    return term;
  }

  /** 当前屏幕, 每行去掉行尾空格 */
  function shown(terminal: PtyTerminal): string[] {
    return terminal.screen().map((line) => line.trimEnd());
  }

  // 上色时徽章后面的空格在转义码里, 终端里留着, 管道里被 Ink 去掉; 两边都去掉行尾空格再比
  /** 普通屏缓冲区里的内容 */
  function printed(terminal: PtyTerminal): string[] {
    return tidy(terminal.buffer());
  }

  /**
   * cols 格宽的终端里不翻页 (PAGER=cat) 打出的内容; task ls 没有终端时上下排, 终端里的看板要在终端里拿
   * 终端不能比内容窄: 软折的行接回去时, 折处的行尾空格已经去掉了
   */
  async function inTerminal(cols: number, ...args: string[]): Promise<string[]> {
    const terminal = openPty(cols, ROWS, { LC_ALL: "en_US.UTF-8", PAGER: "cat", LESS: undefined });
    try {
      terminal.run(fakeProject.root, ...args);
      expect(await terminal.exited()).toBe(0);
      return printed(terminal);
    } finally {
      terminal.dispose();
    }
  }

  for (const [name, env] of [
    ["PAGER and LESS unset", DEFAULT_ENV],
    ["LESS=-R", LESS_R_ENV],
  ] as const) {
    it(`pool ls opens less for long output and keeps that screen after q (${name})`, async () => {
      const { root } = fakeProject;
      seed(root, "pool", LONG);
      const all = await direct(root, "pool", "ls");
      expect(all.length).toBeGreaterThan(ROWS);

      const terminal = start(env, "pool", "ls");
      // 第一屏的最后一行内容, 底行是 less 的提示
      await terminal.waitFor(all[ROWS - 2]);
      expect(terminal.screen().map((line) => line.trimEnd())).toEqual([
        ...all.slice(0, ROWS - 1),
        ":",
      ]);

      await terminal.press("q");
      expect(await terminal.exited()).toBe(0);
      expect(printed(terminal)).toEqual(all.slice(0, ROWS - 1));
    });

    it(`pool ls prints short output without waiting for a key (${name})`, async () => {
      const { root } = fakeProject;
      seed(root, "pool", SHORT);
      const all = await direct(root, "pool", "ls");

      const terminal = start(env, "pool", "ls");
      expect(await terminal.exited()).toBe(0);
      expect(printed(terminal)).toEqual(all);
    });

    it(`task ls opens less with the 120-cell board chopped at the edge, scrolls to Verifying and keeps that screen after q (${name})`, async () => {
      seed(fakeProject.root, "task", LONG);
      // 三列每列 38 格, 和 120 格宽的终端里画出来的一样
      const all = await inTerminal(BOARD, "task", "ls");
      expect(all.length).toBeGreaterThan(ROWS);
      expect(widest(all)).toBe(BOARD);
      const first = chopped(all, 0);
      // 看板每一行都比 80 格宽, 最后一格是 >
      expect(first.every((line) => line.endsWith(">"))).toBe(true);

      const terminal = start(env, "task", "ls");
      await terminal.waitFor(first[ROWS - 2]);
      expect(shown(terminal)).toEqual([...first, ":"]);

      await terminal.press(RIGHT);
      const right = chopped(all, HALF);
      expect(right[0]).toMatch(new RegExp(`│ ${t("task.state.verifying")}$`));
      expect(shown(terminal)).toEqual([...right, ":"]);

      await terminal.press(LEFT);
      expect(shown(terminal)).toEqual([...first, ":"]);

      await terminal.press("q");
      expect(await terminal.exited()).toBe(0);
      expect(printed(terminal)).toEqual(first);
    });

    it(`task ls stays in less at (END) when a short board is wider than the terminal (${name})`, async () => {
      seed(fakeProject.root, "task", SHORT);
      const all = await inTerminal(BOARD, "task", "ls");
      expect(all.length).toBeLessThan(ROWS);
      expect(widest(all)).toBe(BOARD);
      const first = chopped(all, 0);

      const terminal = start(env, "task", "ls");
      await terminal.waitFor("(END)");
      const below = Array.from({ length: ROWS - all.length - 1 }, () => "");
      expect(shown(terminal)).toEqual([...first, "(END)", ...below]);

      await terminal.press("q");
      expect(await terminal.exited()).toBe(0);
      expect(printed(terminal)).toEqual(first);
    });
  }

  it("task ls -a in a 20-column terminal opens less with the 202-cell board, no error", async () => {
    seed(fakeProject.root, "task", SHORT);
    // 五列每列 38 格, 和 202 格宽的终端里画出来的一样
    const all = await inTerminal(BOARD_ALL, "task", "ls", "-a");
    expect(widest(all)).toBe(BOARD_ALL);
    const first = chopped(all, 0, NARROW);

    const terminal = startIn(NARROW, DEFAULT_ENV, "task", "ls", "-a");
    await terminal.waitFor("(END)");
    const below = Array.from({ length: ROWS - all.length - 1 }, () => "");
    expect(shown(terminal)).toEqual([...first, "(END)", ...below]);

    await terminal.press("q");
    expect(await terminal.exited()).toBe(0);
  });

  it("PAGER=cat prints the whole output with no option error", async () => {
    const { root } = fakeProject;
    seed(root, "pool", LONG);
    const all = await direct(root, "pool", "ls");

    const terminal = start({ PAGER: "cat", LESS: undefined }, "pool", "ls");
    expect(await terminal.exited()).toBe(0);
    expect(printed(terminal)).toEqual(all);
  });

  it("a PAGER that does not exist prints the whole output with no error", async () => {
    const { root } = fakeProject;
    seed(root, "pool", LONG);
    const all = await direct(root, "pool", "ls");

    const terminal = start({ PAGER: "cairn-no-such-pager", LESS: undefined }, "pool", "ls");
    expect(await terminal.exited()).toBe(0);
    expect(printed(terminal)).toEqual(all);
  });

  it("a pager that quits before reading more than 64KB leaves no EPIPE", async () => {
    const { root } = fakeProject;
    seed(root, "pool", 30, (i) => `${i} ${"长".repeat(1000)}`);
    const { stdout } = await cairn(root, "pool", "ls");
    expect(Buffer.byteLength(stdout)).toBeGreaterThan(64 * 1024);

    const terminal = start({ PAGER: "true", LESS: undefined }, "pool", "ls");
    expect(await terminal.exited()).toBe(0);
    expect(printed(terminal)).toEqual([]);
  });

  it("an agent gets the whole output without less", async () => {
    const { root } = fakeProject;
    seed(root, "pool", LONG);
    const all = await direct(root, "pool", "ls");

    const terminal = start({ ...DEFAULT_ENV, AI_AGENT: "x" }, "pool", "ls");
    expect(await terminal.exited()).toBe(0);
    expect(printed(terminal)).toEqual(all);
  });

  it("task ls for an agent in a terminal is one section per state like without a terminal, without less", async () => {
    const { root } = fakeProject;
    seed(root, "task", LONG);
    const rule = "─".repeat(80);
    const sections = [
      t("task.state.todo"),
      rule,
      `C1 拆好的卡  ${t("card.type.story")}`,
      ...Array.from({ length: LONG }, (_, i) => `│  T${i + 1} 第 ${i + 1} 条`),
      "",
      t("task.state.doing"),
      rule,
      "—",
      "",
      t("task.state.verifying"),
      rule,
      "—",
    ];
    expect(await direct(root, "task", "ls")).toEqual(sections);

    const terminal = start({ ...DEFAULT_ENV, AI_AGENT: "test-agent" }, "task", "ls");
    expect(await terminal.exited()).toBe(0);
    expect(printed(terminal)).toEqual(sections);
  });

  it("task ls in a terminal without an agent is still the board side by side", async () => {
    seed(fakeProject.root, "task", SHORT);
    expect(await inTerminal(BOARD, "task", "ls")).toEqual([
      "Todo                                   │ Doing                                  │ Verifying",
      "───────────────────────────────────────┼────────────────────────────────────────┼───────────────────────────────────────",
      "C1 拆好的卡  Story                     │ —                                      │ —",
      "│  T1 第 1 条                          │                                        │",
      "│  T2 第 2 条                          │                                        │",
      "│  T3 第 3 条                          │                                        │",
    ]);
  });

  it("box ls opens less for long output too", async () => {
    const { root } = fakeProject;
    seed(root, "box", LONG);
    const all = await direct(root, "box", "ls");
    expect(all.length).toBeGreaterThan(ROWS);

    const terminal = start(DEFAULT_ENV, "box", "ls");
    await terminal.waitFor(all[ROWS - 2]);
    expect(terminal.screen().map((line) => line.trimEnd())).toEqual([
      ...all.slice(0, ROWS - 1),
      ":",
    ]);

    await terminal.press("q");
    expect(await terminal.exited()).toBe(0);
    expect(printed(terminal)).toEqual(all.slice(0, ROWS - 1));
  });
});

/** 小屏的行数: 几行的输出也超过一屏 */
const SMALL = 8;
/** 放得下临时目录里的路径, 路径不折行 */
const WIDE = 200;

describe("commands that do not ask hand long output to the pager in a terminal", () => {
  let fakeProject: FakeProject;
  let term: PtyTerminal | undefined;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    term?.dispose();
    term = undefined;
    fakeProject.cleanup();
  });

  /** 开 80×8 的终端, 在项目里起 cairn <args> */
  function start(env: NodeJS.ProcessEnv, ...args: string[]): PtyTerminal {
    return startIn(COLS, env, ...args);
  }

  /** 开 cols×8 的终端, 在项目里起 cairn <args> */
  function startIn(cols: number, env: NodeJS.ProcessEnv, ...args: string[]): PtyTerminal {
    term = openPty(cols, SMALL, { LC_ALL: "en_US.UTF-8", ...env });
    term.run(fakeProject.root, ...args);
    return term;
  }

  /** 造一张卡; long 时 materials、验收标准多到超过小屏 */
  function card(state: "inbox" | "pool", long: boolean): string {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const id = createCard(db, root, { type: "story", title: "长卡", state });
    db.close();
    if (long) {
      writeCard(cardPaths(root, id).json, {
        title: "长卡",
        materials: [
          { source: "m1" },
          { source: "m2" },
          { source: "m3" },
          { source: "m4" },
          { source: "m5" },
        ],
        acceptance: Array.from({ length: 10 }, (_, i) => `第 ${i + 1} 条验收`),
      });
    }
    return id;
  }

  /** 当前屏幕, 每行去掉行尾空格 (反色徽章后面的空格 xterm 不当空白去掉) */
  function shown(terminal: PtyTerminal): string[] {
    return terminal.screen().map((line) => line.trimEnd());
  }

  /** 等 less 打开: 屏幕上是输出的第一屏, 底行是提示 : */
  async function expectFirstScreen(terminal: PtyTerminal, all: string[]): Promise<void> {
    expect(all.length).toBeGreaterThan(SMALL);
    await terminal.waitFor(all[SMALL - 2]);
    expect(shown(terminal)).toEqual([...all.slice(0, SMALL - 1), ":"]);
  }

  it("card show opens less for a long card and keeps that screen after q", async () => {
    const { root } = fakeProject;
    const id = card("pool", true);
    const all = await direct(root, "card", "show", id);

    const terminal = start(DEFAULT_ENV, "card", "show", id);
    await expectFirstScreen(terminal, all);

    await terminal.press("q");
    expect(await terminal.exited()).toBe(0);
    expect(tidy(terminal.buffer())).toEqual(all.slice(0, SMALL - 1));
  });

  it("card show prints a short card without waiting for a key", async () => {
    const { root } = fakeProject;
    const id = card("pool", false);
    const all = await direct(root, "card", "show", id);

    const terminal = startIn(WIDE, DEFAULT_ENV, "card", "show", id);
    expect(await terminal.exited()).toBe(0);
    expect(tidy(terminal.buffer())).toEqual(all);
  });

  for (const [show, state] of [
    ["box", "pool"],
    ["pool", "inbox"],
  ] as const) {
    it(`${show} show of a card in the ${state} puts the Warn on the last line in less`, async () => {
      const { root } = fakeProject;
      const id = card(state, true);
      const all = await direct(root, show, "show", id);
      const warn = show === "box" ? t("box.notInBox", { id }) : t("pool.stillInBox", { id });
      expect(all.at(-1)).toBe(warnLine(warn));

      const terminal = start(DEFAULT_ENV, show, "show", id);
      await expectFirstScreen(terminal, all);

      await terminal.press("G");
      expect(shown(terminal).slice(-2)).toEqual([all.at(-1), "(END)"]);

      await terminal.press("q");
      expect(await terminal.exited()).toBe(0);
    });
  }

  it("lint opens less for long output and still exits 1 after q", async () => {
    const { root } = fakeProject;
    const ids = Array.from({ length: SMALL }, () => card("pool", false));
    writeFileSync(cardPaths(root, ids[ids.length - 1]).json, "{");
    const { stdout, status } = await cairn(root, "lint", ...ids);

    const terminal = start(DEFAULT_ENV, "lint", ...ids);
    await expectFirstScreen(terminal, tidy(stdout.split("\n")));

    await terminal.press("q");
    expect(await terminal.exited()).toBe(1);
    expect(status).toBe(1);
  });

  it("card acceptance add opens less when the list is long", async () => {
    const { root } = fakeProject;
    const id = card("pool", true);
    const all = [...(await direct(root, "card", "acceptance", "ls", id)), "11  新的一条"];

    const terminal = start(DEFAULT_ENV, "card", "acceptance", "add", id, "新的一条");
    await expectFirstScreen(terminal, all);

    await terminal.press("q");
    expect(await terminal.exited()).toBe(0);
    expect(await direct(root, "card", "acceptance", "ls", id)).toEqual(all);
  });

  it("config ls opens less", async () => {
    const { root } = fakeProject;
    const all = await direct(root, "config", "ls");

    const terminal = start(DEFAULT_ENV, "config", "ls");
    await expectFirstScreen(terminal, all);

    await terminal.press("q");
    expect(await terminal.exited()).toBe(0);
  });

  for (const add of ["box", "pool"] as const) {
    it(`${add} add asks in some cases, so it prints long output without less`, async () => {
      const { root } = fakeProject;
      const by = card("pool", false);
      const targets = Array.from({ length: SMALL }, () => card("pool", false));
      const links = targets.flatMap((target) => ["-l", target]);

      const terminal = start(DEFAULT_ENV, add, "add", "新卡", "-t", "story", "-b", by, ...links);
      expect(await terminal.exited()).toBe(0);
      const id = `C${SMALL + 2}`;
      expect(tidy(terminal.buffer())).toEqual([
        successLine(add === "box" ? t("box.added", { id }) : t("pool.added", { id })),
        `  ${cardPaths(root, id).json}`,
        successLine(
          t("common.relations.blocked", { object: t("common.object.card"), id, blocker: by }),
        ),
        ...targets.map((target) =>
          successLine(
            t("common.relations.linked", { object: t("common.object.card"), id, target }),
          ),
        ),
      ]);
    });
  }

  it("--help prints without less", async () => {
    const { root } = fakeProject;
    const all = await direct(root, "card", "--help");
    expect(all.length).toBeGreaterThan(SMALL);

    const terminal = start(DEFAULT_ENV, "card", "--help");
    expect(await terminal.exited()).toBe(0);
    expect(tidy(terminal.buffer())).toEqual(all);
  });

  it("an error prints without less", async () => {
    const { root } = fakeProject;
    const { stderr, status } = await cairn(root, "card", "show", "C999");
    expect(status).not.toBe(0);

    const terminal = start(DEFAULT_ENV, "card", "show", "C999");
    expect(await terminal.exited()).toBe(status);
    expect(tidy(terminal.buffer())).toEqual(tidy(stderr.split("\n")));
  });

  for (const [name, env] of [
    ["PAGER=cat", { PAGER: "cat", LESS: undefined }],
    ["a PAGER that does not exist", { PAGER: "cairn-no-such-pager", LESS: undefined }],
    ["an agent", { ...DEFAULT_ENV, AI_AGENT: "x" }],
  ] as const) {
    it(`card show prints a long card whole for ${name}`, async () => {
      const { root } = fakeProject;
      const id = card("pool", true);
      const all = await direct(root, "card", "show", id);
      expect(all.length).toBeGreaterThan(SMALL);

      const terminal = startIn(WIDE, env, "card", "show", id);
      expect(await terminal.exited()).toBe(0);
      expect(tidy(terminal.buffer())).toEqual(all);
    });
  }
});

/** 一段 ASCII 文字, words 个 word 加首尾, 约 words × 5 + 10 格 */
const wideText = (i: number, words: number) => `wide ${i} ${"word ".repeat(words)}end`;

describe("pool ls, box ls and epic ls scroll sideways in less when wider than the terminal", () => {
  let fakeProject: FakeProject;
  let term: PtyTerminal | undefined;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    term?.dispose();
    term = undefined;
    fakeProject.cleanup();
  });

  /** 开 80×24 的终端, 在项目里起 cairn <args> */
  function start(env: NodeJS.ProcessEnv, ...args: string[]): PtyTerminal {
    term = openPty(COLS, ROWS, { LC_ALL: "en_US.UTF-8", ...env });
    term.run(fakeProject.root, ...args);
    return term;
  }

  /**
   * 造 n 行比 80 格宽的数据: pool、box 是卡片标题, epic 是分组描述
   * 长度按各条命令另外几列的宽度取: 数据行比 80 格宽, 整张表不到 120 格, 按 120 格排时不折行, 和没有终端时一样
   */
  function seedWide(ls: "pool" | "box" | "epic", n: number): void {
    const { root } = fakeProject;
    switch (ls) {
      case "pool":
        seed(root, "pool", n, (i) => wideText(i, 11));
        break;
      case "box":
        seed(root, "box", n, (i) => wideText(i, 14));
        break;
      case "epic": {
        const db = openDb(cairnPaths(root).db);
        for (let i = 1; i <= n; i++) createEpic(db, `epic ${i}`, wideText(i, 11));
        db.close();
        break;
      }
    }
  }

  /** 当前屏幕, 每行去掉行尾空格 */
  function shown(terminal: PtyTerminal): string[] {
    return terminal.screen().map((line) => line.trimEnd());
  }

  /** 普通屏缓冲区里的内容 */
  function printed(terminal: PtyTerminal): string[] {
    return tidy(terminal.buffer());
  }

  for (const ls of ["pool", "box", "epic"] as const) {
    it(`${ls} ls chops wide lines with > and scrolls right and left`, async () => {
      seedWide(ls, LONG);
      const all = await direct(fakeProject.root, ls, "ls");
      expect(all.length).toBeGreaterThan(ROWS);
      expect(widest(all)).toBeGreaterThan(COLS);
      const first = chopped(all, 0);

      const terminal = start(DEFAULT_ENV, ls, "ls");
      await terminal.waitFor(first[ROWS - 2]);
      expect(shown(terminal)).toEqual([...first, ":"]);

      await terminal.press(RIGHT);
      expect(shown(terminal)).toEqual([...chopped(all, HALF), ":"]);

      await terminal.press(LEFT);
      expect(shown(terminal)).toEqual([...first, ":"]);

      await terminal.press("q");
      expect(await terminal.exited()).toBe(0);
      expect(printed(terminal)).toEqual(first);
    });
  }

  it("epic ls stays in less at (END) when a few lines are wider than the terminal", async () => {
    seedWide("epic", SHORT);
    const all = await direct(fakeProject.root, "epic", "ls");
    expect(widest(all)).toBeGreaterThan(COLS);

    const terminal = start(DEFAULT_ENV, "epic", "ls");
    await terminal.waitFor("(END)");
    const below = Array.from({ length: ROWS - all.length - 1 }, () => "");
    expect(shown(terminal)).toEqual([...chopped(all, 0), "(END)", ...below]);

    await terminal.press("q");
    expect(await terminal.exited()).toBe(0);
  });

  it("pool ls, box ls and epic ls keep rows wider than 120 whole without a terminal", async () => {
    const { root } = fakeProject;
    const long = wideText(1, 24);
    seed(root, "pool", 1, () => long);
    seed(root, "box", 1, () => long);
    const db = openDb(cairnPaths(root).db);
    createEpic(db, "epic 1", long);
    db.close();

    expect(await direct(root, "pool", "ls")).toEqual([
      "-".repeat(80),
      `id  type   ${"title".padEnd(long.length)}  state      version  blocked by  links`,
      "",
      `C1  Story  ${long}   In Pool`,
    ]);
    expect(await direct(root, "box", "ls")).toEqual([
      "-".repeat(80),
      `id  type   ${"title".padEnd(long.length)}  blocked by  links`,
      "",
      `C2  Story  ${long}`,
    ]);
    expect(await direct(root, "epic", "ls")).toEqual([
      `id  name    ${"description".padEnd(long.length)}  cards`,
      "",
      `E1  epic 1  ${long}  0`,
    ]);
  });

  it("lint prints a problem line wider than the terminal whole, without less", async () => {
    const { root } = fakeProject;
    seed(root, "pool", 1);
    writeFileSync(
      cardPaths(root, "C1").json,
      JSON.stringify({ title: "x", [wideText(1, 14).replaceAll(" ", "_")]: 1 }),
    );
    const { stdout, status } = await cairn(root, "lint", "C1");
    expect(status).toBe(1);
    const all = tidy(stdout.split("\n"));
    expect(widest(all)).toBeGreaterThan(COLS);

    const terminal = start(DEFAULT_ENV, "lint", "C1");
    expect(await terminal.exited()).toBe(1);
    expect(printed(terminal)).toEqual(all);
  });

  it("card set prints a result line wider than the terminal whole, without less", async () => {
    const { root } = fakeProject;
    seed(root, "pool", 1);
    const title = wideText(1, 14).replaceAll(" ", "-");

    const terminal = start(DEFAULT_ENV, "card", "set", "C1", "-n", title);
    expect(await terminal.exited()).toBe(0);
    expect(printed(terminal)).toEqual([
      successLine(
        t("common.updated", {
          subject: t("card.subject", { id: "C1" }),
          changes: `title → ${title}`,
        }),
      ),
    ]);
  });
});
