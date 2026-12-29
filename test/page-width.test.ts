import stringWidth from "string-width";
import stripAnsi from "strip-ansi";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderDevStarted, renderValidation } from "../src/cli/render/views/card.tsx";
import { renderVersionList } from "../src/cli/render/views/version.tsx";
import { createCard, createEpic, createVersion } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths, cardPaths } from "../src/store/paths.ts";
import { writeCard } from "../src/store/schemas/card.ts";
import { readProject, writeProject } from "../src/store/schemas/project.ts";
import { t } from "../src/utils/i18n.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";

// 测静态输出按终端宽度排版: 伪终端跑真的 cairn, PAGER=cat 直接打印

const TITLE = "静态输出的布局宽度是 NO_WRAP，横线要自己读终端宽度";
const PATH = `/Users/me/Desktop/code/js/cairn/docs/${"product/".repeat(4)}description.md`;
/** 刚好 60 格, 后面的空格会被 Ink 带到下一行开头 */
const FULL_60 = `${"word ".repeat(11)}words`;
/** 刚好 54 格, 加上竖线和 "1. " 是 60 格 */
const FULL_54 = `${"word ".repeat(10)}word`;

describe("static output in a terminal", () => {
  let fakeProject: FakeProject;
  let root: string;
  let term: PtyTerminal | undefined;

  beforeEach(() => {
    fakeProject = fakeInit({
      title: "cairn",
      description: `${FULL_60} and 40 more columns of description`,
    });
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    const epicId = createEpic(db, "视图", "表格和分组");
    createCard(db, root, { type: "bug", title: `${TITLE}等`, state: "pool", epicId });
    createCard(db, root, { type: "story", title: TITLE, state: "pool" });
    createCard(db, root, { type: "debt", title: "短标题", state: "pool" });
    createCard(db, root, { type: "story", title: TITLE, state: "inbox" });
    createCard(db, root, { type: "debt", title: "短标题", state: "inbox" });
    for (const goal of ["首版", "进一步完善 cli 的界面和交互逻辑"]) {
      createVersion(db, root, { type: "y", goal, gates: [] });
    }
    db.prepare("UPDATE cards SET version = 'V2' WHERE id = 'C1'").run();
    db.prepare("UPDATE cards SET state = 'done' WHERE id = 'C3'").run();
    db.close();
    const file = cairnPaths(root).project;
    writeProject(file, {
      ...readProject(file),
      materials: [{ source: "a.md" }, { source: PATH, tag: "规则" }],
    });
  });

  afterEach(() => {
    term?.dispose();
    term = undefined;
    fakeProject.cleanup();
  });

  /** 在 cols 格宽的终端里跑 cairn <args>, 返回打出的每一行, 去掉行尾空格和末尾的空行 */
  async function show(cols: number, ...args: string[]): Promise<string[]> {
    term?.dispose();
    term = openPty(cols, 60, { PAGER: "cat", LESS: undefined });
    term.run(root, ...args);
    expect(await term.exited()).toBe(0);
    return term.buffer().join("\n").replace(/ +$/gm, "").trimEnd().split("\n");
  }

  const widest = (lines: string[]) => Math.max(...lines.map((line) => stringWidth(line)));
  const isLine = (line: string) => /^-+$/.test(line);

  it("project show draws one line 80 wide, at most the terminal", async () => {
    const wide = await show(105, "project", "show");
    expect(wide.filter(isLine)).toEqual(["-".repeat(80)]);
    const narrow = await show(60, "project", "show");
    expect(narrow.filter(isLine)).toEqual(["-".repeat(60)]);
    expect(widest(narrow)).toBe(60);
  });

  for (const args of [
    ["box", "ls"],
    ["pool", "ls"],
  ]) {
    it(`${args.join(" ")} lays out at 120 in a narrower terminal, so its line stays 80 wide`, async () => {
      const wide = await show(105, ...args);
      expect(wide.filter(isLine)).toEqual(["-".repeat(80)]);
      const narrow = await show(60, ...args);
      expect(narrow.filter(isLine)).toEqual(["-".repeat(80)]);
      expect(narrow).toEqual(await show(120, ...args));
    });
  }

  it("version ls draws a line 40 wide between versions", async () => {
    for (const cols of [105, 60]) {
      expect((await show(cols, "version", "ls")).filter(isLine)).toEqual(["-".repeat(40)]);
    }
  });

  it("pool ls -a lays out at 120 in a terminal 60 wide", async () => {
    // 120 格里也放不下的标题, 照样在标题列里折行
    const db = openDb(cairnPaths(root).db);
    createCard(db, root, { type: "story", title: `${TITLE}，${TITLE}`, state: "pool" });
    db.close();
    const narrow = await show(60, "pool", "ls", "-a");
    expect(narrow).toEqual(await show(120, "pool", "ls", "-a"));
    expect(narrow).toEqual([
      ">  E1 视图",
      "   表格和分组",
      "",
      "│  id  type  title                                                 state      version  blocked by  links",
      "│",
      "│  C1  Bug   静态输出的布局宽度是 NO_WRAP，横线要自己读终端宽度等   In Pool   V2",
      "",
      "-".repeat(80),
      "id  type       title                                                               state      version  blocked by  links",
      "",
      "C2  Story      静态输出的布局宽度是 NO_WRAP，横线要自己读终端宽度                   In Pool",
      "C6  Story      静态输出的布局宽度是                                                 In Pool",
      "               NO_WRAP，横线要自己读终端宽度，静态输出的布局宽度是",
      "               NO_WRAP，横线要自己读终端宽度",
      "C3  Tech Debt  短标题                                                               Done",
    ]);
  });

  it("epic ls lays out at 120 in a terminal 60 wide, keeping a long description on one line", async () => {
    const db = openDb(cairnPaths(root).db);
    createEpic(db, "长描述", `${FULL_60} and 20 more columns`);
    db.close();
    const narrow = await show(60, "epic", "ls");
    expect(narrow).toEqual(await show(120, "epic", "ls"));
    expect(narrow).toEqual([
      "id  name    description                                                                       cards",
      "",
      "E1  视图    表格和分组                                                                        1",
      `E2  长描述  ${FULL_60} and 20 more columns  0`,
    ]);
  });

  it("project show wraps the description and long paths at 60 without losing a character", async () => {
    expect(await show(60, "project", "show")).toEqual([
      "cairn",
      FULL_60,
      "and 40 more columns of description",
      "",
      "product docs",
      "-".repeat(60),
      "1  a.md",
      "2  [规则] /Users/me/Desktop/code/js/cairn/docs/product/produ",
      "   ct/product/product/description.md",
    ]);
  });

  it("card show wraps long text at 60, behind the bar in sections", async () => {
    const { json } = cardPaths(root, "C2");
    writeCard(json, {
      title: "短标题",
      description: `${FULL_60} then the next line`,
      materials: [{ source: PATH }],
      acceptance: [`${FULL_54} then the next line`],
    });
    const lines = await show(60, "card", "show", "C2");
    expect(lines.slice(0, 12)).toEqual([
      "C2 短标题  In Pool",
      "type: Story",
      FULL_60,
      "then the next line",
      "",
      "materials",
      "│  /Users/me/Desktop/code/js/cairn/docs/product/product/prod",
      "│  uct/product/description.md",
      "",
      "acceptance",
      `│  1. ${FULL_54}`,
      "│     then the next line",
    ]);
    // 临时目录的路径每次不同, 接起来比
    expect(lines[12]).toBe("");
    expect(lines.slice(13).join("")).toBe(json);
    expect(widest(lines)).toBe(60);
  });
});

