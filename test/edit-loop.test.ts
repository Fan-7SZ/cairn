import { createElement as h } from "react";
import stripAnsi from "strip-ansi";
import { afterEach, describe, expect, it, type Mock, vi } from "vitest";
import { z } from "zod";
import { cardEdit } from "../src/cli/render/views/card.tsx";
import { EditApp } from "../src/cli/render/views/edit/board.tsx";
import type { EditData } from "../src/cli/render/views/edit/model.ts";
import { projectEdit } from "../src/cli/render/views/project.tsx";
import { versionEdit } from "../src/cli/render/views/version.tsx";
import { CardSchema } from "../src/store/schemas/card.ts";
import { MaterialSchema, Text } from "../src/store/schemas/common.ts";
import { ProjectEditSchema } from "../src/store/schemas/project.ts";
import { VersionSchema } from "../src/store/schemas/version.ts";
import { t } from "../src/utils/i18n.ts";
import { trimFrame } from "./utils/frame.ts";
import {
  BACKSPACE,
  DOWN,
  ENTER,
  ESC,
  type InkApp,
  LEFT,
  RIGHT,
  renderInk,
  SHIFT_DOWN,
  SHIFT_TAB,
  SHIFT_UP,
  TAB,
  UP,
} from "./utils/ink.ts";

// 在进程里开编辑看板, 按一串键, 看画面和交出的结果
// 输入框里的字走真的 ink-text-input: 删字一个一个退格, 再一个一个打
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设; 确认条选中哪一项只看反色
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const card = {
  title: "登录页改版",
  description: "支持手机号验证码登录\n邮箱登录保留",
  materials: [{ source: "讨论.md", tag: "讨论" }, { source: "https://www.figma.com/file/login" }],
};
const FIGMA = "https://www.figma.com/file/login";

/** 开着的看板和它的 onDone */
type Board = InkApp & { onDone: Mock<(result: EditData | null) => void> };

/** 开着的看板, 每条用例结束时卸载 */
const apps: InkApp[] = [];
afterEach(() => {
  for (const app of apps.splice(0)) app.unmount();
});

/** 开一个对象的看板, 按完给的键 */
async function mount(
  target: Parameters<typeof EditApp>[0]["target"],
  viewInfo: Parameters<typeof EditApp>[0]["viewInfo"],
  keys: string[],
): Promise<Board> {
  const onDone = vi.fn<(result: EditData | null) => void>();
  const app = await renderInk(h(EditApp, { target, viewInfo, onDone }), {
    columns: 120,
    rows: 40,
  });
  apps.push(app);
  await app.press(...keys);
  return { ...app, onDone };
}

/** 行: 0 title, 1 description, 2 materials 标题, 3 materials 1 (带 tag), 4 materials 2, 5 materials + add, 6 acceptance 标题, 7 acceptance + add */
const opened = (...keys: string[]) =>
  mount({ id: "C5", schema: CardSchema, data: card }, cardEdit(), keys);
/** version 空文件的行: 0 goal, 1 criteria 标题, 2 criteria + add, 3 build, 4 tag, 5 materials 标题, 6 materials + add */
const version = (data: EditData = {}, ...keys: string[]) =>
  mount({ id: "0.2.0", schema: VersionSchema, data }, versionEdit(), keys);

/** 按 n 次 ↓ */
const downs = (n: number) => Array<string>(n).fill(DOWN);
/** 在输入框里退格删掉 n 个字, 再一个一个打出 text */
const retype = (n: number, text = "") => [...Array<string>(n).fill(BACKSPACE), ...text];

/** 返回看板交出的结果, 还没结束返回 undefined */
const result = (app: Board) => app.onDone.mock.lastCall?.[0];

/** 返回去掉颜色和末尾空行的各行 */
const plain = (app: Board) => trimFrame(stripAnsi(app.frame())).split("\n");

/** 读出画面上的状态: 改了几项、光标那一行、footer 的说明或确认条、按键提示 */
function screen(app: Board) {
  const raw = trimFrame(app.frame()).split("\n");
  const lines = plain(app);
  // footer 从最后一条横线往下: 说明或确认条一行, 按键提示折成几行就占几行
  const rule = lines.findLastIndex((line) => line.startsWith("─"));
  return {
    changed: lines[1],
    cursor: lines.find((line) => line.startsWith("›")),
    bar: raw[rule + 1],
    hints: lines.slice(rule + 2).join("\n"),
  };
}

/** 返回页头的改动数 */
const changedCount = (count: number) => t("common.edit.changed", { count });

/** 按 Ink 的画法返回确认条: 问句, 选中的选项反色 */
const asking = (question: string, choice: "Yes" | "No") =>
  choice === "Yes"
    ? `${question}  \u001b[7m ${t("common.yes")} \u001b[27m  ${t("common.no")}`
    : `${question}   ${t("common.yes")}  \u001b[7m ${t("common.no")} \u001b[27m`;

/** 列出几种按键提示, 之间空三格 */
const FIELD_HINTS = [
  t("common.edit.hint.select"),
  t("common.edit.hint.nextField"),
  t("common.edit.hint.edit"),
  t("common.edit.hint.resetField"),
  t("common.edit.hint.resetAll"),
  t("common.edit.hint.save"),
  t("common.edit.hint.quit"),
].join("   ");
// 资料一项的, 120 列放不下, 折成两行
const ITEM_HINTS = `${[
  t("common.edit.hint.select"),
  t("common.edit.hint.nextField"),
  t("common.edit.hint.edit"),
  t("common.edit.hint.description"),
  t("common.edit.hint.tag"),
  t("common.edit.hint.delete"),
  t("common.edit.hint.move"),
  t("common.edit.hint.resetList"),
].join("   ")}\n${[
  t("common.edit.hint.resetAll"),
  t("common.edit.hint.save"),
  t("common.edit.hint.quit"),
].join("   ")}`;
const INPUT_HINTS = [t("common.edit.hint.done"), t("common.edit.hint.cancel")].join("   ");
const CONFIRM_HINTS = [
  t("common.edit.hint.choose"),
  t("common.edit.hint.confirm"),
  t("common.edit.hint.back"),
].join("   ");

/** 列出 card 的字段说明 */
const TITLE_GUIDE = t("card.editGuide.title");
const DESCRIPTION_GUIDE = t("card.editGuide.description");
const MATERIALS_GUIDE = t("card.editGuide.materials");
const ACCEPTANCE_GUIDE = t("card.editGuide.acceptance");

/** 列表末尾新增那一行的文字, 和输入框没通过校验的提示 */
const ADD = t("common.edit.addItem");
const REQUIRED = t("common.edit.required");

