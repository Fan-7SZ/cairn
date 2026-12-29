import pc from "picocolors";
import { createElement as h } from "react";
import stripAnsi from "strip-ansi";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditApp } from "../src/cli/render/views/edit/board.tsx";
import {
  changedKeys,
  changesQuestion,
  type EditData,
  type EditViewInfo,
  editResult,
} from "../src/cli/render/views/edit/model.ts";
import { type Card, CardSchema } from "../src/store/schemas/card.ts";
import { type Version, VersionSchema } from "../src/store/schemas/version.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { trimFrame } from "./utils/frame.ts";
import { BACKSPACE, DOWN, ENTER, ESC, type InkApp, RIGHT, renderInk, UP } from "./utils/ink.ts";

// 在进程里开编辑看板, 按键走到各个状态, 比整帧
// 画面用 stripAnsi 比完整文本, 颜色和粗体不剥颜色单独比
// 整帧、滚动的窗口、折行写死文字; 单独比一行的用 t
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设; picocolors 强制上色, 拼期望的颜色
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});
vi.mock("picocolors", async (importOriginal) => {
  const pc = await importOriginal<typeof import("picocolors")>();
  return { default: pc.createColors(true) };
});

const { bold, dim, inverse, red, strikethrough } = pc;

/** 粗体、暗色的开头, 和两者共用的结尾 (\e[22m 同时关掉粗体和暗色) */
const BOLD = "\x1b[1m";
const DIM = "\x1b[2m";
const NORMAL = "\x1b[22m";

/** 测试用的 card 指引 */
const viewInfo: EditViewInfo<Card> = {
  noun: "Card",
  fields: {
    title: { guide: "卡片标题", kind: "text" },
    description: { guide: "描述该卡的用途", kind: "text" },
    materials: { guide: "与当前card相关联的文档的路径与链接", kind: "materials" },
    acceptance: { guide: "验收标准,用于卡片验证, 可接受值为文本内容或者文件路径", kind: "list" },
  },
};

const saved: EditData = {
  title: "登录页改版",
  description: "支持手机号验证码登录\n邮箱登录保留",
  materials: [{ source: "讨论.md", tag: "讨论" }, { source: "https://www.figma.com/file/login" }],
};

const WIDTH = 120; // 按键提示放得下一行, 只有列表项那一组折成两行
const rule = "─".repeat(WIDTH - 4);

/** 开着的看板, 每条用例结束时卸载 */
const apps: InkApp[] = [];
afterEach(() => {
  for (const app of apps.splice(0)) app.unmount();
});

/** 记下开着的看板 */
const track = (app: InkApp) => {
  apps.push(app);
  return app;
};

/**
 * 开 card 的看板 (光标在 title), 按完给的键
 * 行: 0 title, 1 description, 2 materials 标题, 3 materials 1 (带 tag), 4 materials 2, 5 materials + add, 6 acceptance 标题, 7 acceptance + add
 */
async function open(
  keys: string[] = [],
  { height = 40, width = WIDTH }: { height?: number; width?: number } = {},
): Promise<InkApp> {
  const app = track(
    await renderInk(
      h(EditApp, {
        target: { id: "C5", schema: CardSchema, data: saved },
        viewInfo,
        onDone: () => {},
      }),
      { columns: width, rows: height },
    ),
  );
  await app.press(...keys);
  return app;
}
const lines = (app: InkApp) => trimFrame(stripAnsi(app.frame())).split("\n");
const rawLines = (app: InkApp) => trimFrame(app.frame()).split("\n");

/** 按 n 次 ↓ */
const downs = (n: number) => Array<string>(n).fill(DOWN);
/** 在输入框里退格删掉 n 个字, 再一个一个打出 text */
const retype = (n: number, text = "") => [...Array<string>(n).fill(BACKSPACE), ...text];
/** 把 title 改成 text: 进输入框、删光原值、打字、回车 */
const setTitle = (text: string) => [ENTER, ...retype("登录页改版".length, text), ENTER];

/** 打开时的内容区: 12 行; 字段块之间各一行空行, 第一块上面没有; 外壳记下打开时的行数当 minRows */
const content = [
  "  title          登录页改版",
  "",
  "  description    支持手机号验证码登录",
  "                 邮箱登录保留",
  "",
  "  materials",
  "    1. [讨论] 讨论.md",
  "    2. https://www.figma.com/file/login",
  "    + add",
  "",
  "  acceptance",
  "    + add",
];
const withCursor = (rows: string[], at: number, count = 1) =>
  rows.map((line, i) =>
    i < at || i >= at + count ? line : i === at ? `› ${line.slice(2)}` : line,
  );

