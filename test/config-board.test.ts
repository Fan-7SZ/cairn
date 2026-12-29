import { type Key, renderToString } from "ink";
import pc from "picocolors";
import { createElement as h } from "react";
import stringWidth from "string-width";
import stripAnsi from "strip-ansi";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderChanges } from "../src/cli/render/config.ts";
import {
  type BoardKey,
  ConfigApp,
  type ConfigBoard,
  ConfigBoardView,
  type ConfigState,
  openConfig,
  pressApplyKey,
  pressConfigKey,
  pressKey,
  readKey,
  renderConfigList,
} from "../src/cli/render/views/config.tsx";
import {
  COMMAND_GROUPS,
  currentLevels,
  DEFAULTS,
  type Levels,
  resetChanges,
  setChange,
  shownLevels,
} from "../src/domain/permissions.ts";
import type { Settings, SettingsChanges } from "../src/services/config.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { trimFrame } from "./utils/frame.ts";
import { DOWN, ENTER, ESC, LEFT, RIGHT, renderInk, SHIFT_TAB, TAB, UP } from "./utils/ink.ts";

// cairn config 的看板 (用 Ink 画): 改动对象、按键之后的状态、每一帧的画面; 光标由 Ink 的焦点记, 不在第一条时开看板按键走过去
// 画面用 stripAnsi 比完整文本, 颜色和粗体不剥颜色单独比
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设; picocolors 强制上色 (照 board.test.ts), 拼期望的颜色
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
  // 横线最宽到终端宽, 测试进程没有终端; 帧最宽画到 120
  process.stdout.columns = 120;
});
vi.mock("picocolors", async (importOriginal) => {
  const pc = await importOriginal<typeof import("picocolors")>();
  return { default: pc.createColors(true) };
});

const { bold, green, red, yellow } = pc;

/** 按给的宽高把看板刚画出来的一帧 (光标在当前组的第一条) 画成字符串, 去掉末尾的空行 */
function renderConfigBoard(
  state: ConfigState,
  { columns, rows }: { columns: number; rows: number },
): string {
  const view = h(ConfigBoardView, { state, rows, press: () => {} });
  return trimFrame(renderToString(view, { columns }));
}

/** 打开时已经改过两项: card pick 改成 ask, task done 改成 ask */
const saved: Levels = currentLevels({ "card pick": "ask", "task done": "ask" });

describe("change object", () => {
  it("records a level that differs from the opened one", () => {
    expect(setChange(saved, {}, "card refine", "deny")).toEqual({ "card refine": "deny" });
  });

  it("drops an item set back to the opened value, not the default", () => {
    const changes = setChange(saved, {}, "card pick", "deny");
    expect(changes).toEqual({ "card pick": "deny" });
    // deny 是默认值, 但打开时是 ask: 设回 ask 才算没改
    expect(setChange(saved, changes, "card pick", "ask")).toEqual({});
    expect(setChange(saved, { "card refine": "deny" }, "card refine", "allow")).toEqual({});
  });

  it("overwrites an earlier change of the same item", () => {
    expect(setChange(saved, { "card refine": "deny" }, "card refine", "ask")).toEqual({
      "card refine": "ask",
    });
  });

  it("r records only the items that differ from the default", () => {
    expect(resetChanges(saved)).toEqual({ "card pick": "deny", "task done": "allow" });
    expect(resetChanges(DEFAULTS)).toEqual({});
  });

  it("shows the opened levels covered by the changes", () => {
    const shown = shownLevels(saved, { "card refine": "deny", "card pick": "deny" });
    expect(shown).toEqual({
      ...DEFAULTS,
      "card refine": "deny",
      "card pick": "deny",
      "task done": "ask",
    });
  });
});

/** 打开时两项语言都是英文 */
const languages = { project: "en", output: "en" } as const;

/** 开看板, 按完给的键, 返回最后一帧, 去掉末尾的空行 */
async function drawAfter(
  keys: string[],
  { levels = saved, columns = 80, rows = 40 } = {},
): Promise<string> {
  const app = await renderInk(
    h(ConfigApp, { settings: { levels, languages, platform: null }, onDone: () => {} }),
    {
      columns,
      rows,
    },
  );
  await app.press(...keys);
  const frame = trimFrame(app.frame());
  app.unmount();
  return frame;
}

/** 按 n 次 ↓ */
const downs = (n: number) => Array<string>(n).fill(DOWN);

/** 从 project 组往右切到第几组 */
const toGroup = (group: number) => Array<string>(group).fill(RIGHT);

/** 读出一帧里反色的 tab 和光标所在的命令 */
function cursorOf(frame: string) {
  return {
    tab: frame.split("\x1b[7m ")[1].split(" \x1b[27m")[0],
    rows: stripAnsi(frame)
      .split("\n")
      .filter((line) => line.startsWith("›"))
      .map((line) => line.slice(2, 21).trimEnd()),
  };
}

const board = (patch: Partial<ConfigBoard> = {}): ConfigBoard => ({
  saved,
  changes: {},
  platform: null,
  languages,
  languageChanges: {},
  group: 0,
  ...patch,
});

/** 从打开的状态起按一串键, 返回最后的状态和最后一个键是否结束了看板 */
function press(start: ConfigBoard, ...keys: BoardKey[]): { board: ConfigBoard; submit: boolean } {
  let state = { board: start, submit: false };
  for (const key of keys) state = pressKey(state.board, key);
  return state;
}

