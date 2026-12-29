import { type Key, renderToString } from "ink";
import { createElement as h } from "react";
import stripAnsi from "strip-ansi";
import { describe, expect, it, vi } from "vitest";
import {
  openTriage,
  pressTriageKey,
  readKey,
  TriageApp,
  TriageBoardView,
  type TriageCandidate,
  type TriageState,
} from "../src/cli/render/views/box.tsx";
import type { CardRow } from "../src/store/db/cards.ts";
import { t } from "../src/utils/i18n.ts";
import { trimFrame } from "./utils/frame.ts";
import { DOWN, type InkApp, LEFT, RIGHT, renderInk, UP } from "./utils/ink.ts";

// box triage 的看板 (用 Ink 画): 按键之后的状态、每一帧的画面; 滚动在进程里开 TriageApp 按键看
// 画面用 stripAnsi 比完整文本, 颜色和粗体不剥颜色单独比
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 config-board.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

/** 按给的宽高把看板的一帧画成字符串, 去掉末尾的空行 */
function renderTriageBoard(
  state: TriageState,
  candidates: TriageCandidate[],
  { columns, rows }: { columns: number; rows: number },
): string {
  return trimFrame(renderToString(h(TriageBoardView, { state, candidates, rows }), { columns }));
}

/** 按给的宽高在进程里开看板 */
function open(
  candidates: TriageCandidate[],
  size: { columns: number; rows: number },
): Promise<InkApp> {
  return renderInk(h(TriageApp, { candidates, onDone() {} }), size);
}

function row(id: string, type: CardRow["type"] = "bug", epic_id: string | null = null): CardRow {
  return {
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
  };
}

function candidate(
  id: string,
  type: CardRow["type"],
  card: TriageCandidate["card"],
  epic: TriageCandidate["epic"] = null,
): TriageCandidate {
  return { card, row: row(id, type, epic?.id ?? null), epic };
}

/** C1 没类型、没分组、没描述; C2 Bug, 在 E2; C3 技术债 */
function candidates(): TriageCandidate[] {
  return [
    candidate("C1", null, { title: "给 status 加颜色" }),
    candidate(
      "C2",
      "bug",
      { title: "init 在非空目录没拦住", description: "有 .git/ 时也应该拒绝" },
      { id: "E2", name: "Task 与检查" },
    ),
    candidate("C3", "debt", { title: "pool ls 的表格要处理中文宽度" }),
  ];
}

/** 从 state 起连着按几个键 */
function press(
  state: TriageState,
  ...actions: Parameters<typeof pressTriageKey>[1][]
): TriageState {
  return actions.reduce(pressTriageKey, state);
}

const opened = () => openTriage(candidates());