describe("edit and save", () => {
  it("edits title in an input prefilled with its value, then saves after Save 1 change? (default Yes)", async () => {
    const app = await opened(ENTER);
    // 输入框预填原值, 光标在末尾 (反色空格)
    expect(screen(app)).toEqual({
      changed: changedCount(0),
      cursor: "› title          登录页改版 ",
      bar: TITLE_GUIDE,
      hints: INPUT_HINTS,
    });
    await app.press(...retype(card.title.length, "新标题"), ENTER, "s");
    expect(screen(app)).toEqual({
      changed: changedCount(1),
      cursor: "› title *        新标题",
      bar: asking(t("common.edit.question.save", { count: 1 }), "Yes"),
      hints: CONFIRM_HINTS,
    });
    await app.press(ENTER);
    expect(result(app)).toEqual({ ...card, title: "新标题" });
  });

  it("writes back only on Enter: N changed and * follow the board, not the input", async () => {
    const app = await opened(ENTER, ...retype(card.title.length, "新标题"));
    expect(screen(app)).toMatchObject({
      changed: changedCount(0),
      cursor: "› title          新标题 ",
    });
    await app.press(ENTER);
    expect(screen(app)).toMatchObject({
      changed: changedCount(1),
      cursor: "› title *        新标题",
    });
  });

  it("clears an optional field without a check, and clearing it drops the key", async () => {
    const { description: _, ...rest } = card;
    const app = await opened(DOWN, ENTER, ...retype(card.description.length), ENTER);
    expect(screen(app)).toEqual({
      changed: changedCount(1),
      cursor: "› description *  —",
      bar: DESCRIPTION_GUIDE,
      hints: FIELD_HINTS,
    });
    await app.press("s", ENTER);
    expect(result(app)).toEqual(rest);
  });

  it("drops an optional field answered with whitespace only; on an empty field that is no change", async () => {
    const { description: _, ...rest } = card;
    // \n 是 Ctrl+J, 打进输入框是换行
    const spaces = await opened(
      DOWN,
      ENTER,
      ...retype(card.description.length, " \n  "),
      ENTER,
      "s",
      ENTER,
    );
    expect(result(spaces)).toEqual(rest);
    // build 打开时没有值: 输入空白不算改, s 不问, Esc 直接退出
    const blank = await version({}, ...downs(3), ENTER, ..."   ", ENTER);
    expect(screen(blank)).toEqual({
      changed: changedCount(0),
      cursor: "› build        —",
      bar: t("version.editGuide.build"),
      hints: FIELD_HINTS,
    });
    const before = blank.frame();
    await blank.press("s");
    expect(blank.frame()).toBe(before);
    await blank.press(ESC);
    expect(result(blank)).toBe(null);
  });

  it("uses the same single-line input for version goal and build; criteria is a list added on + add", async () => {
    // criteria 在 + add 上 Enter 加一项, 光标留在新加的项上 (2), 再下两行越过 + add 到 build
    const done = await version(
      {},
      ENTER,
      "g",
      ENTER,
      DOWN,
      DOWN,
      ENTER,
      "c",
      ENTER,
      DOWN,
      DOWN,
      ENTER,
      "b",
      ENTER,
      "s",
    );
    expect(screen(done)).toEqual({
      changed: changedCount(3),
      cursor: "› build *      b",
      bar: asking(t("common.edit.question.save", { count: 3 }), "Yes"),
      hints: CONFIRM_HINTS,
    });
    await done.press(ENTER);
    expect(result(done)).toEqual({ goal: "g", criteria: ["c"], build: "b" });
  });

  it("tags a version criteria item with t, like any list item", async () => {
    const tagged = await version(
      {},
      DOWN,
      DOWN,
      ENTER,
      "c",
      ENTER,
      "t",
      ..."详细",
      ENTER,
      "s",
      ENTER,
    );
    expect(result(tagged)).toEqual({ criteria: [{ tag: "详细", text: "c" }] });
  });

  it("goes back to the board when Save is answered No, and saves on the next s", async () => {
    const no = await opened(ENTER, ...retype(card.title.length, "x"), ENTER, "s", RIGHT, ENTER);
    expect(screen(no)).toEqual({
      changed: changedCount(1),
      cursor: "› title *        x",
      bar: TITLE_GUIDE,
      hints: FIELD_HINTS,
    });
    expect(result(no)).toBe(undefined);
    await no.press("s", ENTER);
    expect(result(no)).toEqual({ ...card, title: "x" });
  });

  it("ignores ↑ ↓ ← → and letters while the input is open", async () => {
    const editing = await opened(DOWN, ENTER);
    const before = plain(editing);
    await editing.press(UP, DOWN, SHIFT_UP, LEFT, RIGHT, "d", "t", "r", "R", "s");
    // 看板不理这些键: 光标不挪、不删、不改 tag、不问; 方向键只挪输入框里的光标, 字母打进输入框
    expect(plain(editing)).toEqual(
      before.map((line) =>
        line === "                 邮箱登录保留 " ? "                 邮箱登录保留dtrRs " : line,
      ),
    );
    expect(screen(editing)).toMatchObject({ changed: changedCount(0), hints: INPUT_HINTS });
  });
});