describe("keys", () => {
  it("left / right switch groups, wrap around and put the cursor back on the first command", async () => {
    expect(press(board({ group: 2 }), "right").board).toEqual(board({ group: 3 }));
    // version 组之后是 general 组, 再往右回到 project 组
    expect(press(board(), "left").board).toEqual(board({ group: 6 }));
    expect(press(board({ group: 5 }), "right").board).toEqual(board({ group: 6 }));
    expect(press(board({ group: 6 }), "right").board).toEqual(board({ group: 0 }));
    expect(cursorOf(await drawAfter([...toGroup(2), ...downs(5), RIGHT]))).toEqual({
      tab: "epic",
      rows: ["epic add"],
    });
    expect(cursorOf(await drawAfter([...toGroup(6), DOWN, RIGHT]))).toEqual({
      tab: "project",
      rows: ["project set"],
    });
  });

  it("up / down move within the group and wrap around", async () => {
    expect(cursorOf(await drawAfter([...toGroup(2), DOWN, DOWN]))).toEqual({
      tab: "card",
      rows: ["card pick"],
    });
    expect(cursorOf(await drawAfter([...toGroup(2), UP]))).toEqual({
      tab: "card",
      rows: ["card edit"],
    });
    expect(cursorOf(await drawAfter([DOWN, DOWN, DOWN]))).toEqual({
      tab: "project",
      rows: ["project set"],
    });
  });

  it("several ↑ ↓ in one read move as many rows", async () => {
    // 滚轮一格、按住不放时几个键一次送进来
    expect(cursorOf(await drawAfter([...toGroup(2), DOWN.repeat(5)]))).toEqual({
      tab: "card",
      rows: ["card assign"],
    });
    expect(cursorOf(await drawAfter([...toGroup(2), UP.repeat(4)]))).toEqual({
      tab: "card",
      rows: ["card set"],
    });
  });

  it("Tab and Shift+Tab do nothing, and the arrows work after them", async () => {
    const moved = [...toGroup(2), DOWN, DOWN];
    const before = await drawAfter(moved);
    expect(await drawAfter([...moved, TAB])).toBe(before);
    expect(await drawAfter([...moved, SHIFT_TAB])).toBe(before);
    expect(cursorOf(await drawAfter([...moved, TAB, DOWN])).rows).toEqual(["card dev"]);
  });

  it("space cycles a three-level row allow → ask → deny → allow, dropping it when back at the opened value", () => {
    // card refine: 打开时 allow
    const start = board({ group: 2 });
    const space = { command: "card refine" } as const;
    expect(press(start, space).board).toEqual(
      board({ group: 2, changes: { "card refine": "ask" } }),
    );
    expect(press(start, space, space).board.changes).toEqual({ "card refine": "deny" });
    expect(press(start, space, space, space)).toEqual({ board: start, submit: false });
  });

  it("task assign comes after task start, allow by default, and cycles through all three levels", async () => {
    const levelsAfter = async (presses: number) =>
      stripAnsi(
        await drawAfter([...toGroup(4), ...downs(2), ...Array<string>(presses).fill(" ")], {
          levels: DEFAULTS,
        }),
      )
        .split("\n")
        .filter((line) => line.startsWith("› "))
        .map((line) => line.trimEnd().split(/ {2,}/));
    expect([
      await levelsAfter(0),
      await levelsAfter(1),
      await levelsAfter(2),
      await levelsAfter(3),
    ]).toEqual([
      [["› task assign", "allow"]],
      [["› task assign", "ask"]],
      [["› task assign", "deny"]],
      [["› task assign", "allow"]],
    ]);
  });

  it("version reviewer comes after version unverify, allow by default, and cycles through all three levels", async () => {
    const levelsAfter = async (presses: number) =>
      stripAnsi(
        await drawAfter([...toGroup(5), ...downs(6), ...Array<string>(presses).fill(" ")], {
          levels: DEFAULTS,
        }),
      )
        .split("\n")
        .filter((line) => line.startsWith("› "))
        .map((line) => line.trimEnd().split(/ {2,}/));
    expect([
      await levelsAfter(0),
      await levelsAfter(1),
      await levelsAfter(2),
      await levelsAfter(3),
    ]).toEqual([
      [["› version reviewer", "allow"]],
      [["› version reviewer", "ask"]],
      [["› version reviewer", "deny"]],
      [["› version reviewer", "allow"]],
    ]);
  });

  it("version merge comes after version rm, deny by default, and switches between deny and ask only", async () => {
    const levelsAfter = async (presses: number) =>
      stripAnsi(
        await drawAfter([...toGroup(5), ...downs(2), ...Array<string>(presses).fill(" ")], {
          levels: DEFAULTS,
        }),
      )
        .split("\n")
        .filter((line) => line.startsWith("› "))
        .map((line) => line.trimEnd().split(/ {2,}/));
    expect([await levelsAfter(0), await levelsAfter(1), await levelsAfter(2)]).toEqual([
      [["› version merge", "deny"]],
      [["› version merge", "ask"]],
      [["› version merge", "deny"]],
    ]);
  });

  it("space switches a row with only ask / deny between the two", () => {
    // card pick: 默认 deny, 按一下 ask, 再按回到 deny, 改动对象变空
    const space = { command: "card pick" } as const;
    const pick = board({ saved: DEFAULTS, group: 2 });
    expect(press(pick, space).board.changes).toEqual({ "card pick": "ask" });
    expect(press(pick, space, space).board).toEqual(pick);
    // 打开时就是 ask (saved 里改过): 按一下 deny, 再按回到 ask
    const asked = board({ group: 2 });
    expect(press(asked, space).board.changes).toEqual({ "card pick": "deny" });
    expect(press(asked, space, space).board).toEqual(asked);
  });

  it("space changes the current row only", async () => {
    const plain = stripAnsi(await drawAfter([...toGroup(2), DOWN])).split("\n");
    const changed = stripAnsi(await drawAfter([...toGroup(2), DOWN, " "])).split("\n");
    expect(plain.map((line, i) => [line, changed[i]]).filter(([a, b]) => a !== b)).toEqual([
      [t("config.board.changed", { count: 0 }), t("config.board.changed", { count: 1 })],
      ["› card ready         allow", "› card ready         ask"],
    ]);
  });

  it("has no tier mode: after space the arrows still move between commands and groups", async () => {
    const changed = press(board({ group: 2 }), { command: "card pick" }).board;
    expect(Object.keys(changed).sort()).toEqual([
      "changes",
      "group",
      "languageChanges",
      "languages",
      "platform",
      "saved",
    ]);
    expect(press(changed, "right").board).toEqual({ ...changed, group: 3 });
    const keys = [...toGroup(2), DOWN, DOWN, " "];
    expect(cursorOf(await drawAfter([...keys, DOWN]))).toEqual({ tab: "card", rows: ["card dev"] });
    expect(cursorOf(await drawAfter([...keys, RIGHT]))).toEqual({
      tab: "epic",
      rows: ["epic add"],
    });
  });

  it("r resets every item to the default", () => {
    const changed = press(board({ group: 2 }), { command: "card refine" }).board;
    expect(changed.changes).toEqual({ "card refine": "ask" });
    expect(press(changed, "r").board.changes).toEqual({
      "card pick": "deny",
      "task done": "allow",
    });
  });

  it("enter ends the board, also right after space", () => {
    expect(press(board(), "enter")).toEqual({ board: board(), submit: true });
    expect(press(board(), { command: "project set" }, "enter").submit).toBe(true);
  });

  it("shows the cursor in every frame when the board opens and when the group changes", async () => {
    const app = await renderInk(
      h(ConfigApp, { settings: { levels: saved, languages, platform: null }, onDone: () => {} }),
      { columns: 80, rows: 24 },
    );
    const seen = () => [...new Set(app.frames().flatMap((frame) => cursorOf(frame).rows))];
    const missing = () => app.frames().filter((frame) => cursorOf(frame).rows.length !== 1);
    expect([seen(), missing()]).toEqual([["project set"], []]);
    // 光标先滚到 card 组的最后一条, 再切走
    await app.press(...toGroup(2), UP);
    await app.press(RIGHT);
    expect([seen(), missing()]).toEqual([["epic add"], []]);
    await app.press(LEFT);
    expect([seen(), missing()]).toEqual([["card refine"], []]);
    app.unmount();
  });
});