const fieldHints =
  "↑ ↓ select   Tab next field   Enter edit   r reset field   R reset all   s save   Esc quit";

/** 开一个别的对象的看板 (字段照 card 的), 返回标题那一行 */
async function titleOf(noun: EditViewInfo<Card>["noun"], id: string): Promise<string> {
  const app = track(
    await renderInk(
      h(EditApp, {
        target: { id, schema: CardSchema, data: saved },
        viewInfo: { ...viewInfo, noun },
        onDone: () => {},
      }),
      { columns: WIDTH, rows: 40 },
    ),
  );
  return lines(app)[0];
}

/** Ink 按段画按键提示: 每条各自暗色, 之间空三格不带样式 */
const dimHints = (hints: string[]) => hints.map((hint) => dim(hint)).join("   ");

/** 拼出浏览时的按键提示, 放得下一行: own 是这种行自己的几条, 夹在选择、换字段和看板的键中间 */
const browsingHints = (...own: string[]) =>
  [
    t("common.edit.hint.select"),
    t("common.edit.hint.nextField"),
    ...own,
    t("common.edit.hint.resetAll"),
    t("common.edit.hint.save"),
    t("common.edit.hint.quit"),
  ].join("   ");

/** 拼出输入框开着时的按键提示 */
const inputHints = () => [t("common.edit.hint.done"), t("common.edit.hint.cancel")].join("   ");

/** 拼出问确认时的按键提示 */
const confirmHints = () =>
  [t("common.edit.hint.choose"), t("common.edit.hint.confirm"), t("common.edit.hint.back")].join(
    "   ",
  );

/** 拼出确认条去掉颜色后的文字 */
const answers = (question: string) => `${question}   ${t("common.yes")}   ${t("common.no")}`;