describe("required", () => {
  it("keeps a cleared title in the input with an error, writes nothing, and clears the error on input", async () => {
    const blocked = await opened(ENTER, ...retype(card.title.length), ENTER);
    const error = {
      changed: changedCount(0),
      cursor: `› title           ${REQUIRED}`,
      bar: TITLE_GUIDE,
      hints: INPUT_HINTS,
    };
    expect(screen(blocked)).toEqual(error);
    await blocked.press(ENTER);
    expect(screen(blocked)).toEqual(error);
    // 只有空白也拦: title 的 schema 先去掉首尾空白
    const spaces = await opened(ENTER, ...retype(card.title.length, "  "), ENTER);
    expect(screen(spaces)).toEqual({ ...error, cursor: `› title             ${REQUIRED}` });
    await blocked.press("x");
    expect(screen(blocked)).toEqual({ ...error, cursor: "› title          x " });
    await blocked.press(ENTER);
    expect(screen(blocked)).toMatchObject({
      changed: changedCount(1),
      cursor: "› title *        x",
    });
  });

  it("keeps a cleared list item in the input with an error, for an added one too", async () => {
    const item = await opened(...downs(3), ENTER, ...retype("讨论.md".length), ENTER);
    expect(screen(item)).toEqual({
      changed: changedCount(0),
      cursor: `›   1. [讨论]  ${REQUIRED}`,
      bar: MATERIALS_GUIDE,
      hints: INPUT_HINTS,
    });
    expect(plain(item)[11]).toBe(`    2. ${FIGMA}`);
    const added = await opened(UP, ENTER, ENTER);
    expect(screen(added)).toEqual({
      changed: changedCount(0),
      cursor: `›   1.  ${REQUIRED}`,
      bar: ACCEPTANCE_GUIDE,
      hints: INPUT_HINTS,
    });
    await added.press("能", ENTER);
    expect(plain(added).slice(14, 17)).toEqual(["  acceptance *", "›   1. 能", `    ${ADD}`]);
  });

  it("does not check any other format: an address need not start with http", async () => {
    const done = await opened(...downs(4), ENTER, ...retype(FIGMA.length, "x.y"));
    await done.press(ENTER);
    expect(screen(done)).toEqual({
      changed: changedCount(1),
      cursor: "›   2. x.y",
      bar: MATERIALS_GUIDE,
      hints: ITEM_HINTS,
    });
    expect(plain(done)[10]).toBe("    1. [讨论] 讨论.md");
  });

  it("Esc leaves the input with the error and writes nothing", async () => {
    const back = await opened(ENTER, ...retype(card.title.length), ENTER, ESC);
    // 回到浏览: 看板还开着, 画面和刚打开时一样
    expect(result(back)).toBe(undefined);
    expect(back.frame()).toBe((await opened()).frame());
  });
});

describe("quit", () => {
  it("ends with null at once on Esc with no change", async () => {
    expect(result(await opened(ESC))).toBe(null);
  });

  it("asks Discard N changes? (default No) on Esc with changes; No goes back with the cursor kept", async () => {
    const asked = await opened(
      DOWN,
      ENTER,
      ...retype(card.description.length, "新描述"),
      ENTER,
      ESC,
    );
    expect(screen(asked)).toEqual({
      changed: changedCount(1),
      cursor: "› description *  新描述",
      bar: asking(t("common.edit.question.discard", { count: 1 }), "No"),
      hints: CONFIRM_HINTS,
    });
    await asked.press(ENTER);
    expect(screen(asked)).toEqual({
      changed: changedCount(1),
      cursor: "› description *  新描述",
      bar: DESCRIPTION_GUIDE,
      hints: FIELD_HINTS,
    });
    await asked.press("s", ENTER);
    expect(result(asked)).toEqual({ ...card, description: "新描述" });
  });

  it("ends with null when Discard is answered Yes", async () => {
    const app = await opened(ENTER, ...retype(card.title.length, "x"), ENTER, ESC, LEFT, ENTER);
    expect(result(app)).toBe(null);
  });

  it("ignores every key once it has ended", async () => {
    const ended = await opened(ESC);
    const frame = ended.frame();
    await ended.press(DOWN, ENTER, "x");
    expect(ended.frame()).toBe(frame);
    expect(ended.onDone.mock.calls).toEqual([[null]]);
  });
});

describe("reset", () => {
  it("r asks Reset <field>? (default No): No keeps the change, Yes puts the field back", async () => {
    // 删掉 materials 的第一项, 按 r: No → 还是改过的; 再按 r: Yes → 回到打开时; 没改动了, Esc 直接退出
    const app = await opened(...downs(3), "d", "r");
    expect(screen(app)).toEqual({
      changed: changedCount(1),
      cursor: `›   1. ${FIGMA}`,
      bar: asking(t("common.edit.question.reset", { field: "materials" }), "No"),
      hints: CONFIRM_HINTS,
    });
    await app.press(ENTER);
    expect(plain(app).slice(9, 12)).toEqual(["  materials *", `›   1. ${FIGMA}`, `    ${ADD}`]);
    expect(screen(app)).toMatchObject({ bar: MATERIALS_GUIDE, hints: ITEM_HINTS });
    await app.press("r", LEFT, ENTER);
    expect(plain(app).slice(9, 13)).toEqual([
      "  materials",
      "›   1. [讨论] 讨论.md",
      `    2. ${FIGMA}`,
      `    ${ADD}`,
    ]);
    expect(screen(app)).toMatchObject({ changed: changedCount(0), hints: ITEM_HINTS });
    const before = app.frame();
    await app.press("s");
    expect(app.frame()).toBe(before);
    await app.press(ESC);
    expect(result(app)).toBe(null);
  });

  it("R asks Reset all changes? (default No): No keeps every change, Yes puts them all back", async () => {
    const changes = [
      ENTER,
      ...retype(card.title.length, "x"),
      ENTER,
      DOWN,
      ENTER,
      ...retype(card.description.length, "y"),
      ENTER,
      "R",
    ];
    const no = await opened(...changes);
    expect(screen(no)).toEqual({
      changed: changedCount(2),
      cursor: "› description *  y",
      bar: asking(t("common.edit.question.resetAll"), "No"),
      hints: CONFIRM_HINTS,
    });
    await no.press(ENTER, "s", ENTER);
    expect(result(no)).toEqual({ ...card, title: "x", description: "y" });
    const back = await opened(...changes, RIGHT, ENTER);
    expect(back.frame()).toBe((await opened(DOWN)).frame());
    await back.press(ESC);
    expect(result(back)).toBe(null);
  });

  it("does not ask r on an unchanged block, or R and s with no change", async () => {
    const app = await opened();
    const before = app.frame();
    for (const key of ["r", "R", "s"]) {
      await app.press(key);
      expect(app.frame()).toBe(before);
    }
  });
});

describe("confirm keys", () => {
  it("← → switch between Yes and No; Esc counts as No and keeps the cursor", async () => {
    const app = await opened(DOWN, ENTER, ...retype(card.description.length, "x"), ENTER, "s");
    const bar = () => screen(app).bar;
    await app.press(RIGHT);
    expect(bar()).toBe(asking(t("common.edit.question.save", { count: 1 }), "No"));
    await app.press(LEFT);
    expect(bar()).toBe(asking(t("common.edit.question.save", { count: 1 }), "Yes"));
    await app.press(LEFT);
    expect(bar()).toBe(asking(t("common.edit.question.save", { count: 1 }), "No"));
    await app.press(ESC);
    expect(screen(app)).toEqual({
      changed: changedCount(1),
      cursor: "› description *  x",
      bar: DESCRIPTION_GUIDE,
      hints: FIELD_HINTS,
    });
    expect(result(app)).toBe(undefined);
  });

  it("Esc is No for Save, Discard, Reset all and Reset <field>", async () => {
    const changed = await opened(ENTER, ...retype(card.title.length, "x"), ENTER);
    const before = changed.frame();
    for (const key of ["s", ESC, "R", "r"]) {
      await changed.press(key);
      expect(screen(changed).hints).toBe(CONFIRM_HINTS);
      await changed.press(ESC);
      expect(changed.frame()).toBe(before);
    }
    await changed.press("s", ESC, ESC, LEFT, ENTER);
    expect(result(changed)).toBe(null);
  });

  it("ignores other keys while asking", async () => {
    const app = await opened(ENTER, ...retype(card.title.length, "x"), ENTER, "s");
    const before = app.frame();
    await app.press(UP, DOWN, "d", "e", "t", "r", "R", "s", "y");
    expect(app.frame()).toBe(before);
  });
});