/** 整个看板的状态; apply 不传是看板模式 */
const state = (patch: Partial<ConfigBoard> = {}, apply: number | null = null): ConfigState => ({
  board: board(patch),
  apply,
});

describe("apply keys", () => {
  it("left / right switch between Yes and No", () => {
    expect(pressApplyKey(0, "right")).toEqual({ choice: 1, answer: null });
    expect(pressApplyKey(1, "right")).toEqual({ choice: 0, answer: null });
    expect(pressApplyKey(0, "left")).toEqual({ choice: 1, answer: null });
    expect(pressApplyKey(1, "left")).toEqual({ choice: 0, answer: null });
  });

  it("enter answers the option it is on", () => {
    expect(pressApplyKey(0, "enter")).toEqual({ choice: 0, answer: true });
    expect(pressApplyKey(1, "enter")).toEqual({ choice: 1, answer: false });
  });

  it("esc answers No, also when on Yes", () => {
    expect(pressApplyKey(0, "esc")).toEqual({ choice: 0, answer: false });
    expect(pressApplyKey(1, "esc")).toEqual({ choice: 1, answer: false });
  });

  it("starts on Yes", () => {
    const changed = pressConfigKey(state({ group: 2 }), { command: "card refine" });
    expect(pressConfigKey(changed, "enter")).toEqual({ ...changed, apply: 0 });
  });
});

/** 一个什么都没按的 Ink 键 */
const NO_KEY: Key = {
  upArrow: false,
  downArrow: false,
  leftArrow: false,
  rightArrow: false,
  pageDown: false,
  pageUp: false,
  home: false,
  end: false,
  return: false,
  escape: false,
  ctrl: false,
  shift: false,
  tab: false,
  backspace: false,
  delete: false,
  meta: false,
  super: false,
  hyper: false,
  capsLock: false,
  numLock: false,
};

describe("reading keys", () => {
  it("maps the arrows, space, r and enter", () => {
    expect(readKey("", { ...NO_KEY, leftArrow: true })).toBe("left");
    expect(readKey("", { ...NO_KEY, rightArrow: true })).toBe("right");
    expect(readKey("", { ...NO_KEY, upArrow: true })).toBe("up");
    expect(readKey("", { ...NO_KEY, downArrow: true })).toBe("down");
    expect(readKey(" ", NO_KEY)).toBe("space");
    expect(readKey("r", NO_KEY)).toBe("r");
    expect(readKey("\r", { ...NO_KEY, return: true })).toBe("enter");
  });

  it("treats Ctrl+C like Esc", () => {
    expect(readKey("", { ...NO_KEY, escape: true })).toBe("esc");
    expect(readKey("c", { ...NO_KEY, ctrl: true })).toBe("esc");
  });

  it("ignores h / j / k / l and other letters", () => {
    for (const input of ["h", "j", "k", "l", "c", "R", "y", "n"]) {
      expect(readKey(input, NO_KEY)).toBeNull();
    }
    expect(readKey("r", { ...NO_KEY, ctrl: true })).toBeNull();
  });
});

describe("ending the board", () => {
  it("esc ends it with nothing", () => {
    const changed = pressConfigKey(state({ group: 2 }), { command: "card refine" });
    expect(pressConfigKey(changed, "esc")).toEqual({ ...changed, result: null });
  });

  it("enter without changes ends it with nothing, also after changing a level back", () => {
    expect(pressConfigKey(state(), "enter")).toEqual({ ...state(), result: null });
    let back = state({ group: 2 });
    for (let i = 0; i < 3; i++) back = pressConfigKey(back, { command: "card refine" });
    expect(pressConfigKey(back, "enter").result).toBeNull();
  });

  it("enter with changes asks; Yes gives the changes, No and Esc give nothing", () => {
    const changed = pressConfigKey(state({ group: 2 }), { command: "card refine" });
    const asking = pressConfigKey(changed, "enter");
    expect(asking.result).toBeUndefined();
    expect(pressConfigKey(asking, "enter").result).toEqual({
      levels: { "card refine": "ask" },
      languages: {},
    });
    expect(pressConfigKey(pressConfigKey(asking, "right"), "enter").result).toBeNull();
    expect(pressConfigKey(asking, "esc").result).toBeNull();
  });

  it("ignores the board keys while asking, and every key after the end", async () => {
    const changed = pressConfigKey(state({ group: 2 }), { command: "card refine" });
    const asking = pressConfigKey(changed, "enter");
    for (const key of [{ command: "card refine" }, { setting: "project" }, "r"] as const) {
      expect(pressConfigKey(asking, key)).toBe(asking);
    }
    const done = pressConfigKey(asking, "enter");
    expect(pressConfigKey(done, "esc")).toBe(done);
    expect(pressConfigKey(done, { command: "card refine" })).toBe(done);
    // ↑ ↓ 和空格不经过 pressConfigKey, 真的按一遍
    const keys = [...toGroup(2), " ", ENTER];
    expect(await drawAfter([...keys, UP, DOWN, " "])).toBe(await drawAfter(keys));
  });

  it("opens on the first command of the first group with no changes", () => {
    expect(openConfig({ levels: saved, languages, platform: null })).toEqual(state());
  });
});

/** 返回标题下面的改动数 */
const changedCount = (count: number) => t("config.board.changed", { count });