describe("edit board", () => {
  it("draws the head, every field (empty ones too), the guide of the cursor field and its hints", async () => {
    expect(lines(await open())).toEqual([
      "Edit Card C5",
      "0 changed",
      rule,
      "",
      ...withCursor(content, 0),
      "",
      rule,
      "卡片标题",
      fieldHints,
    ]);
  });

  it("puts one blank row between field blocks, none above the first; the cursor stays on field rows", async () => {
    // 普通字段一行算一块, 列表从标题行到 + add 算一块; 空行在下面那一块的第一行上面
    const shown = lines(await open()).slice(4, 16);
    expect(shown).toEqual(withCursor(content, 0));
    expect(shown.map((line, i) => (line === "" ? i : -1)).filter((i) => i >= 0)).toEqual([1, 4, 9]);
    // 光标下移一行落在 description 那一行, 不停在空行上
    const down = lines(await open([DOWN]));
    expect(down[6]).toBe("› description    支持手机号验证码登录");
    expect(down[5]).toBe("");
    // 普通字段连着的 version 也是每块之间一行空行
    const versionViewInfo: EditViewInfo<Version> = {
      noun: "Version",
      fields: {
        goal: { guide: "版本目标", kind: "text" },
        criteria: { guide: "怎样算达成目标,用于版本验证", kind: "list" },
        build: { guide: "发布的构建号", kind: "text" },
        tag: { guide: "发布的git标签", kind: "text" },
        materials: { guide: "与当前版本相关联的文档的路径与链接", kind: "materials" },
      },
    };
    const version = track(
      await renderInk(
        h(EditApp, {
          target: { id: "0.2.0", schema: VersionSchema, data: { goal: "能用" } },
          viewInfo: versionViewInfo,
          onDone: () => {},
        }),
        { columns: WIDTH, rows: 40 },
      ),
    );
    expect(lines(version).slice(4, 17)).toEqual([
      "› goal         能用",
      "",
      "  criteria",
      "    + add",
      "",
      "  build        —",
      "",
      "  tag          —",
      "",
      "  materials",
      "    + add",
      "",
      rule,
    ]);
  });

  it("titles the board by the kind of object", async () => {
    expect(await titleOf("Task", "T3")).toBe(t("common.edit.title.task", { id: "T3" }));
    expect(await titleOf("Version", "0.2.0")).toBe(t("common.edit.title.version", { id: "0.2.0" }));
    expect(await titleOf("Project", "0123abcd")).toBe(
      t("common.edit.title.project", { id: "0123abcd" }),
    );
  });

  it("styles the head: bold title, bold cyan count", async () => {
    const [title, count] = rawLines(await open());
    expect(title).toBe(bold(t("common.edit.title.card", { id: "C5" })));
    expect(count).toBe(bold(pc.cyan(t("common.edit.changed", { count: 0 }))));
  });

  it("bolds every row of the cursor field and marks only its first row with ›", async () => {
    const app = await open([DOWN]);
    const shown = lines(app);
    expect(shown.slice(4, 8)).toEqual([
      "  title          登录页改版",
      "",
      "› description    支持手机号验证码登录",
      "                 邮箱登录保留",
    ]);
    const raw = rawLines(app);
    // Ink 按段加粗: "› 字段名" 一段、值一段, 中间补齐的空格不带样式
    expect(raw[6]).toBe(`${bold("› description")}    ${bold("支持手机号验证码登录")}`);
    expect(raw[7]).toBe(`                 ${bold("邮箱登录保留")}`);
    expect(raw[4]).toBe("  title          登录页改版");
  });

  it("draws an empty field as a dim —, a tag dim, no tag nothing, + add dim", async () => {
    // 清空 description, 光标挪到 materials 第 1 项
    const description = saved.description as string;
    const cleared = await open([DOWN, ENTER, ...retype(description.length), ENTER, DOWN, DOWN]);
    const raw = rawLines(cleared);
    expect(raw[6]).toBe(`  ${"description"}${dim(" *")}  ${dim("—")}`);
    // 光标行的 [tag] 加粗加暗色: 粗体从 "›   1. " 接着往下, 加上暗色; 空格处 \e[22m 一起关掉, 值那里重新打开粗体
    expect(raw[9]).toBe(`${BOLD}›   1. ${DIM}[讨论]${NORMAL} ${bold("讨论.md")}`);
    expect(raw[10]).toBe("    2. https://www.figma.com/file/login");
    expect(raw[11]).toBe(`    ${dim(t("common.edit.addItem"))}`);
    // 不在光标行的 [tag]: 只是暗色
    expect(rawLines(await open())[10]).toBe(`    1. ${dim("[讨论]")} 讨论.md`);
  });

  it("marks a changed field and a changed list head with a dim *, and counts them", async () => {
    // title 改成新标题, 删掉 materials 第 1 项
    const changed = await open([...setTitle("新标题"), ...downs(3), "d"]);
    const shown = lines(changed);
    expect(shown.slice(0, 2)).toEqual([
      t("common.edit.title.card", { id: "C5" }),
      t("common.edit.changed", { count: 2 }),
    ]);
    expect(shown.slice(4, 10)).toEqual([
      "  title *        新标题",
      "",
      "  description    支持手机号验证码登录",
      "                 邮箱登录保留",
      "",
      "  materials *",
    ]);
    const raw = rawLines(changed);
    expect(raw[4]).toBe(`  title${dim(" *")}        新标题`);
    expect(raw[9]).toBe(`  materials${dim(" *")}`);
  });

  it("shows the hints of the row kind under the cursor, and the guide of its field", async () => {
    const changed = await open(setTitle("新标题"));
    const footer = () => lines(changed).slice(-2);
    expect(footer()).toEqual([
      "卡片标题",
      browsingHints(t("common.edit.hint.edit"), t("common.edit.hint.resetField")),
    ]);
    await changed.press(...downs(2));
    expect(footer()).toEqual([
      "与当前card相关联的文档的路径与链接",
      browsingHints(t("common.edit.hint.resetList")),
    ]);
    await changed.press(DOWN);
    // 资料一项的放不下一行, 折成两行
    expect(lines(changed).slice(-3)).toEqual([
      "与当前card相关联的文档的路径与链接",
      "↑ ↓ select   Tab next field   Enter edit   e description   t tag   d delete   shift+↑ ↓ move   r reset list",
      "R reset all   s save   Esc quit",
    ]);
    await changed.press(...downs(4));
    expect(footer()).toEqual([
      "验收标准,用于卡片验证, 可接受值为文本内容或者文件路径",
      browsingHints(t("common.edit.hint.add"), t("common.edit.hint.resetList")),
    ]);
  });

  it("draws s save dim and struck through while nothing changed, plain dim once something did", async () => {
    const app = await open();
    const hints = () => rawLines(app).at(-1);
    const shown = [
      t("common.edit.hint.select"),
      t("common.edit.hint.nextField"),
      t("common.edit.hint.edit"),
      t("common.edit.hint.resetField"),
      t("common.edit.hint.resetAll"),
    ];
    const save = t("common.edit.hint.save");
    const quit = t("common.edit.hint.quit");
    expect(hints()).toBe(`${dimHints(shown)}   ${strikethrough(dim(save))}   ${dim(quit)}`);
    await app.press(...setTitle("x"));
    expect(hints()).toBe(dimHints([...shown, save, quit]));
  });

  it("wraps a long value and continues it under the value column", async () => {
    const long = await open(setTitle("一二三四五六七八九十一二三四五六七八九十"), { width: 40 });
    // 40 列: 光标列 2 + 字段名 15, 值能用 23 列, 一行放 11 个汉字
    expect(lines(long).slice(4, 6)).toEqual([
      "› title *        一二三四五六七八九十一",
      "                 二三四五六七八九十",
    ]);
  });

  it("drops the space a wrap leaves at the start of a continued row, on the cursor row too", async () => {
    const words = await open(setTitle("aaaa bbbb cccc dddd eeee ffff"), { width: 40 });
    // 值能用 23 列: 断在空格处, 续行开头不留空格; 光标在 title 上和挪到 materials 第 1 项都看一次
    expect(lines(words)[5]).toBe("                 eeee ffff");
    await words.press(...downs(3));
    expect(lines(words)[5]).toBe("                 eeee ffff");
  });

  it("keeps the content area as tall as it was when opened, so the footer does not move", async () => {
    const app = await open(downs(3));
    const opened = lines(app);
    await app.press("d", "d");
    const shrunk = lines(app);
    // 列表项的按键提示折成两行, + add 的一行: 内容区不变, 整帧少一行
    expect(shrunk.length).toBe(opened.length - 1);
    expect(shrunk.slice(-3)).toEqual([
      rule,
      "与当前card相关联的文档的路径与链接",
      browsingHints(t("common.edit.hint.add"), t("common.edit.hint.resetList")),
    ]);
  });
});