describe("lists", () => {
  it("adds on + add: Enter opens an empty input at once, appended at the end as a source only", async () => {
    const app = await opened(...downs(5), ENTER);
    expect(screen(app)).toEqual({
      changed: changedCount(0),
      cursor: "›   3.  ",
      bar: MATERIALS_GUIDE,
      hints: INPUT_HINTS,
    });
    await app.press(..."a.md", ENTER);
    // 光标落在新加的这一项上
    expect(plain(app).slice(9, 14)).toEqual([
      "  materials *",
      "    1. [讨论] 讨论.md",
      `    2. ${FIGMA}`,
      "›   3. a.md",
      `    ${ADD}`,
    ]);
    await app.press("s", ENTER);
    expect(result(app)).toEqual({ ...card, materials: [...card.materials, { source: "a.md" }] });
  });

  it("adds to a list that had no key", async () => {
    const done = await opened(UP, ENTER, ..."能登录", ENTER, "s", ENTER);
    expect(result(done)).toEqual({ ...card, acceptance: ["能登录"] });
  });

  it("edits a material in an input prefilled with its source, and keeps its tag", async () => {
    const editing = await opened(...downs(3), ENTER);
    expect(screen(editing)).toMatchObject({ cursor: "›   1. [讨论] 讨论.md ", hints: INPUT_HINTS });
    await editing.press(...retype("讨论.md".length, "新.md"), ENTER, "s", ENTER);
    expect(result(editing)).toEqual({
      ...card,
      materials: [{ source: "新.md", tag: "讨论" }, { source: FIGMA }],
    });
    // 没有 tag 的项写回还是没有
    const plainItem = await opened(...downs(4), ENTER, ...retype(FIGMA.length, "https://x"), ENTER);
    expect(plain(plainItem).slice(10, 12)).toEqual(["    1. [讨论] 讨论.md", "›   2. https://x"]);
  });

  it("keeps the description and the tag of a material whose source or tag changes, and requires a source", async () => {
    const material = { source: "讨论.md", description: "第 2 节", tag: "讨论" };
    const app = await mount(
      { id: "C5", schema: CardSchema, data: { title: "t", materials: [material] } },
      cardEdit(),
      [...downs(3), ENTER, ...retype("讨论.md".length), ENTER],
    );
    expect(screen(app).cursor).toBe(`›   1. [讨论]  ${REQUIRED} 第 2 节`);
    await app.press(..."新.md", ENTER, "t", ...retype("讨论".length, "设计"), ENTER, "s", ENTER);
    expect(result(app)).toEqual({
      title: "t",
      materials: [{ source: "新.md", description: "第 2 节", tag: "设计" }],
    });
  });

  it("t edits the tag in an input prefilled with it, and stores a new one", async () => {
    const tagging = await opened(...downs(3), "t");
    expect(screen(tagging)).toMatchObject({ cursor: "›   1. [讨论 ] 讨论.md", hints: INPUT_HINTS });
    await tagging.press(...retype("讨论".length, "设计"), ENTER, "s", ENTER);
    expect(result(tagging)).toEqual({
      ...card,
      materials: [{ source: "讨论.md", tag: "设计" }, { source: FIGMA }],
    });
    // 没有 tag 的项: 输入框为空, 打上 tag
    const untagged = await opened(...downs(4), "t");
    expect(screen(untagged)).toMatchObject({ cursor: `›   2. [ ] ${FIGMA}`, hints: INPUT_HINTS });
    await untagged.press(..."原型", ENTER);
    expect(screen(untagged)).toMatchObject({ hints: ITEM_HINTS });
    expect(plain(untagged).slice(10, 12)).toEqual([
      "    1. [讨论] 讨论.md",
      `›   2. [原型] ${FIGMA}`,
    ]);
  });

  it("t with the tag cleared drops it, with no required error", async () => {
    for (const cleared of ["", "  "]) {
      const done = await opened(...downs(3), "t", ...retype("讨论".length, cleared), ENTER);
      expect(screen(done)).toMatchObject({ changed: changedCount(1), hints: ITEM_HINTS });
      expect(plain(done).slice(10, 12)).toEqual(["›   1. 讨论.md", `    2. ${FIGMA}`]);
    }
    // 本来就没有 tag, 空着按 Enter: 不算改
    const none = await opened(...downs(4), "t", ENTER);
    expect(none.frame()).toBe((await opened(...downs(4))).frame());
  });

  it("t does nothing on a field, a list head or + add", async () => {
    // 依次停在 title、description、materials 标题、materials + add、acceptance 标题、acceptance + add
    const app = await opened();
    for (const moves of [0, 1, 1, 3, 1, 1]) {
      await app.press(...downs(moves));
      const before = app.frame();
      await app.press("t");
      expect(app.frame()).toBe(before);
    }
  });

  it("e edits the description after the source in an input prefilled with it, and stores a new one", async () => {
    const material = { source: "讨论.md", description: "第 2 节", tag: "讨论" };
    const app = await mount(
      {
        id: "C5",
        schema: CardSchema,
        data: { title: "t", materials: [material, { source: FIGMA }] },
      },
      cardEdit(),
      [...downs(3), "e"],
    );
    expect(screen(app)).toEqual({
      changed: changedCount(0),
      cursor: "›   1. [讨论] 讨论.md 第 2 节 ",
      bar: MATERIALS_GUIDE,
      hints: INPUT_HINTS,
    });
    // 框里打 e 是打字
    await app.press(...retype("第 2 节".length, "see 3"));
    expect(screen(app)).toMatchObject({
      changed: changedCount(0),
      cursor: "›   1. [讨论] 讨论.md see 3 ",
    });
    await app.press(ENTER);
    expect(screen(app)).toEqual({
      changed: changedCount(1),
      cursor: "›   1. [讨论] 讨论.md see 3",
      bar: MATERIALS_GUIDE,
      hints: ITEM_HINTS,
    });
    // 没有描述的项: 输入框为空, 补上描述
    await app.press(DOWN, "e");
    expect(screen(app)).toMatchObject({ cursor: `›   2. ${FIGMA}  `, hints: INPUT_HINTS });
    await app.press(..."登录页", ENTER, "s", ENTER);
    expect(result(app)).toEqual({
      title: "t",
      materials: [
        { source: "讨论.md", description: "see 3", tag: "讨论" },
        { source: FIGMA, description: "登录页" },
      ],
    });
  });

  it("e with the description cleared drops it, with no required error", async () => {
    const data = { title: "t", materials: [{ source: "a.md", description: "b" }] };
    for (const cleared of ["", "  "]) {
      const app = await mount({ id: "C5", schema: CardSchema, data }, cardEdit(), [
        ...downs(3),
        "e",
        ...retype(1, cleared),
        ENTER,
      ]);
      expect(screen(app)).toMatchObject({ changed: changedCount(1), cursor: "›   1. a.md" });
      await app.press("s", ENTER);
      expect(JSON.stringify(result(app))).toBe('{"title":"t","materials":[{"source":"a.md"}]}');
    }
    // 本来就没有描述, 空着按 Enter: 不算改
    const none = await opened(...downs(4), "e", ENTER);
    expect(none.frame()).toBe((await opened(...downs(4))).frame());
  });

  it("e does nothing on a field, a list head, + add or an acceptance item", async () => {
    const data = { ...card, acceptance: ["能登录", { tag: "file", text: "a.md" }] };
    // 依次停在 title、description、materials 标题、materials + add、acceptance 标题、两项、acceptance + add
    const app = await mount({ id: "C5", schema: CardSchema, data }, cardEdit(), []);
    for (const moves of [0, 1, 1, 3, 1, 1, 1, 1]) {
      await app.press(...downs(moves));
      const before = app.frame();
      expect(screen(app).hints).not.toContain(t("common.edit.hint.description"));
      await app.press("e");
      expect(app.frame()).toBe(before);
    }
    expect(screen(app)).toMatchObject({ cursor: `›   ${ADD}`, bar: ACCEPTANCE_GUIDE });
  });

  it("deletes with d and moves with shift+↑ ↓, as when browsing", async () => {
    const moved = await opened(...downs(3), SHIFT_DOWN);
    expect(plain(moved).slice(9, 13)).toEqual([
      "  materials *",
      `    1. ${FIGMA}`,
      "›   2. [讨论] 讨论.md",
      `    ${ADD}`,
    ]);
    await moved.press(UP, "d", "d");
    expect(plain(moved).slice(9, 11)).toEqual(["  materials *", `›   ${ADD}`]);
    await moved.press("s", ENTER);
    expect(result(moved)).toEqual({ title: card.title, description: card.description });
  });
});