describe("lines behind a bar", () => {
  const lines = (text: string) => stripAnsi(text).split("\n");
  const handoff = "/Users/me/cairn/.cairn/cards/C1/tasks/T1/handoff.md";

  it("card dev wraps the handoffs behind the bar, or keeps them whole without a terminal", () => {
    const handoffs = [
      { id: "T1", path: handoff },
      { id: "T2", path: "/b.md" },
    ];
    expect(lines(renderDevStarted(handoffs, 40))).toEqual([
      "│  T1  /Users/me/cairn/.cairn/cards/C1/t",
      "│      asks/T1/handoff.md",
      "│  T2  /b.md",
    ]);
    expect(lines(renderDevStarted(handoffs, undefined))).toEqual([
      `│  T1  ${handoff}`,
      "│  T2  /b.md",
    ]);
  });

  it("card validate wraps the acceptance and the materials behind the bar", () => {
    const v = {
      id: "C1",
      move: null,
      tasks: [],
      acceptance: [`${"word ".repeat(9)}end`, "b"],
      materials: [{ source: handoff }],
      nextRecord: "/Users/me/cairn/.cairn/cards/C1/checks/2026-12-23-round-1.md",
    };
    expect(lines(renderValidation(v, 40))).toEqual([
      "Tasks: none",
      "acceptance",
      "│  1. word word word word word word word",
      "│     word word end",
      "│  2. b",
      "materials",
      "│  /Users/me/cairn/.cairn/cards/C1/tasks",
      "│  /T1/handoff.md",
      "check record: /Users/me/cairn/.cairn/car",
      "ds/C1/checks/2026-12-23-round-1.md",
      "Next: cairn card done C1 -m <conclusion>",
      "/ cairn card back C1 -m <reason> --to",
      "<state>",
    ]);
  });

  it("card validate draws no title and no bar for an empty section", () => {
    const v = {
      id: "C1",
      move: null,
      tasks: [],
      acceptance: [],
      materials: [],
      nextRecord: "/r.md",
    };
    expect(lines(renderValidation({ ...v, acceptance: ["a"] }, undefined)).slice(1, -2)).toEqual([
      t("card.show.section.acceptance"),
      "│  1. a",
    ]);
    expect(
      lines(renderValidation({ ...v, materials: [{ source: "/m.md" }] }, undefined)).slice(1, -2),
    ).toEqual([t("card.show.section.materials"), "│  /m.md"]);
    expect(lines(renderValidation(v, undefined))).toEqual([
      `${t("card.validation.tasks")} ${t("card.validation.none")}`,
      t("common.checkRecord", { path: "/r.md" }),
      t("card.validation.next", { id: "C1" }),
    ]);
  });

  it("version ls wraps the cards behind the bar and draws no bar without cards", () => {
    const row = {
      created_at: "",
      updated_at: "",
      released_at: null,
      verified_at: null,
      assignee: null,
      check_result: null,
    };
    const versions = [
      {
        row: { ...row, id: "V2", number: null, type: "y" as const },
        goal: "目标",
        cards: [{ id: "C1", title: TITLE, state: "done" as const, type: null }],
      },
      { row: { ...row, id: "V1", number: null, type: "y" as const }, goal: "首版", cards: [] },
    ];
    expect(lines(renderVersionList(versions, 40))).toEqual([
      `V2  ${t("version.type.y")}`,
      "目标",
      "│  C1 静态输出的布局宽度是",
      "│  NO_WRAP，横线要自己读终端宽度 (Done)",
      "-".repeat(40),
      `V1  ${t("version.type.y")}`,
      "首版",
    ]);
  });
});