describe("edit board scrolling", () => {
  // 高 14: 标题区 3、footer 3、两条空行, 内容区剩 6 行: 哪一边还有内容, 那一边才占一行提示; N more 数的行含字段块之间的空行
  it("shows ↓ N more under the window, indented to the cursor column, with the footer in place", async () => {
    // 光标在顶上: 顶上没有提示行, 内容 5 行加 ↓
    const app = await open([], { height: 14 });
    const shown = lines(app);
    expect(shown).toEqual([
      "Edit Card C5",
      "0 changed",
      rule,
      "",
      ...withCursor(content, 0).slice(0, 5),
      "  ↓ 7 more",
      "",
      rule,
      "卡片标题",
      fieldHints,
    ]);
    expect(shown.length).toBe(14);
    expect(rawLines(app)[9]).toBe(`  ${dim(`↓ ${t("common.scroll.more", { count: 7 })}`)}`);
  });

  it("shows ↑ N more over the window when the cursor is at the bottom", async () => {
    // 底下没有提示行: ↑ 加最后 5 行
    expect(lines(await open(downs(7), { height: 14 })).slice(4, 10)).toEqual([
      "  ↑ 7 more",
      ...withCursor(content, 11).slice(7, 12),
    ]);
  });

  it("keeps the › row in view when the cursor field is taller than the window", async () => {
    // description 删光, 改成 1 到 6 各一行; \n 是 Ctrl+J, 打进输入框是换行
    const description = saved.description as string;
    const tall = await open(
      [DOWN, ENTER, ...retype(description.length, "1\n2\n3\n4\n5\n6"), ENTER],
      {
        height: 14,
      },
    );
    const shown = lines(tall).slice(4, 10);
    // 窗口顶边对齐光标行的第一行, 它上面那行空行在窗口外
    expect(shown).toEqual([
      "  ↑ 2 more",
      "› description *  1",
      "                 2",
      "                 3",
      "                 4",
      "  ↓ 10 more",
    ]);
  });

  it("scrolls only once the frame is taller than the terminal, with no rows kept for anything else", async () => {
    // 内容 12 行: 高 20 时 20 - 3 - 3 - 2 = 12, 刚好放下不滚动; 高 19 时只剩 11 行, 开始滚动
    const fits = lines(await open([], { height: 20 }));
    expect(fits).toEqual(lines(await open()));
    expect(fits.length).toBe(20);
    // 光标在顶上: 内容 10 行加 ↓; 光标在底下: ↑ 加最后 10 行
    expect(lines(await open([], { height: 19 }))).toEqual([
      "Edit Card C5",
      "0 changed",
      rule,
      "",
      ...withCursor(content, 0).slice(0, 10),
      "  ↓ 2 more",
      "",
      rule,
      "卡片标题",
      fieldHints,
    ]);
    expect(lines(await open(downs(7), { height: 19 }))).toEqual([
      "Edit Card C5",
      "0 changed",
      rule,
      "",
      "  ↑ 2 more",
      ...withCursor(content, 11).slice(2, 12),
      "",
      rule,
      "验收标准,用于卡片验证, 可接受值为文本内容或者文件路径",
      "↑ ↓ select   Tab next field   Enter add   r reset list   R reset all   s save   Esc quit",
    ]);
  });

  it("draws two content rows with no hints when only two content rows are left", async () => {
    // 高 10: 内容区剩 2 行, 不画提示; 光标在 title 上时第二行是它下面的块间空行
    expect(lines(await open([], { height: 10 }))).toEqual([
      "Edit Card C5",
      "0 changed",
      rule,
      "",
      "› title          登录页改版",
      "",
      "",
      rule,
      "卡片标题",
      fieldHints,
    ]);
  });

  it("cuts the footer from its last row and keeps the cursor row, walking down and up", async () => {
    // 宽 80, 列表项的按键提示折成两行: 标题区 3、空行、光标 1 行、空行、footer 4 行, 高 10 刚好放下; 高 6 时 footer 全裁掉
    const app = await open([], { width: 80, height: 40 });
    const whole = [
      "Edit Card C5",
      "0 changed",
      "─".repeat(76),
      "",
      "›   1. [讨论] 讨论.md",
      "",
      "─".repeat(76),
      "与当前card相关联的文档的路径与链接",
      "↑ ↓ select   Tab next field   Enter edit   e description   t tag   d delete",
      "shift+↑ ↓ move   r reset list   R reset all   s save   Esc quit",
    ];
    await app.press(...downs(3));
    for (const height of [10, 9, 8, 7, 6]) {
      await app.resize(80, height);
      expect(lines(app), `${height} rows`).toEqual(
        trimFrame(whole.slice(0, height).join("\n")).split("\n"),
      );
    }

    // 光标停在哪一行, 内容区那 1 行就是哪一行
    const stops = [0, 2, 5, 6, 7, 8, 10, 11].map((at) => withCursor(content, at)[at]);
    await app.press(UP, UP, UP);
    const walked = [lines(app)[4]];
    for (const _ of stops.slice(1)) {
      await app.press(DOWN);
      walked.push(lines(app)[4]);
    }
    expect(walked).toEqual(stops);
    for (const stop of stops.slice(0, -1).reverse()) {
      await app.press(UP);
      expect(lines(app)[4]).toBe(stop);
    }
  });
});