// 回到浏览: 看板还开着 (没交出结果), 画面和只挪了光标时一样
describe("a step cancelled with Esc is a step not taken", () => {
  it("input: nothing written, back to browsing with the cursor kept", async () => {
    const back = await opened(DOWN, ENTER, ...retype(card.description.length, "x"), ESC);
    expect(result(back)).toBe(undefined);
    expect(back.frame()).toBe((await opened(DOWN)).frame());
    await back.press(ESC);
    expect(result(back)).toBe(null);
  });

  it("an item's input: back to browsing, the list untouched", async () => {
    const back = await opened(...downs(3), ENTER, ...retype("讨论.md".length, "x"), ESC);
    expect(result(back)).toBe(undefined);
    expect(back.frame()).toBe((await opened(...downs(3))).frame());
  });

  it("the description input: back to browsing, the description untouched", async () => {
    const back = await opened(...downs(3), "e", "x", ESC);
    expect(result(back)).toBe(undefined);
    expect(back.frame()).toBe((await opened(...downs(3))).frame());
  });

  it("the tag input: back to browsing, the tag untouched", async () => {
    for (const typed of ["设计", ""]) {
      const back = await opened(...downs(3), "t", ...retype("讨论".length, typed), ESC);
      expect(result(back)).toBe(undefined);
      expect(back.frame()).toBe((await opened(...downs(3))).frame());
    }
  });
});

/** 列表标题行和 + add 上的按键提示 */
const HEAD_HINTS = [
  t("common.edit.hint.select"),
  t("common.edit.hint.nextField"),
  t("common.edit.hint.resetList"),
  t("common.edit.hint.resetAll"),
  t("common.edit.hint.save"),
  t("common.edit.hint.quit"),
].join("   ");
const ADD_HINTS = [
  t("common.edit.hint.select"),
  t("common.edit.hint.nextField"),
  t("common.edit.hint.add"),
  t("common.edit.hint.resetList"),
  t("common.edit.hint.resetAll"),
  t("common.edit.hint.save"),
  t("common.edit.hint.quit"),
].join("   ");

describe("Tab between blocks", () => {
  it("Tab and Shift+Tab go to the next and the previous block; back on a list the cursor is on the row it left", async () => {
    const app = await opened(TAB);
    expect(screen(app)).toEqual({
      changed: changedCount(0),
      cursor: "› description    支持手机号验证码登录",
      bar: DESCRIPTION_GUIDE,
      hints: FIELD_HINTS,
    });
    await app.press(TAB, DOWN, DOWN);
    expect(screen(app)).toMatchObject({ cursor: `›   2. ${FIGMA}`, bar: MATERIALS_GUIDE });
    await app.press(TAB);
    expect(screen(app)).toMatchObject({
      cursor: "› acceptance",
      bar: ACCEPTANCE_GUIDE,
      hints: HEAD_HINTS,
    });
    await app.press(SHIFT_TAB);
    expect(screen(app)).toMatchObject({
      cursor: `›   2. ${FIGMA}`,
      bar: MATERIALS_GUIDE,
      hints: ITEM_HINTS,
    });
    await app.press(SHIFT_TAB);
    expect(screen(app)).toMatchObject({ cursor: "› description    支持手机号验证码登录" });
  });

  it("wraps from the last block to the first with Tab, and from the first to the last with Shift+Tab", async () => {
    const app = await opened(TAB, TAB, TAB);
    expect(screen(app)).toMatchObject({ cursor: "› acceptance", bar: ACCEPTANCE_GUIDE });
    await app.press(TAB);
    expect(screen(app)).toMatchObject({ cursor: "› title          登录页改版", bar: TITLE_GUIDE });
    await app.press(SHIFT_TAB);
    expect(screen(app)).toMatchObject({ cursor: "› acceptance", bar: ACCEPTANCE_GUIDE });
  });

  it("cancels the input on Tab: nothing written, the cursor on the next block", async () => {
    const field = await opened(DOWN, ENTER, ...retype(card.description.length, "x"), TAB);
    expect(screen(field)).toEqual({
      changed: changedCount(0),
      cursor: "› materials",
      bar: MATERIALS_GUIDE,
      hints: HEAD_HINTS,
    });
    await field.press(SHIFT_TAB);
    expect(field.frame()).toBe((await opened(DOWN)).frame());
    // 列表项的输入框和描述、tag 输入框也一样
    for (const open of [ENTER, "e", "t"]) {
      const item = await opened(...downs(3), open, "x", TAB);
      expect(screen(item)).toMatchObject({ changed: changedCount(0), cursor: "› acceptance" });
      await item.press(SHIFT_TAB);
      expect(item.frame()).toBe((await opened(...downs(3))).frame());
    }
  });

  it("does nothing on Tab or Shift+Tab while asking in the footer", async () => {
    const app = await opened(ENTER, ...retype(card.title.length, "x"), ENTER, "s");
    const before = app.frame();
    await app.press(TAB);
    expect(app.frame()).toBe(before);
    await app.press(SHIFT_TAB);
    expect(app.frame()).toBe(before);
    await app.press(ESC);
    expect(screen(app)).toEqual({
      changed: changedCount(1),
      cursor: "› title *        x",
      bar: TITLE_GUIDE,
      hints: FIELD_HINTS,
    });
  });
});

