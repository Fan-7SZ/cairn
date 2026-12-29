import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cairnDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { successLine } from "./utils/result.ts";

// 三个 Ink 看板画在备用屏里: 开着看板调终端尺寸再退出, 滚动历史和屏幕里都不留看板的行
// 普通屏上调矮时帧顶上几行被终端挤进滚动历史, 调窄时横线折行, Ink 都擦不干净; 备用屏不碰滚动历史
// 第一组每个看板一次走完: 打标记和命令行, 起命令, 逐行调矮、一次调矮多行、调窄 (超过 4 列横线才折行)、调高, 退出

const MARK = "=== before board ===";
const ESC = "\x1b";
const ENTER = "\r";
const DOWN = "\x1b[B";
const RIGHT = "\x1b[C";

/** 开着看板依次调尺寸: 80×24 起, 逐行矮到 21, 一下矮到 15, 窄到 70, 高到 40 */
async function resizeAround(term: PtyTerminal): Promise<void> {
  for (const rows of [23, 22, 21]) await term.resize(80, rows);
  await term.resize(80, 15);
  await term.resize(70, 15);
  await term.resize(70, 40);
}

/** 屏幕上去掉空行剩下的 */
function shown(term: PtyTerminal): string[] {
  return term.screen().filter((line) => line !== "");
}

describe("boards draw on the alternate screen", () => {
  let fakeProject: FakeProject;
  let home: string;
  let term: PtyTerminal;

  beforeEach(() => {
    fakeProject = fakeInit();
    // config 打出写进用户目录的文件路径, HOME 自己建才知道是哪个
    home = join(fakeProject.base, "home");
    mkdirSync(home);
    term = openPty(80, 24, { HOME: home });
  });

  afterEach(() => {
    term?.dispose();
    fakeProject.cleanup();
  });

  async function start(...args: string[]): Promise<void> {
    await term.print(`${MARK}\n$ cairn ${args.join(" ")}\n`);
    term.run(fakeProject.root, ...args);
  }

  it("config leaves no board rows after resizing, only the changes and Success", async () => {
    const title = t("config.board.title");
    await start("config");
    await term.waitFor(title);
    await resizeAround(term);
    await term.press(" ");
    await term.press(ENTER);
    await term.waitFor(t("config.board.apply", { count: 1 }));
    await term.press(ENTER);
    expect(await term.exited()).toBe(0);

    expect(term.buffer().filter((line) => line.includes(title))).toEqual([]);
    expect(shown(term)).toEqual([
      MARK,
      "$ cairn config",
      "project set: allow → ask",
      successLine(t("config.saved", { file: cairnDataPaths(home, FAKE_ID).configure })),
    ]);
  });

  it("box triage leaves no board rows after resizing, only the picked cards", async () => {
    await cairn(fakeProject.root, "box", "add", "给 status 加颜色", "-t", "story");
    await cairn(fakeProject.root, "box", "add", "导出 csv", "-t", "story");
    const title = t("box.triage.title");
    await start("box", "triage");
    await term.waitFor(title);
    await resizeAround(term);
    await term.press(" ");
    await term.press(ENTER);
    expect(await term.exited()).toBe(0);

    expect(term.buffer().filter((line) => line.includes(title))).toEqual([]);
    expect(shown(term)).toEqual([
      MARK,
      "$ cairn box triage",
      successLine(t("box.movedToPool", { id: "C1" })),
    ]);
  });

  it("card edit leaves no board rows after resizing, nothing printed on Esc", async () => {
    await cairn(fakeProject.root, "box", "add", "给 status 加颜色", "-t", "story");
    const title = t("common.edit.title.card", { id: "C1" });
    await start("card", "edit", "C1");
    await term.waitFor(title);
    await resizeAround(term);
    await term.press(ESC);
    expect(await term.exited()).toBe(0);

    expect(term.buffer().filter((line) => line.includes(title))).toEqual([]);
    expect(shown(term)).toEqual([MARK, "$ cairn card edit C1"]);
  });
});

// Ink 进备用屏不把光标移回左上角, 从原来屏幕的光标那一行往下画; 命令行在最底下时最容易看出看板没从第 1 行开始
describe("boards start on the first row when the command line is at the bottom", () => {
  /** 开看板之前打满一屏的输出 */
  const PRINTED = Array.from({ length: 60 }, (_, i) => `row ${i + 1}`);

  let fakeProject: FakeProject;
  let term: PtyTerminal;

  beforeEach(() => {
    fakeProject = fakeInit();
    term = openPty(80, 50);
  });

  afterEach(() => {
    term?.dispose();
    fakeProject.cleanup();
  });

  /** 打满一屏后开看板, 按一次键、调几次尺寸, 每一步都查标题在哪一行, 再按 Esc 退出 */
  async function walk(
    args: string[],
    {
      title,
      lastHint,
      key,
    }: {
      title: string;
      /** footer 里最后一个按键提示 */
      lastHint: string;
      /** 让画面变的键 */
      key: string;
    },
  ): Promise<void> {
    /** 返回标题出现在屏幕的哪几行, 从 1 数 */
    const titleRows = () =>
      term.screen().flatMap((line, i) => (line.includes(title) ? [i + 1] : []));

    await term.print(`${[...PRINTED, `$ cairn ${args.join(" ")}`].join("\n")}\n`);
    term.run(fakeProject.root, ...args);
    await term.waitFor(title);
    expect(titleRows()).toEqual([1]);

    // 最后一行有字的是 footer, 它下面还有空行
    const opened = term.screen();
    const bottom = opened.findLastIndex((line) => line !== "");
    expect(opened[bottom]).toContain(lastHint);
    expect(bottom + 1).toBeLessThan(50);

    await term.press(key);
    expect(term.screen()).not.toEqual(opened);
    expect(titleRows()).toEqual([1]);

    for (const [columns, rows] of [
      [80, 60],
      [80, 12],
      [60, 12],
      [60, 50],
    ]) {
      await term.resize(columns, rows);
      expect(titleRows(), `${columns}×${rows}`).toEqual([1]);
    }

    await term.press(ESC);
    expect(await term.exited()).toBe(0);
    const buffer = term.buffer();
    expect(buffer.filter((line) => line.includes(title))).toEqual([]);
    expect(buffer.slice(0, PRINTED.length)).toEqual(PRINTED);
  }

  it("config stays on the first row when switching groups and resizing", async () => {
    await walk(["config"], {
      title: t("config.board.title"),
      lastHint: t("config.board.hint.quit"),
      key: RIGHT,
    });
  });

  it("box triage stays on the first row when going from a short card to a long one and resizing", async () => {
    await cairn(fakeProject.root, "box", "add", "给 status 加颜色", "-t", "story");
    const long = "导出的列和 pool ls 一样, 按编号排. ".repeat(20);
    await cairn(fakeProject.root, "box", "add", "导出 csv", "-t", "story", "-d", long);
    await walk(["box", "triage"], {
      title: t("box.triage.title"),
      lastHint: t("box.triage.hint.quit"),
      key: RIGHT,
    });
  });

  it("card edit stays on the first row when moving the cursor and resizing", async () => {
    await cairn(fakeProject.root, "box", "add", "给 status 加颜色", "-t", "story");
    await walk(["card", "edit", "C1"], {
      title: t("common.edit.title.card", { id: "C1" }),
      lastHint: t("common.edit.hint.quit"),
      key: DOWN,
    });
  });
});