describe("edit board with the input open", () => {
  it("turns the value of a field into an input, the cursor at the end, with the input hints", async () => {
    const editing = await open([ENTER]);
    const shown = lines(editing);
    expect(shown[4]).toBe("› title          登录页改版 ");
    expect(shown.slice(-2)).toEqual(["卡片标题", inputHints()]);
    // 字段名照旧加粗, 输入框里的字不加粗, 光标是 ink-text-input 的反色空格
    const raw = rawLines(editing);
    expect(raw[4]).toBe(`${bold("› title")}          登录页改版${inverse(" ")}`);
  });

  it("puts a tagged item's input after its [tag], an untagged one's right after the number", async () => {
    // 改 materials 第 1 项 (讨论.md) 和第 2 项 (figma 链接), 都删光原值打 x.y
    const tagged = await open([...downs(3), ENTER, ...retype("讨论.md".length, "x.y")]);
    expect(lines(tagged)[10]).toBe("›   1. [讨论] x.y ");
    expect(rawLines(tagged)[10]).toBe(`${BOLD}›   1. ${DIM}[讨论]${NORMAL} x.y${inverse(" ")}`);
    const figma = "https://www.figma.com/file/login";
    expect(lines(await open([...downs(4), ENTER, ...retype(figma.length, "x.y")]))[11]).toBe(
      "›   2. x.y ",
    );
  });

  it("draws a material as [tag] source description, the tag and the description dim, and keeps the description after the source and the tag input; e turns it into an input", async () => {
    const data: EditData = {
      title: "t",
      materials: [{ source: "讨论.md", description: "第 2 节", tag: "讨论" }],
    };
    const app = track(
      await renderInk(
        h(EditApp, {
          target: { id: "C5", schema: CardSchema, data },
          viewInfo,
          onDone: () => {},
        }),
        { columns: WIDTH, rows: 40 },
      ),
    );
    /** 资料那一行: title、空行、description、空行、materials 标题之后 */
    const row = () => rawLines(app)[9];
    expect(row()).toBe(`    1. ${dim("[讨论]")} 讨论.md ${dim("第 2 节")}`);
    await app.press(...downs(3));
    expect(stripAnsi(row())).toBe("›   1. [讨论] 讨论.md 第 2 节");
    expect(row().endsWith(`${bold("讨论.md")} ${dim("第 2 节")}`)).toBe(true);
    await app.press(ENTER);
    expect(stripAnsi(row())).toBe("›   1. [讨论] 讨论.md  第 2 节");
    await app.press(ESC, "t");
    expect(stripAnsi(row())).toBe("›   1. [讨论 ] 讨论.md 第 2 节");
    // 描述的输入框和别的输入框一样, 字不加粗也不暗
    await app.press(ESC, "e");
    expect(row()).toBe(
      `${BOLD}›   1. ${DIM}[讨论]${NORMAL} ${bold("讨论.md")} 第 2 节${inverse(" ")}`,
    );
    expect(lines(app).slice(-2)).toEqual(["与当前card相关联的文档的路径与链接", inputHints()]);
  });

  it("numbers the input on + add as the next item", async () => {
    expect(lines(await open([...downs(5), ENTER]))[12]).toBe("›   3.  ");
    expect(lines(await open([...downs(7), ENTER, ..."能登录"]))[15]).toBe("›   1. 能登录 ");
  });

  it("turns the [tag] into an input in dim brackets and keeps the text after it, with the input hints", async () => {
    const tagging = await open([...downs(3), "t"]);
    const shown = lines(tagging);
    expect(shown[10]).toBe("›   1. [讨论 ] 讨论.md");
    expect(shown.slice(-2)).toEqual(["与当前card相关联的文档的路径与链接", inputHints()]);
    expect(rawLines(tagging)[10]).toBe(
      `${bold("›   1. ")}${dim("[")}讨论${inverse(" ")}${dim("]")} ${bold("讨论.md")}`,
    );
    // 没有 tag 的项: 空的输入框
    expect(lines(await open([...downs(4), "t"]))[11]).toBe(
      "›   2. [ ] https://www.figma.com/file/login",
    );
  });

  it("shows a red required right after the cursor of an empty input that failed the check", async () => {
    // 删光 title: 先看没报错的空输入框, 回车没通过再看 required
    const app = await open([ENTER, ...retype("登录页改版".length)]);
    expect(lines(app)[4]).toBe("› title           ");
    await app.press(ENTER);
    expect(rawLines(app)[4]).toBe(
      `${bold("› title")}          ${inverse(" ")}${red(t("common.edit.required"))}`,
    );
  });

  it("wraps a long value in the input under the value column", async () => {
    const shown = lines(
      await open(
        [ENTER, ...retype("登录页改版".length, "一二三四五六七八九十一二三四五六七八九十")],
        {
          width: 40,
        },
      ),
    );
    expect(shown.slice(4, 6)).toEqual([
      "› title          一二三四五六七八九十一",
      "                 二三四五六七八九十 ",
    ]);
  });
});