describe("↑ ↓ across blocks", () => {
  it("↓ on the last row of a block goes to the first row of the next, ↑ on the first row to the last row of the previous", async () => {
    const app = await opened(DOWN, DOWN);
    expect(screen(app)).toMatchObject({ cursor: "› materials", hints: HEAD_HINTS });
    await app.press(...downs(4));
    expect(screen(app)).toMatchObject({ cursor: "› acceptance", bar: ACCEPTANCE_GUIDE });
    await app.press(UP);
    expect(screen(app)).toMatchObject({
      cursor: `›   ${ADD}`,
      bar: MATERIALS_GUIDE,
      hints: ADD_HINTS,
    });
    await app.press(UP, UP, UP, UP);
    expect(screen(app)).toMatchObject({
      cursor: "› description    支持手机号验证码登录",
      bar: DESCRIPTION_GUIDE,
    });
    // materials 记着第 1 项: 从上面走进来照样落在标题行, 从下面走进来照样落在 + add
    await app.press(TAB, DOWN, SHIFT_TAB, DOWN);
    expect(screen(app)).toMatchObject({ cursor: "› materials", hints: HEAD_HINTS });
    await app.press(DOWN, TAB, UP);
    expect(screen(app)).toMatchObject({ cursor: `›   ${ADD}`, bar: MATERIALS_GUIDE });
  });

  it("wraps from the first row of the board to its last row, and back", async () => {
    const app = await opened(UP);
    expect(screen(app)).toMatchObject({
      cursor: `›   ${ADD}`,
      bar: ACCEPTANCE_GUIDE,
      hints: ADD_HINTS,
    });
    expect(plain(app).slice(14, 16)).toEqual(["  acceptance", `›   ${ADD}`]);
    await app.press(DOWN);
    expect(screen(app)).toMatchObject({ cursor: "› title          登录页改版", bar: TITLE_GUIDE });
  });
});

describe("keys after the footer", () => {
  it("takes keys again after Discard is answered No", async () => {
    const app = await opened(ENTER, ...retype(card.title.length, "x"), ENTER, ESC, ENTER, DOWN);
    expect(screen(app)).toEqual({
      changed: changedCount(1),
      cursor: "› description    支持手机号验证码登录",
      bar: DESCRIPTION_GUIDE,
      hints: FIELD_HINTS,
    });
    await app.press(TAB, "d");
    expect(screen(app)).toMatchObject({ cursor: "› materials" });
    await app.press(DOWN, "d");
    expect(screen(app)).toMatchObject({ changed: changedCount(2), cursor: `›   1. ${FIGMA}` });
  });
});

describe("keys after a question", () => {
  it("keeps the cursor on the same list item when a question is answered No or Esc, and takes keys there again", async () => {
    const app = await opened(...downs(3), SHIFT_DOWN);
    const before = app.frame();
    expect(screen(app)).toMatchObject({ cursor: "›   2. [讨论] 讨论.md", hints: ITEM_HINTS });
    for (const keys of [
      [ESC, ESC],
      [ESC, ENTER],
      ["r", ESC],
      ["s", ESC],
    ]) {
      await app.press(...keys);
      expect(app.frame()).toBe(before);
    }
    await app.press(UP);
    expect(screen(app)).toMatchObject({ cursor: `›   1. ${FIGMA}` });
  });
});

describe("reset in a list", () => {
  it("r on any row of a changed list asks Reset <list>?; on an unchanged block it does not ask", async () => {
    // 删掉 materials 第 1 项: 在标题行、项、+ add 上按 r 都问重置 materials; title、acceptance 没改, 不问
    const app = await opened(...downs(3), "d");
    for (const moves of [UP, DOWN, DOWN]) {
      await app.press(moves, "r");
      expect(screen(app)).toMatchObject({
        bar: asking(t("common.edit.question.reset", { field: "materials" }), "No"),
      });
      await app.press(ESC);
    }
    for (const moves of [[DOWN], [UP, UP, UP, UP]]) {
      await app.press(...moves);
      const before = app.frame();
      await app.press("r");
      expect(app.frame()).toBe(before);
    }
  });

  it("keeps the cursor in the block, on its last row, when a reset makes the list shorter", async () => {
    // materials 加到 5 项, 光标在第 5 项; r 重置回 2 项: 光标落在 materials 的 + add, 不跑进 acceptance
    const app = await opened(
      ...downs(5),
      ENTER,
      "c",
      ENTER,
      DOWN,
      ENTER,
      "d",
      ENTER,
      DOWN,
      ENTER,
      "e",
      ENTER,
    );
    expect(screen(app)).toMatchObject({ changed: changedCount(1), cursor: "›   5. e" });
    await app.press("r", LEFT, ENTER);
    expect(screen(app)).toEqual({
      changed: changedCount(0),
      cursor: `›   ${ADD}`,
      bar: MATERIALS_GUIDE,
      hints: ADD_HINTS,
    });
    expect(plain(app).slice(9, 13)).toEqual([
      "  materials",
      "    1. [讨论] 讨论.md",
      `    2. ${FIGMA}`,
      `›   ${ADD}`,
    ]);
  });
});