describe("pressTriageKey", () => {
  it("opens on the first card in pick mode, nothing picked, types as stored", () => {
    expect(opened()).toEqual({
      cursor: 0,
      typeCursor: null,
      picks: [
        { id: "C1", saved: null, type: null, picked: false },
        { id: "C2", saved: "bug", type: "bug", picked: false },
        { id: "C3", saved: "debt", type: "debt", picked: false },
      ],
    });
  });

  it("switches cards with ← → in a loop", () => {
    const s = opened();
    expect(press(s, "left")).toEqual({ ...s, cursor: 2 });
    expect(press(s, "right")).toEqual({ ...s, cursor: 1 });
    expect(press(s, "right", "right", "right").cursor).toBe(0);
    expect(press(s, "left", "left").cursor).toBe(1);
  });

  it("picks and unpicks a card that has a type with space", () => {
    const s = press(opened(), "right", "space");
    expect(s.picks[1]).toEqual({ id: "C2", saved: "bug", type: "bug", picked: true });
    expect(s.typeCursor).toBeNull();
    expect(press(s, "space").picks[1]).toEqual({
      id: "C2",
      saved: "bug",
      type: "bug",
      picked: false,
    });
  });

  it("opens the type selector on the first option for an unpicked card without a type", () => {
    const s = press(opened(), "space");
    expect(s).toEqual({ ...opened(), typeCursor: 0 });
  });

  it("moves through the five options with ← → in a loop, Dismiss last", () => {
    const s = press(opened(), "space");
    expect(press(s, "left").typeCursor).toBe(4);
    expect(press(s, "right", "right").typeCursor).toBe(2);
    expect(press(s, "right", "right", "right", "right", "right").typeCursor).toBe(0);
    // 选类型模式里 ← → 不换卡
    expect(press(s, "left").cursor).toBe(0);
  });

  it("writes the chosen type and picks the card on space or Enter, back in pick mode", () => {
    const chosen = { id: "C1", saved: null, type: "debt", picked: true };
    for (const key of ["space", "enter"] as const) {
      const s = press(opened(), "space", "right", "right", key);
      expect(s.typeCursor).toBeNull();
      expect(s.picks[0]).toEqual(chosen);
      expect(s.result).toBeUndefined();
    }
  });

  it("only goes back to pick mode on Dismiss", () => {
    for (const key of ["space", "enter"] as const) {
      expect(press(opened(), "space", "left", key)).toEqual(opened());
    }
  });

  it("unpicks a card without a type and clears the type chosen on the board", () => {
    const s = press(opened(), "space", "right", "space", "space");
    expect(s.picks[0]).toEqual({ id: "C1", saved: null, type: null, picked: false });
    expect(s.typeCursor).toBeNull();
  });

  it("ends with the picked cards and their types on Enter", () => {
    const s = press(opened(), "space", "right", "right", "enter", "left", "space", "enter");
    expect(s.result).toEqual([
      { id: "C1", type: "debt" },
      { id: "C3", type: "debt" },
    ]);
    expect(press(opened(), "enter").result).toEqual([]);
  });

  it("ends with nothing on Esc, in either mode", () => {
    const picked = press(opened(), "right", "space");
    expect(press(picked, "esc").result).toEqual([]);
    expect(press(picked, "left", "space", "esc")).toEqual({
      ...picked,
      cursor: 0,
      typeCursor: 0,
      result: [],
    });
  });

  it("ignores everything after the board ended", () => {
    const ended = press(opened(), "right", "space", "enter");
    for (const action of ["left", "right", "space", "enter", "esc"] as const) {
      expect(pressTriageKey(ended, action)).toBe(ended);
    }
  });
});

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

describe("readKey", () => {
  it("reads the arrows, space, Enter and Esc", () => {
    expect(readKey("", { ...NO_KEY, leftArrow: true })).toBe("left");
    expect(readKey("", { ...NO_KEY, rightArrow: true })).toBe("right");
    expect(readKey("", { ...NO_KEY, upArrow: true })).toBe("up");
    expect(readKey("", { ...NO_KEY, downArrow: true })).toBe("down");
    expect(readKey(" ", NO_KEY)).toBe("space");
    expect(readKey("\r", { ...NO_KEY, return: true })).toBe("enter");
    expect(readKey("", { ...NO_KEY, escape: true })).toBe("esc");
  });

  it("treats Ctrl+C as Esc", () => {
    expect(readKey("c", { ...NO_KEY, ctrl: true })).toBe("esc");
  });

  it("does not take h j k l as arrows, nor space with Ctrl or Meta", () => {
    for (const input of ["h", "j", "k", "l", "r", "q"]) {
      expect(readKey(input, NO_KEY)).toBeNull();
    }
    expect(readKey(" ", { ...NO_KEY, meta: true })).toBeNull();
    expect(readKey(" ", { ...NO_KEY, ctrl: true })).toBeNull();
  });
});