describe("edit board asking in the footer", () => {
  it("puts the question bar where the guide was, keeps the content, and shows the confirm hints", async () => {
    const changed = await open(setTitle("新标题"));
    const browsing = lines(changed);
    // s 问保存, 默认停在 Yes
    await changed.press("s");
    const shown = lines(changed);
    expect(shown.length).toBe(browsing.length);
    expect(shown.slice(0, -2)).toEqual(browsing.slice(0, -2));
    const question = t("common.edit.question.save", { count: 1 });
    const yes = t("common.yes");
    const no = t("common.no");
    expect(shown.slice(-2)).toEqual([answers(question), confirmHints()]);
    expect(rawLines(changed).at(-2)).toBe(`${question}  ${inverse(` ${yes} `)}  ${no}`);
    await changed.press(RIGHT);
    expect(rawLines(changed).at(-2)).toBe(`${question}   ${yes}  ${inverse(` ${no} `)}`);
  });

  it("asks Reset <field>?, Reset all changes? and Discard N changes?", async () => {
    // title 改成 x, description 改成 y, 光标回到 title
    const description = saved.description as string;
    const changed = await open([
      ...setTitle("x"),
      DOWN,
      ENTER,
      ...retype(description.length, "y"),
      ENTER,
      UP,
    ]);
    const bar = () => lines(changed).at(-2);
    // 都停在 No: 反色的 " No " 连同末尾的空格一起画出来; Esc 回到浏览再问下一个
    await changed.press("r");
    expect(bar()).toBe(`${answers(t("common.edit.question.reset", { field: "title" }))} `);
    await changed.press(ESC, "R");
    expect(bar()).toBe(`${answers(t("common.edit.question.resetAll"))} `);
    await changed.press(ESC, ESC);
    expect(bar()).toBe(`${answers(t("common.edit.question.discard", { count: 2 }))} `);
  });
});