describe("check against the whole data", () => {
  it("writes back a project title after every material is deleted", async () => {
    const project = { title: "cairn", description: "项目管理", materials: [{ source: "a.md" }] };
    const app = await mount(
      { id: "abcdef01", schema: ProjectEditSchema, data: project },
      projectEdit(),
      [...downs(3), "d", TAB, ENTER, ...retype(project.title.length, "x"), ENTER],
    );
    expect(screen(app)).toMatchObject({ changed: changedCount(2), cursor: "› title *        x" });
    await app.press("s", ENTER);
    expect(result(app)).toEqual({ title: "x", description: "项目管理" });
  });

  it("does not block a field on errors of another field in the whole data", async () => {
    // materials 至少一项: 删光以后整份数据在 materials 上不过, 改 title 照样写回, 回到 materials 加空项照样拦
    const schema = z.strictObject({ title: Text, materials: z.array(MaterialSchema).min(1) });
    const viewInfo = {
      noun: "Project" as const,
      fields: {
        title: { guide: "名称", kind: "text" as const },
        materials: { guide: "文档", kind: "materials" as const },
      },
    };
    const app = await mount(
      { id: "x", schema, data: { title: "t", materials: [{ source: "a" }] } },
      viewInfo,
      [...downs(2), "d", TAB, ENTER, "2", ENTER],
    );
    expect(screen(app)).toMatchObject({ changed: changedCount(2), cursor: "› title *      t2" });
    await app.press(TAB, ENTER, ENTER);
    expect(screen(app)).toMatchObject({ cursor: `›   1.  ${REQUIRED}` });
  });
});

/** 在给定宽高的假终端里开一个对象的看板, 按完给的键 */
async function sized(
  target: Parameters<typeof EditApp>[0]["target"],
  viewInfo: Parameters<typeof EditApp>[0]["viewInfo"],
  size: { columns: number; rows: number },
  keys: string[],
): Promise<Board> {
  const onDone = vi.fn<(result: EditData | null) => void>();
  const app = await renderInk(h(EditApp, { target, viewInfo, onDone }), size);
  apps.push(app);
  await app.press(...keys);
  return { ...app, onDone };
}

// 内容区在放得下、放不下之间切换时, 块里的行号和输入框照旧在
describe("switching between scrolling and not", () => {
  it("lands on + add of the last list when ↑ wraps around in a very short window", async () => {
    // 40×12: 光标到 acceptance 时指引折成两行, 内容区只剩一行
    const app = await sized(
      { id: "C5", schema: CardSchema, data: card },
      cardEdit(),
      { columns: 40, rows: 12 },
      [UP],
    );
    expect(screen(app).cursor).toBe(`›   ${ADD}`);
    await app.press(UP);
    expect(screen(app).cursor).toBe("› acceptance");
  });

  it("keeps an open input and what was typed in it when the window shrinks and grows back", async () => {
    // version 空文件 120×40 放得下; 调到 12 行要滚动, 再调回来
    const app = await sized(
      { id: "0.2.0", schema: VersionSchema, data: {} },
      versionEdit(),
      { columns: 120, rows: 40 },
      [DOWN, DOWN, ENTER, ..."abc"],
    );
    expect(screen(app)).toMatchObject({ cursor: "›   1. abc ", hints: INPUT_HINTS });
    await app.resize(120, 12);
    expect(plain(app).some((line) => line.startsWith("  ↓"))).toBe(true);
    expect(screen(app)).toMatchObject({ cursor: "›   1. abc ", hints: INPUT_HINTS });
    await app.resize(120, 40);
    expect(screen(app)).toMatchObject({ cursor: "›   1. abc ", hints: INPUT_HINTS });
    await app.press(ENTER, "s", ENTER);
    expect(result(app)).toEqual({ criteria: ["abc"] });
  });

  it("keeps deleting with d from the first item while a long list shrinks until it fits", async () => {
    // materials 12 项, 120×20 要滚动; 在第 1 项上连按 d, 删到放得下时光标照旧在项上
    const materials = Array.from({ length: 12 }, (_, i) => ({ source: `m${i + 1}` }));
    const app = await sized(
      { id: "C5", schema: CardSchema, data: { ...card, materials } },
      cardEdit(),
      { columns: 120, rows: 20 },
      downs(3),
    );
    expect(plain(app).some((line) => line.startsWith("  ↓"))).toBe(true);
    for (let left = 11; left >= 1; left--) {
      await app.press("d");
      expect(screen(app).cursor).toBe(`›   1. m${13 - left}`);
    }
    await app.press("d");
    expect(screen(app).cursor).toBe(`›   ${ADD}`);
    await app.press("s", ENTER);
    expect(result(app)).toEqual({ title: card.title, description: card.description });
  });
});

/** 返回一帧里 › 那一行, 看不到返回 undefined */
const cursorOf = (frame: string) =>
  stripAnsi(frame)
    .split("\n")
    .find((line) => line.startsWith("›"));

/** 返回最近一次按键写出的帧里第一帧 › 那一行看不到、或者和最后一帧不一样的, 都一样返回 undefined */
const lostCursor = (app: Board) =>
  app.frames().find((frame) => {
    const cursor = cursorOf(frame);
    return cursor === undefined || cursor !== cursorOf(app.frame());
  });

/** 一个一个按键, 每按一个都查一遍这一次写出的每一帧 */
async function walk(app: Board, keys: string[]) {
  for (const [i, key] of keys.entries()) {
    await app.press(key);
    expect(lostCursor(app), `key #${i + 1} ${JSON.stringify(key)}`).toBeUndefined();
  }
}