describe("renderConfigBoard", () => {
  // 整帧、折行、按列对齐的写死文字; 单独比一行的文字和颜色时用 t
  const rule = "─".repeat(76);
  const head = (changed: number) => [
    "Settings",
    `${changed} changed`,
    rule,
    "allow  agents run it",
    "ask    agents run it only when you asked for it or agreed in chat",
    "deny   agents don't run it; they hand the command to you",
    rule,
  ];
  // tab 条在内容区里, 和上面的横线之间空一行; 两端没有 < >
  const tabs = " project    box & pool    card    epic    task    version    general";
  const hints =
    "← → switch group   ↑ ↓ select   Space switch level   r reset all   Enter done   Esc quit";
  // 提示一共 88 列, 80 列的终端里 Esc quit 折到第二行
  const hints80 = [
    "← → switch group   ↑ ↓ select   Space switch level   r reset all   Enter done",
    "Esc quit",
  ];
  /** 内容区第一行命令的下标: 标题区 7 行、空行、tab 条、空行 */
  const FIRST = 10;
  const draw = (s: ConfigState, columns = 80, rows = 40) => renderConfigBoard(s, { columns, rows });

  it("draws the card group with the cursor row, and the command hints", async () => {
    const frame = await drawAfter([...toGroup(2), DOWN, DOWN], { levels: DEFAULTS });
    expect(stripAnsi(frame).split("\n")).toEqual([
      ...head(0),
      "",
      tabs,
      "",
      "  card refine        allow",
      "  card ready         allow",
      "› card pick          deny",
      "  card dev           allow",
      "  card validate      allow",
      "  card assign        allow",
      "  card done          deny",
      "  card back          ask",
      "  card delay         ask",
      "  card drop          ask",
      "  card rm            ask",
      "  card block         allow",
      "  card unblock       allow",
      "  card link          allow",
      "  card unlink        allow",
      "  card set           allow",
      "  card material      allow",
      "  card acceptance    allow",
      "  card edit          deny",
      "",
      rule,
      ...hints80,
    ]);
    // 标题粗体, 计数青色粗体, 当前 tab 反色
    expect(
      frame.startsWith(
        `\x1b[1m${t("config.board.title")}\x1b[22m\n\x1b[1m\x1b[36m${changedCount(0)}\x1b[39m\x1b[22m\n`,
      ),
    ).toBe(true);
    expect(frame).toContain("\x1b[7m card \x1b[27m");
  });

  it("pads a short group to the card group's 19 rows, so the footer stays put", async () => {
    const lines = stripAnsi(await drawAfter([DOWN])).split("\n");
    expect(lines).toEqual([
      ...head(0),
      "",
      tabs,
      "",
      "  project set        allow",
      "› project material   allow",
      "  project edit       deny",
      ...Array(16).fill(""),
      "",
      rule,
      ...hints80,
    ]);
  });

  it("draws the version group with version gate after version check, allow by default", async () => {
    const frame = await drawAfter([...toGroup(5), ...downs(12)], { levels: DEFAULTS });
    const lines = stripAnsi(frame).split("\n");
    expect(lines).toEqual([
      ...head(0),
      "",
      tabs,
      "",
      "  version new        deny",
      "  version rm         deny",
      "  version merge      deny",
      "  version release    deny",
      "  version verify     allow",
      "  version unverify   allow",
      "  version reviewer   allow",
      "  version set        allow",
      "  version material   allow",
      "  version criteria   allow",
      "  version edit       deny",
      "  version check      deny",
      "› version gate       allow",
      ...Array(6).fill(""),
      "",
      rule,
      ...hints80,
    ]);
  });

  it("shows the changed levels and counts them", async () => {
    // task rm (task 组第 7 条) 和 card pick 各从 ask 改成 deny
    const keys = [...toGroup(4), ...downs(6), " ", LEFT, LEFT, DOWN, DOWN, " "];
    const frame = await drawAfter(keys);
    const lines = stripAnsi(frame).split("\n");
    expect(lines[1]).toBe(changedCount(2));
    expect(lines.slice(FIRST, FIRST + 3)).toEqual([
      "  card refine        allow",
      "  card ready         allow",
      "› card pick          deny",
    ]);
  });

  it("colors the levels in the content only: allow green, ask yellow, deny red", async () => {
    const frame = await drawAfter([...toGroup(2), DOWN, DOWN], { levels: DEFAULTS });
    const lines = frame.split("\n");
    // 内容区第 1、10 行 (card refine allow, card drop ask) 不是光标行
    expect(lines[FIRST]).toBe(`  card refine        ${green("allow")}`);
    expect(lines[FIRST + 9]).toBe(`  card drop          ${yellow("ask")}`);
    expect(lines[FIRST + 6]).toBe(`  card done          ${red("deny")}`);
    // 三档说明没有颜色
    expect(lines.slice(3, 6)).toEqual([
      t("config.board.tier.allow"),
      t("config.board.tier.ask"),
      t("config.board.tier.deny"),
    ]);
    expect(lines).toHaveLength(7 + 3 + 19 + 1 + 3);
  });

  it("leaves the levels in config ls uncolored", () => {
    const list = renderConfigList(
      { file: "/tmp/configure.json", overrides: {}, current: DEFAULTS },
      undefined,
    );
    expect(list).toMatch(/card pick +deny\n/);
    expect(list).toMatch(/card drop +ask\n/);
    for (const color of [green, yellow, red]) expect(list).not.toContain(color("x").slice(0, 5));
  });

  it("bolds the whole cursor row and only that row", async () => {
    const frame = await drawAfter([...toGroup(2), DOWN, DOWN], { levels: DEFAULTS });
    const lines = frame.split("\n");
    // Ink 按段加粗: "› 命令名" 一段、档位一段, 中间补齐的空格不带样式
    expect(lines[FIRST + 2]).toBe(`${bold("› card pick")}          ${bold(red("deny"))}`);
    const others = [...lines.slice(FIRST, FIRST + 2), ...lines.slice(FIRST + 3, FIRST + 19)];
    expect(others.some((line) => line.includes("\x1b[1m"))).toBe(false);
  });

  it("lines up the level column across all groups, by the longest command name", () => {
    // 最长的是 task 组的 task verification (17 列), 再空两格: 档位从第 2 + 19 列起, 切组不挪
    for (const [group, commands] of COMMAND_GROUPS.map((g, i) => [i, g.commands] as const)) {
      const lines = stripAnsi(draw(state({ group }))).split("\n");
      const rows = lines.slice(FIRST, FIRST + commands.length);
      expect(rows.map((row) => row.slice(0, 21).trimEnd())).toEqual(
        commands.map((command, i) => `${i === 0 ? "›" : " "} ${command}`),
      );
      expect(rows.every((row) => /^ (allow|ask|deny)$/.test(row.slice(20)))).toBe(true);
    }
  });

  it("puts all hints on one line when the terminal is wide enough", () => {
    for (const columns of [88, 120]) {
      const lines = stripAnsi(draw(state(), columns)).split("\n");
      expect(lines.at(-1)).toBe(hints);
      expect(lines.at(-2)).toBe("─".repeat(columns - 4));
    }
  });

  it("wraps the hints on a narrow terminal", () => {
    const lines = stripAnsi(draw(state(), 60)).split("\n");
    expect(lines.slice(-2)).toEqual([
      "← → switch group   ↑ ↓ select   Space switch level",
      "r reset all   Enter done   Esc quit",
    ]);
  });

  it("wraps the tab bar on a narrow terminal, with no < > at the ends", () => {
    const frame = draw(state({ group: 4 }), 40);
    const lines = stripAnsi(frame).split("\n");
    // 40 列时三档说明也折行, 从第二根横线往下比
    const at = lines.indexOf("─".repeat(36), lines.indexOf("─".repeat(36)) + 1);
    expect(lines.slice(at + 1, at + 6)).toEqual([
      "",
      " project    box & pool    card    epic",
      " task    version    general",
      "",
      "› task add           allow",
    ]);
    expect(frame).toContain("\x1b[7m task \x1b[27m");
  });

  it("wraps the tier lines on a narrow terminal with no space at the start of a continued line", () => {
    const lines = stripAnsi(draw(state(), 40)).split("\n");
    expect(lines.slice(2, 10)).toEqual([
      "─".repeat(36),
      "allow  agents run it",
      "ask    agents run it only when you asked",
      "for it or agreed in chat",
      "deny   agents don't run it; they hand",
      "the command to you",
      // general 组的说明折成 6 行, 标题区补到和它一样高
      "",
      "─".repeat(36),
    ]);
  });

  it("scrolls only the command list when the frame is taller than the terminal", async () => {
    // 24 行: 标题区、tab 条、footer 不动, 命令列表剩 10 行; 上下都有更多时各一行提示, 中间 8 行
    const top = async (keys: string[], levels = saved) =>
      stripAnsi(await drawAfter(keys, { levels, rows: 24 })).split("\n");
    const frame = await top([...toGroup(2), ...downs(10)], DEFAULTS);
    expect(frame).toEqual([
      ...head(0),
      "",
      tabs,
      "",
      "  ↑ 3 more",
      "  card dev           allow",
      "  card validate      allow",
      "  card assign        allow",
      "  card done          deny",
      "  card back          ask",
      "  card delay         ask",
      "  card drop          ask",
      "› card rm            ask",
      "  ↓ 8 more",
      "",
      rule,
      ...hints80,
    ]);
    // 光标在第一条: 顶上没有提示行, 命令从第一行画起, 9 条加 ↓
    expect((await top(toGroup(2))).slice(FIRST, FIRST + 10)).toEqual([
      "› card refine        allow",
      "  card ready         allow",
      "  card pick          ask",
      "  card dev           allow",
      "  card validate      allow",
      "  card assign        allow",
      "  card done          deny",
      "  card back          ask",
      "  card delay         ask",
      `  ↓ ${t("common.scroll.more", { count: 10 })}`,
    ]);
    // 光标在最后一条: 底下没有提示行, ↑ 加最后 9 条
    expect((await top([...toGroup(2), ...downs(18)])).slice(FIRST, FIRST + 10)).toEqual([
      `  ↑ ${t("common.scroll.more", { count: 10 })}`,
      "  card rm            ask",
      "  card block         allow",
      "  card unblock       allow",
      "  card link          allow",
      "  card unlink        allow",
      "  card set           allow",
      "  card material      allow",
      "  card acceptance    allow",
      "› card edit          deny",
    ]);
    // 40 列: tab 条折成两行也不被压, 只有命令列表变矮 (视口 6 行, 中间 4 行)
    const keys = [...toGroup(2), ...downs(10)];
    const narrow = stripAnsi(await drawAfter(keys, { columns: 40, rows: 25 })).split("\n");
    expect(narrow).toHaveLength(25);
    expect(narrow.slice(10, 20)).toEqual([
      "",
      " project    box & pool    card    epic",
      " task    version    general",
      "",
      "  ↑ 7 more",
      "  card back          ask",
      "  card delay         ask",
      "  card drop          ask",
      "› card rm            ask",
      "  ↓ 8 more",
    ]);
    // 提示暗色
    const raw = (await drawAfter(keys, { rows: 24 })).split("\n");
    expect(raw[FIRST]).toBe(`  ${pc.dim(`↑ ${t("common.scroll.more", { count: 3 })}`)}`);
    expect(raw[FIRST + 9]).toBe(`  ${pc.dim(`↓ ${t("common.scroll.more", { count: 8 })}`)}`);
  });

  it("cuts the footer from its last row and keeps the cursor row, under a whole tab bar", async () => {
    // 15 行刚好放下 1 行命令和整个 footer; 11 行时 footer 全裁掉
    const keys = [...toGroup(2), ...downs(10)];
    const whole = [...head(0), "", tabs, "", "› card rm            ask", "", rule, ...hints80];
    expect(whole).toHaveLength(15);
    for (const rows of [15, 14, 13, 12, 11]) {
      const frame = stripAnsi(await drawAfter(keys, { levels: DEFAULTS, rows }));
      expect(frame, `${rows} rows`).toBe(trimFrame(whole.slice(0, rows).join("\n")));
    }
    // 40 列: 标题区和 tab 条折行也完整, 17 行时命令剩光标那一行, footer 只剩横线
    const narrow = stripAnsi(await drawAfter(keys, { levels: DEFAULTS, columns: 40, rows: 17 }));
    expect(narrow.split("\n").slice(10)).toEqual([
      "",
      " project    box & pool    card    epic",
      " task    version    general",
      "",
      "› card rm            ask",
      "",
      "─".repeat(36),
    ]);
  });

  it("draws no hints when the command list is 2 rows, and the hint with more when it is 3 rows", async () => {
    // 80 列时 footer 两行, 标题区、tab 条、footer 一共 14 行: 终端 16 行时命令列表剩 2 行, 17 行时剩 3 行
    const at = async (keys: string[], rows: number) =>
      stripAnsi(await drawAfter(keys, { levels: DEFAULTS, rows })).split("\n");
    // project 组 3 条, 视口 2 行, 不画提示, 画成 › project set 加 project material
    expect(await at([], 16)).toEqual([
      ...head(0),
      "",
      tabs,
      "",
      "› project set        allow",
      "  project material   allow",
      "",
      rule,
      ...hints80,
    ]);
    // 光标往下: 光标还在窗口里时不挪; 到底画后两条
    expect((await at([DOWN], 16)).slice(FIRST, FIRST + 2)).toEqual([
      "  project set        allow",
      "› project material   allow",
    ]);
    expect((await at([DOWN, DOWN], 16)).slice(FIRST, FIRST + 2)).toEqual([
      "  project material   allow",
      "› project edit       deny",
    ]);
    // card 组 19 条, 视口 3 行: 两条命令加 ↓ 17 more
    expect(await at(toGroup(2), 17)).toEqual([
      ...head(0),
      "",
      tabs,
      "",
      "› card refine        allow",
      "  card ready         allow",
      "  ↓ 17 more",
      "",
      rule,
      ...hints80,
    ]);
    // 提示暗色
    const raw = draw(state({ saved: DEFAULTS, group: 2 }), 80, 17).split("\n");
    expect(raw[FIRST + 2]).toBe(`  ${pc.dim(`↓ ${t("common.scroll.more", { count: 17 })}`)}`);
  });

  it("asks in the footer after enter, with the changes in place of the tabs", () => {
    const asking = state({ group: 2, changes: { "task done": "allow", "card pick": "deny" } }, 0);
    const frame = draw(asking);
    expect(stripAnsi(frame).split("\n")).toEqual([
      ...head(2),
      "",
      "card pick: ask → deny",
      "task done: ask → allow",
      "",
      rule,
      "Apply 2 changes?   Yes   No",
      "← → choose   Enter confirm   Esc quit",
    ]);
    // 当前项两边各一格空格反色; 默认停在 Yes, ← → 换到 No
    const question = t("config.board.apply", { count: 2 });
    const yes = t("common.yes");
    const no = t("common.no");
    expect(frame).toContain(`${question}  ${pc.inverse(` ${yes} `)}  ${no}`);
    expect(draw({ ...asking, apply: 1 })).toContain(
      `${question}   ${yes}  ${pc.inverse(` ${no} `)}`,
    );
  });
});