describe("hints and questions", () => {
  it("asks Save / Discard with change for 1 and changes otherwise", () => {
    expect(changesQuestion("Save", 1)).toBe(t("common.edit.question.save", { count: 1 }));
    expect(changesQuestion("Save", 2)).toBe(t("common.edit.question.save", { count: 2 }));
    expect(changesQuestion("Discard", 1)).toBe(t("common.edit.question.discard", { count: 1 }));
    expect(changesQuestion("Discard", 3)).toBe(t("common.edit.question.discard", { count: 3 }));
  });
});

describe("edit board scrolling a long list", () => {
  it("keeps the window on the cursor row inside a tall list block, not on the top of the block", async () => {
    // materials 12 项: 光标往下走到第 7 项, 窗口底边跟着它; 再往上走到第 3 项, 窗口顶边跟着它; 列表标题都在窗口外
    const materials = Array.from({ length: 12 }, (_, i) => ({ source: `m${i + 1}` }));
    const app = track(
      await renderInk(
        h(EditApp, {
          target: { id: "C5", schema: CardSchema, data: { title: "t", materials } },
          viewInfo,
          onDone: () => {},
        }),
        { columns: WIDTH, rows: 14 },
      ),
    );
    await app.press(...downs(9));
    expect(lines(app).slice(3, 10)).toEqual([
      "",
      "  ↑ 9 more",
      "    5. m5",
      "    6. m6",
      "›   7. m7",
      "  ↓ 9 more",
      "",
    ]);
    await app.press(UP, UP, UP, UP);
    expect(lines(app).slice(3, 10)).toEqual([
      "",
      "  ↑ 7 more",
      "›   3. m3",
      "    4. m4",
      "    5. m5",
      "  ↓ 11 more",
      "",
    ]);
  });
});

describe("edit board in Chinese", () => {
  // 输出语言是中文时同样的几帧: 页头、页尾的字换成中文, 中文两格宽, 按键提示按显示宽度折行
  beforeEach(() => {
    initI18n("zh-CN");
  });

  afterEach(() => {
    initI18n("en");
  });

  /** 打开时的内容区, + add 换成中文 */
  const zhContent = content.map((line) => line.replace("+ add", "+ 新增"));
  const zhFieldHints =
    "↑ ↓ 选择   Tab 下一个字段   Enter 编辑   r 恢复字段   R 全部恢复   s 保存   Esc 退出";

  it("draws the head, the guide of the cursor field and its hints", async () => {
    expect(lines(await open())).toEqual([
      "编辑卡片 C5",
      "已改 0 处",
      rule,
      "",
      ...withCursor(zhContent, 0),
      "",
      rule,
      "卡片标题",
      zhFieldHints,
    ]);
  });

  it("shows the hints of each row kind; the hints of a material wrap onto a second row", async () => {
    const changed = await open(setTitle("新标题"));
    expect(lines(changed).slice(0, 2)).toEqual([
      t("common.edit.title.card", { id: "C5" }),
      t("common.edit.changed", { count: 1 }),
    ]);
    await changed.press(...downs(2));
    expect(lines(changed).slice(-2)).toEqual([
      "与当前card相关联的文档的路径与链接",
      browsingHints(t("common.edit.hint.resetList")),
    ]);
    await changed.press(DOWN);
    expect(lines(changed).slice(-3)).toEqual([
      "与当前card相关联的文档的路径与链接",
      "↑ ↓ 选择   Tab 下一个字段   Enter 编辑   e 改描述   t 改 tag   d 删除   shift+↑ ↓ 移动   r 恢复列表   R 全部恢复",
      "s 保存   Esc 退出",
    ]);
    await changed.press(...downs(4));
    expect(lines(changed).slice(-2)).toEqual([
      "验收标准,用于卡片验证, 可接受值为文本内容或者文件路径",
      browsingHints(t("common.edit.hint.add"), t("common.edit.hint.resetList")),
    ]);
  });

  it("wraps the hints by display width on a narrow board", async () => {
    expect(lines(await open([], { width: 40 })).slice(-4)).toEqual([
      "卡片标题",
      "↑ ↓ 选择   Tab 下一个字段   Enter 编辑",
      "r 恢复字段   R 全部恢复   s 保存",
      "Esc 退出",
    ]);
  });

  it("shows 还有 N 行 over and under the window", async () => {
    expect(lines(await open([], { height: 14 }))).toEqual([
      "编辑卡片 C5",
      "已改 0 处",
      rule,
      "",
      ...withCursor(zhContent, 0).slice(0, 5),
      "  ↓ 还有 7 行",
      "",
      rule,
      "卡片标题",
      zhFieldHints,
    ]);
    expect(lines(await open(downs(7), { height: 14 })).slice(4, 10)).toEqual([
      "  ↑ 还有 7 行",
      ...withCursor(zhContent, 11).slice(7, 12),
    ]);
  });

  it("shows the input hints, and a red 必填 when an empty input fails the check", async () => {
    const app = await open([ENTER, ...retype("登录页改版".length)]);
    expect(lines(app).slice(-2)).toEqual(["卡片标题", inputHints()]);
    await app.press(ENTER);
    expect(rawLines(app)[4]).toBe(
      `${bold("› title")}          ${inverse(" ")}${red(t("common.edit.required"))}`,
    );
  });

  it("asks in the footer with 是 and 否 and the confirm hints", async () => {
    const description = saved.description as string;
    const changed = await open([
      ...setTitle("x"),
      DOWN,
      ENTER,
      ...retype(description.length, "y"),
      ENTER,
      UP,
    ]);
    await changed.press("s");
    const question = t("common.edit.question.save", { count: 2 });
    const yes = t("common.yes");
    const no = t("common.no");
    expect(lines(changed).slice(-2)).toEqual([answers(question), confirmHints()]);
    expect(rawLines(changed).at(-2)).toBe(`${question}  ${inverse(` ${yes} `)}  ${no}`);
    await changed.press(ESC, "r");
    expect(lines(changed).at(-2)).toBe(
      `${answers(t("common.edit.question.reset", { field: "title" }))} `,
    );
    await changed.press(ESC, "R");
    expect(lines(changed).at(-2)).toBe(`${answers(t("common.edit.question.resetAll"))} `);
    await changed.press(ESC, ESC);
    expect(lines(changed).at(-2)).toBe(
      `${answers(t("common.edit.question.discard", { count: 2 }))} `,
    );
  });

  it("titles the board by the kind of object", async () => {
    expect(await titleOf("Task", "T3")).toBe(t("common.edit.title.task", { id: "T3" }));
    expect(await titleOf("Version", "0.2.0")).toBe(t("common.edit.title.version", { id: "0.2.0" }));
    expect(await titleOf("Project", "0123abcd")).toBe(
      t("common.edit.title.project", { id: "0123abcd" }),
    );
  });

  it("words Save / Discard the same for one change and for more", () => {
    expect(changesQuestion("Save", 1)).toBe(t("common.edit.question.save", { count: 1 }));
    expect(changesQuestion("Discard", 3)).toBe(t("common.edit.question.discard", { count: 3 }));
  });
});