// 按键之后写出的每一帧里光标行都在窗口里, 不先画一帧旧的滚动位置
describe("every frame after a key shows the cursor row", () => {
  const long = {
    ...card,
    materials: Array.from({ length: 12 }, (_, i) => ({ source: `m${i + 1}` })),
    acceptance: ["a1", "a2", "a3"],
  };
  // 160 列: 每种行的按键提示和指引都只占一行, footer 高度不变, 只看光标行报得晚不晚
  const open = (keys: string[] = []) =>
    sized(
      { id: "C5", schema: CardSchema, data: long },
      cardEdit(),
      { columns: 160, rows: 14 },
      keys,
    );

  it("opening the board", async () => {
    const target = { id: "C5", schema: CardSchema, data: long };
    const app = await renderInk(h(EditApp, { target, viewInfo: cardEdit(), onDone: () => {} }), {
      columns: 160,
      rows: 14,
    });
    apps.push(app);
    expect([...new Set(app.frames().map(cursorOf))]).toEqual(["› title          登录页改版"]);
  });

  // 14 行放不下, 40 行放得下
  it.each([14, 40])(
    "resetting a list with items added, the cursor on + add (%i rows)",
    async (rows) => {
      const app = await sized(
        { id: "C5", schema: CardSchema, data: card },
        cardEdit(),
        { columns: 160, rows },
        [...downs(5), ...["c", "d", "e"].flatMap((text) => [ENTER, text, ENTER, DOWN])],
      );
      expect(plain(app).some((line) => line.startsWith("  ↑"))).toBe(rows === 14);
      expect(screen(app)).toMatchObject({ cursor: `›   ${ADD}`, bar: MATERIALS_GUIDE });
      await app.press("r", LEFT);
      await walk(app, [ENTER]);
      expect(screen(app)).toMatchObject({
        changed: changedCount(0),
        cursor: `›   ${ADD}`,
        bar: MATERIALS_GUIDE,
      });
    },
  );

  it("moving down a long list out of the window and back up", async () => {
    const app = await open([DOWN, DOWN]);
    expect(screen(app).cursor).toBe("› materials");
    await walk(app, downs(13));
    expect(screen(app).cursor).toBe(`›   ${ADD}`);
    await walk(app, Array<string>(13).fill(UP));
    expect(screen(app).cursor).toBe("› materials");
  });

  it("crossing blocks with ↑ ↓ and wrapping around", async () => {
    const app = await open([DOWN, DOWN, ...downs(13)]);
    await walk(app, [DOWN]);
    expect(screen(app).cursor).toBe("› acceptance");
    await walk(app, [UP]);
    expect(screen(app).cursor).toBe(`›   ${ADD}`);
    await walk(app, Array<string>(15).fill(UP));
    expect(screen(app).cursor).toBe("› title          登录页改版");
    await walk(app, [UP]);
    expect(screen(app)).toMatchObject({ cursor: `›   ${ADD}`, bar: ACCEPTANCE_GUIDE });
    await walk(app, [DOWN]);
    expect(screen(app).cursor).toBe("› title          登录页改版");
  });

  it("Tab and Shift+Tab back to a row outside the window", async () => {
    // materials 停在第 12 项, 离块顶 12 行, 窗口只有 6 行
    const app = await open([DOWN, DOWN, ...downs(12)]);
    expect(screen(app).cursor).toBe("›   12. m12");
    await walk(app, [TAB]);
    expect(screen(app).cursor).toBe("› acceptance");
    await walk(app, [TAB]);
    expect(screen(app).cursor).toBe("› title          登录页改版");
    await walk(app, [SHIFT_TAB]);
    expect(screen(app).cursor).toBe("› acceptance");
    await walk(app, [SHIFT_TAB]);
    expect(screen(app).cursor).toBe("›   12. m12");
  });
});

/** 返回画面上输入光标所在的字, 看不到返回 undefined */
const caretOf = (app: Board) => app.frame().split("\u001b[7m")[1]?.[0];

/** 一个一个按键, 返回每按一个之后输入光标所在的字 */
async function carets(app: Board, keys: string[]) {
  const seen: (string | undefined)[] = [];
  for (const key of keys) {
    await app.press(key);
    seen.push(caretOf(app));
  }
  return seen;
}

// 输入框折成几行、比内容区高时, 窗口跟着输入光标那一行
describe("the window follows the caret of an open input", () => {
  const source = `/Users/me/${"long/".repeat(14)}b.md`;
  const about = "aa bb ".repeat(20).trim();
  const tall = {
    title: "t",
    description: about,
    materials: [{ source: "a.md" }, { source, description: about }, { source: "c.md" }],
  };
  /** 行: 0 title, 1 description, 2 materials 标题, 3 materials 1, 4 materials 2 */
  const open = (rows: number, keys: string[], data: EditData = tall) =>
    sized({ id: "C5", schema: CardSchema, data }, cardEdit(), { columns: 80, rows }, keys);
  const typed = " and more words typed until it wraps onto another row";

  // 8 行时内容区只剩一行
  describe.each([8, 10])("%i rows", (rows) => {
    it.each([
      { name: "the description of a material", keys: [...downs(4), "e"], value: about },
      { name: "the source of a material", keys: [...downs(4), ENTER], value: source },
      { name: "a field", keys: [DOWN, ENTER], value: about },
    ])("typing and ← → in $name", async ({ keys, value }) => {
      const app = await open(rows, keys);
      expect(caretOf(app)).toBe(" ");
      expect(await carets(app, [...typed])).toEqual([...typed].map(() => " "));
      const back = [...value, ...typed].reverse();
      expect(await carets(app, Array<string>(back.length).fill(LEFT))).toEqual(back);
      const forth = [...value, ...typed, " "].slice(1);
      expect(await carets(app, Array<string>(forth.length).fill(RIGHT))).toEqual(forth);
    });

    it.each([ENTER, ESC])("back to the › row once the input closes with %j", async (key) => {
      const app = await open(rows, [...downs(4), "e"]);
      expect(screen(app).cursor).toBeUndefined();
      await app.press("x", key);
      expect(caretOf(app)).toBeUndefined();
      expect(screen(app).cursor).toMatch(/^› {3}2\. /);
    });
  });

  it("draws the caret on a space at the start of a wrapped row", async () => {
    // 40 行放得下, 不滚; 80 列时值那一列是 63 格, x 刚好填满第一行, 空格折到第二行行首
    const value = `${"x".repeat(63)} yy`;
    const app = await open(40, [DOWN, ENTER], { ...tall, description: value });
    expect(await carets(app, [LEFT, LEFT, LEFT, LEFT])).toEqual(["y", "y", " ", "x"]);
  });

  it("stays on the row of the caret when it is on a line break", async () => {
    const app = await open(10, [DOWN, ENTER], { ...tall, description: `${about} ${about}\nend` });
    // 光标停在换行符上时画不出来, 看刚打的字
    await app.press(...Array<string>(4).fill(LEFT), "x", "y");
    expect(plain(app).some((line) => line.endsWith("bbxy"))).toBe(true);
  });

  it("keeps the caret in view when the terminal shrinks and grows back", async () => {
    const app = await open(24, [...downs(4), "e", ..."xyz", LEFT]);
    for (const rows of [10, 24]) {
      await app.resize(80, rows);
      expect(caretOf(app)).toBe("z");
      expect(plain(app).some((line) => line.endsWith("xyz"))).toBe(true);
    }
  });
});