describe("renderTriageBoard", () => {
  // 整帧的排法 (footer 的位置、折行、滚动) 写死文字; 单独比一行的文字和颜色时用 t
  const rule = "─".repeat(56);
  const head = (picked: number) => ["Box Triage Board", `${picked}/3 Selected`, rule];
  // tab 条在内容区里, 和上面的横线之间空一行; 两端没有 < >
  const tabs = " C1    C2    C3";
  // 提示一共 69 列, 60 列的终端里 Esc quit 折到第二行
  const pickHints = ["← → switch   ↑ ↓ scroll   Space pick / unpick   Enter done", "Esc quit"];
  const draw = (s: TriageState, list = candidates(), columns = 60, rows = 40) =>
    renderTriageBoard(s, list, { columns, rows });
  const lines = (frame: string) => stripAnsi(frame).split("\n");

  it("shows the title, tabs, the current card and the pick hints", () => {
    const frame = draw(press(opened(), "right", "space"));
    expect(lines(frame)).toEqual([
      ...head(1),
      "",
      tabs,
      "",
      "C2 init 在非空目录没拦住  Bug   Accepted ",
      "| epic: E2 Task 与检查",
      "| description: 有 .git/ 时也应该拒绝",
      "",
      rule,
      ...pickHints,
    ]);
    // 标题粗体, 计数青色粗体, 横线暗色, 当前 tab 反色, 编号粗体, 类型反色, Accepted 绿底, 分组编号蓝色
    expect(
      frame.startsWith(
        `\x1b[1m${t("box.triage.title")}\x1b[22m\n` +
          `\x1b[1m\x1b[36m${t("box.triage.selected", { picked: 1, total: 3 })}\x1b[39m\x1b[22m\n` +
          `\x1b[2m${rule}\x1b[22m\n`,
      ),
    ).toBe(true);
    expect(frame).toContain("\x1b[7m C2 \x1b[27m");
    expect(frame).toContain(
      `\x1b[1mC2\x1b[22m init 在非空目录没拦住 \x1b[7m ${t("card.type.bug")} \x1b[27m \x1b[42m ${t("box.triage.accepted")} \x1b[49m`,
    );
    expect(frame).toContain(`| ${t("box.triage.epic")}: \x1b[34mE2\x1b[39m Task 与检查`);
    expect(frame).toContain(`\x1b[2m${t("box.triage.hint.switch")}\x1b[22m`);
  });

  it("shows — for a card without a type, and the type chosen on the board once set", () => {
    const frame = draw(opened());
    expect(lines(frame)[6]).toBe("C1 给 status 加颜色 —");
    expect(frame).toContain("加颜色 \x1b[2m—\x1b[22m");
    expect(lines(draw(press(opened(), "space", "right", "right", "enter")))[6]).toBe(
      `C1 给 status 加颜色  ${t("card.type.debt")}   ${t("box.triage.accepted")} `,
    );
  });

  it("shows Undefined on the epic line for a card without an epic, with no epic description", () => {
    const frame = draw(opened());
    expect(lines(frame).slice(7, 9)).toEqual([
      `| ${t("box.triage.epic")}: ${t("box.triage.unset")}`,
      `| ${t("box.triage.description")}: ${t("box.triage.unset")}`,
    ]);
    expect(frame).toContain(`| ${t("box.triage.epic")}: \x1b[2m${t("box.triage.unset")}\x1b[22m`);
    expect(frame).toContain(
      `| ${t("box.triage.description")}: \x1b[2m${t("box.triage.unset")}\x1b[22m`,
    );
  });

  it("puts the footer one blank line below the content instead of the bottom of the terminal", () => {
    expect(lines(draw(opened()))).toEqual([
      ...head(0),
      "",
      " C1    C2    C3",
      "",
      "C1 给 status 加颜色 —",
      "| epic: Undefined",
      "| description: Undefined",
      "",
      rule,
      ...pickHints,
    ]);
    // 选类型模式的 footer 多一行选择条, 上面一样空一行
    expect(lines(draw(press(opened(), "space"))).slice(8)).toEqual([
      "| description: Undefined",
      "",
      rule,
      "Select a type:  Story   Bug   Tech Debt   Spike   Dismiss ",
      "← → choose   Enter confirm   Esc quit",
    ]);
  });

  it("draws each card at its own height, so the footer moves with the current card", () => {
    const list = candidates();
    // 描述折成两行: C3 的内容区占 4 行, 其他卡 3 行
    list[2] = candidate("C3", "debt", {
      title: list[2].card.title,
      description: "中文".repeat(25),
    });
    const short = lines(draw(opened(), list));
    const tall = lines(draw(press(opened(), "left"), list));
    expect(short.slice(8, 11)).toEqual(["| description: Undefined", "", rule]);
    expect(tall.slice(8, 12)).toEqual([
      `| description: ${"中文".repeat(11)}`,
      "中文".repeat(14),
      "",
      rule,
    ]);
    expect(tall).toHaveLength(short.length + 1);
  });

  it("switches the footer to the type selector, the current option inverse, Dismiss red", () => {
    const label = t("box.triage.selectType");
    const story = t("card.type.story");
    const bug = t("card.type.bug");
    const debt = t("card.type.debt");
    const spike = t("card.type.spike");
    const dismiss = t("box.triage.dismiss");
    const frame = draw(press(opened(), "space", "right"));
    expect(lines(frame).slice(-2)).toEqual([
      `${label}  ${story}   ${bug}   ${debt}   ${spike}   ${dismiss} `,
      [t("box.triage.hint.choose"), t("box.triage.hint.confirm"), t("box.triage.hint.quit")].join(
        "   ",
      ),
    ]);
    expect(frame).toContain(
      `${label}  ${story}  \x1b[7m ${bug} \x1b[27m  ${debt}   ${spike}  \x1b[31m ${dismiss} \x1b[39m`,
    );
    // Dismiss 选中时红底白字
    expect(draw(press(opened(), "space", "left"))).toContain(
      `${spike}  \x1b[41m\x1b[37m ${dismiss} \x1b[39m\x1b[49m`,
    );
  });

  it("keeps ↑ ↓ scroll as dim as the other hints, whether the card fits or scrolls", async () => {
    // 描述折成两行, 一共 4 行; 13 行的终端里内容区剩 3 行
    const list = [candidate("C1", "story", { title: "x", description: "中文".repeat(25) })];
    const app = await open(list, { columns: 60, rows: 40 });
    const fits = app.frame();
    await app.resize(60, 13);
    const scrolls = app.frame();
    app.unmount();
    expect(stripAnsi(fits)).not.toContain("more");
    expect(stripAnsi(scrolls)).toContain("↓ 2 more");
    for (const frame of [fits, scrolls]) {
      expect(frame).toContain(`\x1b[2m${t("box.triage.hint.scroll")}\x1b[22m`);
      expect(frame).not.toContain("\x1b[9m");
    }
  });

  it("keeps the continuation lines of the title and the description free of leading spaces", () => {
    const list = [
      candidate("C1", "story", {
        title: "pool ls 的表格要处理中文宽度",
        description: "有 .git/ 时也应该拒绝 还有 node_modules 目录",
      }),
    ];
    const s = openTriage(list);
    expect(lines(renderTriageBoard(s, list, { columns: 30, rows: 40 })).slice(6, 12)).toEqual([
      "C1 pool ls",
      "的表格要处理中文宽度  Story ",
      "| epic: Undefined",
      "| description: 有 .git/",
      "时也应该拒绝 还有 node_modules",
      "目录",
    ]);
    // 英文在空格处折行, 折下来的空格不留在续行开头; 标题行刚好占满一行时不多折出空行
    const english = [
      candidate("C1", "story", {
        title: "fix the status colors when the terminal is narrow",
        description: "the rule and the hints should both wrap at the same width",
      }),
    ];
    expect(
      lines(renderTriageBoard(openTriage(english), english, { columns: 30, rows: 40 })).slice(
        6,
        12,
      ),
    ).toEqual([
      "C1 fix the status colors when",
      "the terminal is narrow  Story ",
      "| epic: Undefined",
      "| description: the rule and",
      "the hints should both wrap at",
      "the same width",
    ]);
    // 一行刚好占满时, 断开处的空格折到下一行开头, 要去掉
    const exact = [
      candidate("C1", "story", {
        title: "the status colours break at narrow widths",
        description: "the hints wraps at the same width as the rule",
      }),
    ];
    expect(
      lines(renderTriageBoard(openTriage(exact), exact, { columns: 30, rows: 40 })).slice(6, 11),
    ).toEqual([
      "C1 the status colours break at",
      "narrow widths  Story ",
      "| epic: Undefined",
      "| description: the hints wraps",
      "at the same width as the rule",
    ]);
  });

  describe("on a short terminal", () => {
    // C3 的描述折成 4 行: 宽 30 时内容一共 8 行 (标题 3 行: Tech Debt 徽章在空格处折开, epic 1 行、描述 4 行)
    const list = candidates();
    list[2] = candidate("C3", "debt", {
      title: list[2].card.title,
      description: "中文".repeat(25),
    });
    // 16 行: 标题区 3、空行、tab 条、空行、空行、footer 4 (横线、提示 3 行), 内容区剩 5 行, 最大偏移 8 - 4 = 4
    const size = { columns: 30, rows: 16 };
    const openLast = async (list: TriageCandidate[]) => {
      const app = await open(list, size);
      await app.press(LEFT);
      return app;
    };
    /** 换到 C3, 按几次 ↓ 之后的一帧 */
    const at = async (scroll: number) => {
      const app = await openLast(list);
      await app.press(...Array(scroll).fill(DOWN));
      const frame = trimFrame(app.frame());
      app.unmount();
      return frame;
    };
    const rule30 = "─".repeat(26);
    const frame = (content: string[]) => [
      "Box Triage Board",
      "0/3 Selected",
      rule30,
      "",
      " C1    C2    C3 ",
      "",
      ...content,
      "",
      rule30,
      "← → switch   ↑ ↓ scroll",
      "Space pick / unpick",
      "Enter done   Esc quit",
    ];

    it("scrolls only the card, with a dim count only on the side with more, header and footer kept", async () => {
      // 偏移 0: 顶上没有提示行, 内容 4 行加 ↓; 中间上下各一行提示; 到底 ↑ 加内容 4 行
      expect(lines(await at(0))).toEqual(
        frame([
          "C3 pool ls",
          "的表格要处理中文宽度  Tech ",
          "Debt ",
          "| epic: Undefined",
          "↓ 4 more",
        ]),
      );
      expect(lines(await at(2))).toEqual(
        frame([
          "↑ 2 more",
          "Debt ",
          "| epic: Undefined",
          "| description: 中文中文中文中",
          "↓ 3 more",
        ]),
      );
      expect(lines(await at(4))).toEqual(
        frame([
          "↑ 4 more",
          "| description: 中文中文中文中",
          "文中文中文中文中文中文中文中文",
          "中文中文中文中文中文中文中文中",
          "文中文中文中文中文中文中文",
        ]),
      );
      expect(await at(2)).toContain(`\x1b[2m↑ ${t("common.scroll.more", { count: 2 })}\x1b[22m`);
      expect(await at(2)).toContain(`\x1b[2m↓ ${t("common.scroll.more", { count: 3 })}\x1b[22m`);
    });

    it("scrolls one row with ↑ ↓ and stops at both ends", async () => {
      const app = await openLast(list);
      await app.press(...Array(9).fill(DOWN));
      expect(trimFrame(app.frame())).toBe(await at(4));
      await app.press(UP);
      expect(trimFrame(app.frame())).toBe(await at(3));
      await app.press(...Array(9).fill(UP));
      expect(trimFrame(app.frame())).toBe(await at(0));
      await app.press(DOWN);
      expect(trimFrame(app.frame())).toBe(await at(1));
      app.unmount();
    });

    it("stays still with ↑ ↓ when the card fits", async () => {
      const app = await open(list, { columns: 60, rows: 40 });
      const before = app.frame();
      await app.press(DOWN);
      expect(app.frame()).toBe(before);
      await app.press(UP);
      expect(app.frame()).toBe(before);
      app.unmount();
    });

    it("keeps the scroll position after the terminal shrinks until one row of the card shows", async () => {
      const app = await openLast(list);
      await app.press(DOWN, DOWN);
      const before = app.frame();
      // 11 行: 内容区 1 行, 画当前滚到的那一行; 页尾 4 行只放得下 3 行
      await app.resize(30, 11);
      expect(lines(trimFrame(app.frame()))).toEqual(frame(["Debt "]).slice(0, 11));
      await app.resize(30, 16);
      expect(app.frame()).toBe(before);
      // 拉高到 18 行: 内容区 7 行, 最大偏移 8 - 6 = 2; 先滚到底 (偏移 4), 再拉高时停在 2
      await app.press(DOWN, DOWN);
      await app.resize(30, 11);
      await app.resize(30, 18);
      expect(lines(trimFrame(app.frame())).slice(6, 13)).toEqual([
        "↑ 2 more",
        "Debt ",
        "| epic: Undefined",
        "| description: 中文中文中文中",
        "文中文中文中文中文中文中文中文",
        "中文中文中文中文中文中文中文中",
        "文中文中文中文中文中文中文",
      ]);
      app.unmount();
    });

    it("counts ↓ pressed while only one row of the card shows", async () => {
      // 40 行时放得下, 没滚过; 11 行时内容区 1 行
      const app = await open(list, { columns: 30, rows: 40 });
      await app.press(LEFT);
      expect(stripAnsi(app.frame())).not.toContain("more");
      await app.resize(30, 11);
      expect(lines(trimFrame(app.frame()))).toEqual(frame(["C3 pool ls"]).slice(0, 11));
      await app.press(DOWN, DOWN);
      expect(lines(trimFrame(app.frame()))).toEqual(frame(["Debt "]).slice(0, 11));
      await app.resize(30, 16);
      expect(lines(trimFrame(app.frame()))).toEqual(
        frame([
          "↑ 2 more",
          "Debt ",
          "| epic: Undefined",
          "| description: 中文中文中文中",
          "↓ 3 more",
        ]),
      );
      app.unmount();
    });

    it("starts a card from its top after ← →", async () => {
      // C2 和 C3 都放不下
      const both = [list[0], { ...list[2], row: row("C2") }, list[2]];
      const app = await openLast(both);
      const top = app.frame();
      await app.press(DOWN, DOWN, LEFT);
      expect(lines(app.frame())[6]).toBe("C2 pool ls");
      await app.press(DOWN, DOWN, RIGHT);
      expect(app.frame()).toBe(top);
      app.unmount();
    });

    it("does not scroll with ↑ ↓ while choosing a type", async () => {
      // 没类型的一张, 放不下
      const untyped = [{ ...list[2], row: row("C1", null) }];
      const app = await open(untyped, size);
      await app.press(DOWN, DOWN, " ");
      const before = app.frame();
      expect(stripAnsi(before)).toContain("↑ 2 more");
      await app.press(DOWN);
      expect(app.frame()).toBe(before);
      await app.press(UP);
      expect(app.frame()).toBe(before);
      app.unmount();
    });

    it("keeps every row of a wrapped tab bar, squeezing only the card", () => {
      // 14 张卡的 tab 条在宽 30 时折成 3 行; 内容区剩 3 行: 偏移 0 时内容 2 行加 ↓, 一共 7 行
      const many = Array.from({ length: 14 }, (_, i) =>
        candidate(`C${i + 1}`, "bug", { title: "x", description: "中文".repeat(30) }),
      );
      const frame = renderTriageBoard(openTriage(many), many, size);
      expect(lines(frame).slice(3, 11)).toEqual([
        "",
        " C1    C2    C3    C4    C5",
        " C6    C7    C8    C9    C10",
        " C11    C12    C13    C14",
        "",
        "C1 x  Bug ",
        "| epic: Undefined",
        "↓ 5 more",
      ]);
    });

    it("cuts the footer from its last row and keeps one row of the card, under a whole tab bar", async () => {
      // 12 行刚好放下 1 行内容和整个 footer; 8 行时 footer 全裁掉
      const whole = frame(["C3 pool ls"]);
      const app = await openLast(list);
      for (const rows of [12, 11, 10, 9, 8, 7]) {
        await app.resize(30, rows);
        expect(lines(trimFrame(app.frame())), `${rows} rows`).toEqual(
          lines(trimFrame(whole.slice(0, rows).join("\n"))),
        );
      }
      app.unmount();
    });
  });
});