describe("before applying", () => {
  it("lists each change as '<command>: <old> → <new>' in board order", () => {
    expect(
      renderChanges(
        { levels: saved, languages, platform: null },
        { levels: { "task done": "allow", "card pick": "deny" }, languages: {} },
      ),
    ).toEqual(["card pick: ask → deny", "task done: ask → allow"]);
  });
});

// general 组: 进程内按键开看板, 切到最后一组改平台和两项语言; 结果从 onDone 拿
describe("general group", () => {
  const rule = "─".repeat(76);
  /** 按 Enter 之后 footer 的两行: 问句和两个选项, 按键提示 */
  const applying = (count: number) => [
    `${t("config.board.apply", { count })}   ${t("common.yes")}   ${t("common.no")}`,
    [
      t("config.board.hint.choose"),
      t("config.board.hint.confirm"),
      t("config.board.hint.quit"),
    ].join("   "),
  ];

  afterEach(() => {
    initI18n("en");
  });

  /** 开看板, 打开时档位是 saved, 平台和两项语言按给的 */
  async function open(settings: Partial<Settings> = {}) {
    const done: (SettingsChanges | null)[] = [];
    const app = await renderInk(
      h(ConfigApp, {
        settings: { levels: saved, languages, platform: "claude", ...settings },
        onDone: (result) => done.push(result),
      }),
      { columns: 80, rows: 40 },
    );
    const lines = () => trimFrame(stripAnsi(app.frame())).split("\n");
    /** 标题下面的改动数和 general 组的三行 */
    const seen = () => {
      const at = lines().findIndex((line) => line.slice(2).startsWith(t("config.platform")));
      return [lines()[1], ...lines().slice(at, at + 3)];
    };
    return { app, done, lines, seen };
  }

  /** 从 project 组往右切到 general 组 */
  const TO_GENERAL = toGroup(6);
  const PROJECT = "  project language   English";
  const OUTPUT = "  output language    English  (global, all projects)";

  it("is the last tab: a note on each setting, three rows, Space switch option", async () => {
    const { app, lines } = await open();
    await app.press(...TO_GENERAL);
    expect(lines()).toEqual([
      "Settings",
      "0 changed",
      rule,
      "platform          your agent's harness; decides which skills to install",
      "project language  skills and files cairn writes into this project",
      "output language   everything cairn prints; global, shared by all projects",
      rule,
      "",
      // 当前 tab 反色, 两侧各带一格空白
      " project    box & pool    card    epic    task    version    general ",
      "",
      "› platform           Claude Code",
      PROJECT,
      OUTPUT,
      // 照旧至少占 card 组的 19 行
      ...Array(16).fill(""),
      "",
      rule,
      "← → switch group   ↑ ↓ select   Space switch option   r reset all   Enter done",
      "Esc quit",
    ]);
    // 当前 tab 反色, (global, all projects) 暗色
    expect(app.frame()).toContain(`\x1b[7m ${t("config.board.generalTab")} \x1b[27m`);
    expect(app.frame()).toContain(`\x1b[2m  ${t("config.board.global")}\x1b[22m`);
    // 切走之后换回三档说明和切换档位
    await app.press(LEFT);
    expect(lines().slice(3, 7)).toEqual([
      t("config.board.tier.allow"),
      t("config.board.tier.ask"),
      t("config.board.tier.deny"),
      rule,
    ]);
    expect(lines().at(-2)).toContain(t("config.board.hint.switchLevel"));
    app.unmount();
  });

  it("draws the group in Chinese when the output language is Chinese; the language names stay as they are", async () => {
    initI18n("zh-CN");
    const { app, lines } = await open();
    await app.press(...TO_GENERAL, " ", DOWN, " ");
    expect(lines()).toEqual([
      "设置",
      "已改 2 处",
      rule,
      "平台      agent 所在的 harness 平台，决定安装哪一版 skill",
      "项目语言  skill 和 cairn 写进本项目的文件",
      "输出语言  cairn 打出的所有文字；全局，所有项目共用",
      rule,
      "",
      " project    box & pool    card    epic    task    version    通用 ",
      "",
      "  平台               Codex",
      "› 项目语言           简体中文",
      "  输出语言           English  （全局，所有项目）",
      ...Array(16).fill(""),
      "",
      rule,
      "← → 切换分组   ↑ ↓ 选命令   空格 切换选项   r 全部恢复默认   Enter 结束",
      "Esc 退出",
    ]);
    app.unmount();
  });

  it("space cycles the platform in the order of the choices; back at the opened value it is no change", async () => {
    const { app, seen } = await open();
    await app.press(...TO_GENERAL);
    const frames = [seen()];
    for (let i = 0; i < 6; i++) {
      await app.press(" ");
      frames.push(seen());
    }
    expect(frames).toEqual([
      [changedCount(0), `› platform           ${t("common.platform.claude")}`, PROJECT, OUTPUT],
      [changedCount(1), `› platform           ${t("common.platform.codex")}`, PROJECT, OUTPUT],
      [changedCount(1), `› platform           ${t("common.platform.dsh")}`, PROJECT, OUTPUT],
      [
        changedCount(1),
        `› platform           ${t("common.platform.antigravity")}`,
        PROJECT,
        OUTPUT,
      ],
      [changedCount(1), `› platform           ${t("common.platform.agents")}`, PROJECT, OUTPUT],
      [changedCount(1), `› platform           ${t("common.platform.none")}`, PROJECT, OUTPUT],
      [changedCount(0), `› platform           ${t("common.platform.claude")}`, PROJECT, OUTPUT],
    ]);
    app.unmount();
  });

  it("counts from the opened platform, whichever it is", () => {
    const start = board({ group: 6, platform: "none" });
    const space = { setting: "platform" } as const;
    expect(press(start, space).board).toEqual({ ...start, platformChange: "claude" });
    expect(press(start, space, space).board).toEqual({ ...start, platformChange: "codex" });
    expect(press(start, space, space, space).board).toEqual({ ...start, platformChange: "dsh" });
    expect(press(start, space, space, space, space).board).toEqual({
      ...start,
      platformChange: "antigravity",
    });
    expect(press(start, space, space, space, space, space).board).toEqual({
      ...start,
      platformChange: "agents",
    });
    expect(press(start, space, space, space, space, space, space)).toEqual({
      board: start,
      submit: false,
    });
  });

  it("shows a dim 'not selected' before a platform is chosen, starts from Claude Code and never goes back to it", async () => {
    const { app, seen } = await open({ platform: null });
    await app.press(...TO_GENERAL, DOWN);
    expect(seen()).toEqual([
      changedCount(0),
      `  platform           ${t("config.notSelected")}`,
      `›${PROJECT.slice(1)}`,
      OUTPUT,
    ]);
    expect(app.frame()).toContain(`\x1b[2m${t("config.notSelected")}\x1b[22m`);
    await app.press(UP);
    const names: string[][] = [];
    for (let i = 0; i < 7; i++) {
      await app.press(" ");
      names.push(seen().slice(0, 2));
    }
    expect(names).toEqual([
      [changedCount(1), `› platform           ${t("common.platform.claude")}`],
      [changedCount(1), `› platform           ${t("common.platform.codex")}`],
      [changedCount(1), `› platform           ${t("common.platform.dsh")}`],
      [changedCount(1), `› platform           ${t("common.platform.antigravity")}`],
      [changedCount(1), `› platform           ${t("common.platform.agents")}`],
      [changedCount(1), `› platform           ${t("common.platform.none")}`],
      [changedCount(1), `› platform           ${t("common.platform.claude")}`],
    ]);
    // 选过的不是暗色
    expect(app.frame()).not.toContain(`\x1b[2m${t("common.platform.claude")}`);
    app.unmount();
  });

  it("hands over nothing when no platform was chosen and Enter is pressed right away", async () => {
    const { app, done } = await open({ platform: null });
    await app.press(...TO_GENERAL, ENTER);
    expect(done).toEqual([null]);
    app.unmount();
  });

  it("switches each language between English and 简体中文; back at the opened value it is no change", async () => {
    const { app, seen } = await open();
    const platform = "  platform           Claude Code";
    await app.press(...TO_GENERAL, DOWN, " ");
    expect(seen()).toEqual([
      changedCount(1),
      platform,
      "› project language   简体中文",
      "  output language    English  (global, all projects)",
    ]);
    await app.press(DOWN, " ");
    expect(seen()).toEqual([
      changedCount(2),
      platform,
      "  project language   简体中文",
      "› output language    简体中文  (global, all projects)",
    ]);
    await app.press(" ", UP, " ");
    expect(seen()).toEqual([
      changedCount(0),
      platform,
      "› project language   English",
      "  output language    English  (global, all projects)",
    ]);
    app.unmount();
  });

  it("shows the output language as the project language of an old project", async () => {
    // loadSettings 给的: 项目没设项目语言时 project 就是输出语言
    const { app, seen, done } = await open({
      languages: { project: "zh-CN", output: "zh-CN" },
    });
    await app.press(...TO_GENERAL);
    expect(seen().slice(2)).toEqual([
      "  project language   简体中文",
      "  output language    简体中文  (global, all projects)",
    ]);
    // 不改直接 Enter: 没有改动, 什么都不交出去
    await app.press(ENTER);
    expect(done).toEqual([null]);
    app.unmount();
  });

  it("r resets the levels only and leaves the platform and both languages as switched", async () => {
    const { app, seen } = await open();
    await app.press(...TO_GENERAL, " ", DOWN, " ", "r");
    // saved 里有两项和默认不同, r 之后它们算改动, 加上平台和项目语言一共 4 处
    expect(seen()).toEqual([
      changedCount(4),
      "  platform           Codex",
      "› project language   简体中文",
      OUTPUT,
    ]);
    const switched = {
      group: 6,
      platformChange: "codex",
      languageChanges: { project: "zh-CN", output: "zh-CN" },
    } as const;
    expect(pressKey(board(switched), "r").board).toEqual(
      board({ ...switched, changes: { "card pick": "deny", "task done": "allow" } }),
    );
    app.unmount();
  });

  it("lists the levels, then the platform, then the languages, one a line, and hands all over on Yes", async () => {
    const { app, lines, done } = await open();
    // card 组第一条 card refine: allow → ask; 再从下往上改输出语言、项目语言、平台
    await app.press(...toGroup(2), " ", ...toGroup(4), UP, " ", UP, " ", UP, " ", ENTER);
    expect(lines()).toEqual([
      t("config.board.title"),
      changedCount(4),
      rule,
      t("config.board.generalNote.platform"),
      t("config.board.generalNote.project"),
      t("config.board.generalNote.output"),
      rule,
      "",
      "card refine: allow → ask",
      `${t("config.platform")}: ${t("common.platform.claude")} → ${t("common.platform.codex")}`,
      `${t("config.language.project")}: English → 简体中文`,
      `${t("config.language.output")}: English → 简体中文`,
      "",
      rule,
      ...applying(4),
    ]);
    await app.press(ENTER);
    expect(done).toEqual([
      {
        levels: { "card refine": "ask" },
        languages: { project: "zh-CN", output: "zh-CN" },
        platform: "codex",
      },
    ]);
    app.unmount();
  });

  it.each(["en", "zh-CN"] as const)(
    "names the unchosen platform in the confirmation (%s)",
    async (language) => {
      initI18n(language);
      const { app, lines, done } = await open({ platform: null });
      await app.press(...TO_GENERAL, " ", ENTER);
      expect(lines().slice(-6)).toEqual([
        "",
        `${t("config.platform")}: ${t("config.notSelected")} → ${t("common.platform.claude")}`,
        "",
        rule,
        ...applying(1),
      ]);
      await app.press(ENTER);
      expect(done).toEqual([{ levels: {}, languages: {}, platform: "claude" }]);
      app.unmount();
    },
  );

  it("hands over nothing on No or Esc", async () => {
    const no = await open();
    await no.app.press(...TO_GENERAL, " ", ENTER, RIGHT, ENTER);
    expect(no.done).toEqual([null]);
    no.app.unmount();
    const esc = await open();
    await esc.app.press(...TO_GENERAL, " ", ESC);
    expect(esc.done).toEqual([null]);
    esc.app.unmount();
  });

  // 宽 40 时 general 组的说明折得比三档说明多, 宽 80 时一样高
  it.each([
    { language: "en", columns: 80, footer: 31 },
    { language: "en", columns: 40, footer: 35 },
    { language: "zh-CN", columns: 80, footer: 31 },
    { language: "zh-CN", columns: 40, footer: 35 },
  ] as const)(
    "keeps the footer on line $footer from a command group to the general group and back ($language, $columns columns)",
    async ({ language, columns, footer }) => {
      initI18n(language);
      const app = await renderInk(
        h(ConfigApp, { settings: { levels: saved, languages, platform: null }, onDone: () => {} }),
        { columns, rows: 60 },
      );
      /** 按键提示第一行的行号 */
      const hintsAt = () =>
        stripAnsi(app.frame())
          .split("\n")
          .findIndex((line) => line.startsWith(t("config.board.hint.switchGroup")));
      const at = [hintsAt()];
      await app.press(...TO_GENERAL);
      at.push(hintsAt());
      await app.press(LEFT);
      at.push(hintsAt());
      expect(at).toEqual([footer, footer, footer]);
      app.unmount();
    },
  );

  it("moves within the three rows and wraps around; left goes back to the version group", async () => {
    const tab = t("config.board.generalTab");
    expect(cursorOf(await drawAfter([...TO_GENERAL, DOWN]))).toEqual({
      tab,
      rows: [t("config.language.project")],
    });
    expect(cursorOf(await drawAfter([...TO_GENERAL, DOWN, DOWN, DOWN]))).toEqual({
      tab,
      rows: [t("config.platform")],
    });
    expect(cursorOf(await drawAfter([...TO_GENERAL, UP]))).toEqual({
      tab,
      rows: [t("config.language.output")],
    });
    expect(cursorOf(await drawAfter([...TO_GENERAL, UP, LEFT]))).toEqual({
      tab: "version",
      rows: ["version new"],
    });
  });

  it("still shows and moves through the three rows after the terminal shrinks to 40 columns", async () => {
    const { app, lines } = await open();
    await app.press(...TO_GENERAL);
    await app.resize(40, 40);
    const names = () =>
      lines()
        .map((line) =>
          /^[› ] (platform|project language|output language) {2,}/.exec(line)?.[0].trim(),
        )
        .filter((name) => name !== undefined);
    expect(names()).toEqual(["› platform", "project language", "output language"]);
    await app.press(DOWN);
    expect(names()).toEqual(["platform", "› project language", "output language"]);
    app.unmount();
  });

  // 语言名放在一行里; 放不下时折后面的字, 续行和语言名对齐
  it.each([
    { language: "en", output: "en", columns: 55, value: ["English  (global, all projects)"] },
    { language: "en", output: "en", columns: 50, value: ["English  (global, all", "projects)"] },
    { language: "en", output: "en", columns: 40, value: ["English  (global,", "all projects)"] },
    { language: "en", output: "zh-CN", columns: 55, value: ["简体中文  (global, all projects)"] },
    {
      language: "en",
      output: "zh-CN",
      columns: 50,
      value: ["简体中文  (global, all", "projects)"],
    },
    {
      language: "en",
      output: "zh-CN",
      columns: 40,
      value: ["简体中文  (global,", "all projects)"],
    },
    { language: "zh-CN", output: "zh-CN", columns: 55, value: ["简体中文  （全局，所有项目）"] },
    { language: "zh-CN", output: "zh-CN", columns: 50, value: ["简体中文  （全局，所有项目）"] },
    {
      language: "zh-CN",
      output: "zh-CN",
      columns: 40,
      value: ["简体中文", "（全局，所有项目）"],
    },
    { language: "zh-CN", output: "en", columns: 55, value: ["English  （全局，所有项目）"] },
    { language: "zh-CN", output: "en", columns: 50, value: ["English  （全局，所有项目）"] },
    { language: "zh-CN", output: "en", columns: 40, value: ["English", "（全局，所有项目）"] },
  ] as const)(
    "keeps the language name whole and wraps only the note after it ($language, $output, $columns columns)",
    async ({ language, output, columns, value }) => {
      initI18n(language);
      const { app, lines } = await open({ languages: { project: "en", output } });
      await app.press(...TO_GENERAL);
      await app.resize(columns, 40);
      const name = `  ${t("config.language.output")}`;
      const at = lines().findIndex((line) => line.startsWith(name));
      const indent = " ".repeat(21);
      const row = lines().slice(at, at + value.length + 1);
      // 折行的地方行尾留着空格, 看不见, 不比
      expect(row.map((line) => line.trimEnd())).toEqual([
        name + " ".repeat(21 - stringWidth(name)) + value[0],
        ...value.slice(1).map((line) => indent + line),
        "",
      ]);
      app.unmount();
    },
  );
});