describe("changes and the saved data", () => {
  const keys = ["title", "description", "materials", "acceptance"];

  it("counts changed fields, not changed items", () => {
    expect(
      changedKeys(keys, saved, { ...saved, materials: [{ source: "a" }, { source: "b" }] }),
    ).toEqual(["materials"]);
    expect(
      changedKeys(keys, saved, {
        ...saved,
        title: "新标题",
        materials: [{ source: "a" }, { source: "b" }],
      }),
    ).toEqual(["title", "materials"]);
  });

  it("treats a missing key, an empty string and an empty list as the same", () => {
    const version = ["goal", "criteria", "build", "tag", "materials"];
    expect(changedKeys(version, {}, { goal: "", materials: [] })).toEqual([]);
    expect(changedKeys(version, { goal: "", criteria: [] }, {})).toEqual([]);
    expect(changedKeys(version, {}, { goal: "x" })).toEqual(["goal"]);
    expect(changedKeys(version, {}, { materials: [{ source: "a" }] })).toEqual(["materials"]);
    expect(
      changedKeys(version, { materials: [{ source: "a" }] }, { materials: [{ source: "a" }] }),
    ).toEqual([]);
  });

  it("compares lists by content: an item moved back to where it was is no change", () => {
    const first = { source: "讨论.md", tag: "讨论" };
    const second = { source: "https://www.figma.com/file/login" };
    expect(changedKeys(keys, saved, { ...saved, materials: [second, first] })).toEqual([
      "materials",
    ]);
    expect(changedKeys(keys, saved, { ...saved, materials: [first, second] })).toEqual([]);
  });

  it("drops empty strings and empty lists from the saved data, in the order of the fields", () => {
    const data: EditData = { materials: [], acceptance: ["a"], description: "", title: "t" };
    expect(editResult(keys, data)).toEqual({ title: "t", acceptance: ["a"] });
    expect(Object.keys(editResult(keys, data))).toEqual(["title", "acceptance"]);
  });
});
