import { readFileSync, writeFileSync } from "node:fs";
import stripAnsi from "strip-ansi";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { savedLine } from "../src/cli/render/edit.ts";
import { cardEdit } from "../src/cli/render/views/card.tsx";
import { projectEdit } from "../src/cli/render/views/project.tsx";
import { taskEdit } from "../src/cli/render/views/task.tsx";
import { versionEdit } from "../src/cli/render/views/version.tsx";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths, cardPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { cairn, cairnWithEnv } from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { errorLine, failed, successLine } from "./utils/result.ts";

// card / task / version / project edit 的命令, 用 cairn() 跑: stdin 不是 TTY, 看板开不了
// agent 在 preAction 被拒 (默认 deny); 不是 agent 时报没有交互终端; 看板本身见 edit-*.test.ts

describe("edit commands", () => {
  let fakeProject: FakeProject;
  let root: string;
  const commands = [
    { noun: "card", id: "C1", needsTerminal: t("card.editNeedsTerminal") },
    { noun: "task", id: "T1", needsTerminal: t("task.editNeedsTerminal") },
    { noun: "version", id: "V1", needsTerminal: t("version.editNeedsTerminal") },
  ];

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    const card = createCard(db, root, { type: "story", title: "c" });
    createTask(db, root, { cardId: card, title: "t" }, "en");
    createVersion(db, root, { type: "y", goal: "能用", gates: [] });
    db.close();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  it("an agent is refused before anything else", async () => {
    for (const { noun, id } of commands) {
      expect(await cairnWithEnv({ AI_AGENT: "test-agent" }, root, noun, "edit", id)).toEqual(
        failed(t("common.permission.denied", { command: `${noun} edit` })),
      );
    }
  });

  it("project edit: an agent is refused, otherwise it needs an interactive terminal", async () => {
    expect(await cairnWithEnv({ AI_AGENT: "test-agent" }, root, "project", "edit")).toEqual(
      failed(t("common.permission.denied", { command: "project edit" })),
    );
    expect(await cairn(root, "project", "edit")).toEqual(failed(t("project.editNeedsTerminal")));
  });

  it("needs an interactive terminal when not run by an agent, checked before the object", async () => {
    const missing = { noun: "card", id: "C9", needsTerminal: t("card.editNeedsTerminal") };
    for (const { noun, id, needsTerminal } of [...commands, missing]) {
      expect(await cairn(root, noun, "edit", id)).toEqual(failed(needsTerminal));
    }
  });
});

// 交互终端里 card edit / task edit 碰到已结束的对象整个拒绝, 指向 material add
// 伪终端跑真的 cairn (utils/pty.ts), 不是 agent; 对照组: 没结束的照常开看板
describe("edit in a real terminal", () => {
  let fakeProject: FakeProject;
  let term: PtyTerminal;

  beforeEach(() => {
    fakeProject = fakeInit();
    const db = openDb(cairnPaths(fakeProject.root).db);
    const done = createCard(db, fakeProject.root, { type: "story", title: "完成的" }); // C1
    const dropped = createCard(db, fakeProject.root, { type: "bug", title: "废弃的" }); // C2
    const open = createCard(db, fakeProject.root, { type: "story", title: "开发中" }); // C3
    db.prepare(`UPDATE cards SET state = 'done' WHERE id = '${done}'`).run();
    db.prepare(`UPDATE cards SET state = 'dropped' WHERE id = '${dropped}'`).run();
    db.prepare(`UPDATE cards SET state = 'developing' WHERE id = '${open}'`).run();
    const taskId = createTask(db, fakeProject.root, { cardId: open, title: "完成的" }, "en"); // T1
    db.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${taskId}'`).run();
    createTask(db, fakeProject.root, { cardId: open, title: "实现中" }, "en"); // T2
    db.prepare("UPDATE tasks SET state = 'doing' WHERE id = 'T2'").run();
    db.close();
    term = openPty(100, 24);
  });

  afterEach(() => {
    term?.dispose();
    fakeProject.cleanup();
  });

  it.each([
    {
      name: "card edit C1 (done)",
      args: ["card", "edit", "C1"],
      refusal: t("common.refusal.onlyMaterialAdd", {
        object: t("common.object.card"),
        id: "C1",
        state: "done",
        command: "card material add",
      }),
    },
    {
      name: "card edit C2 (dropped)",
      args: ["card", "edit", "C2"],
      refusal: t("common.refusal.onlyMaterialAdd", {
        object: t("common.object.card"),
        id: "C2",
        state: "dropped",
        command: "card material add",
      }),
    },
    {
      name: "task edit T1 (done)",
      args: ["task", "edit", "T1"],
      refusal: t("common.refusal.onlyMaterialAdd", {
        object: t("common.object.task"),
        id: "T1",
        state: "done",
        command: "task material add",
      }),
    },
  ])("$name is refused before the board opens", async ({ args, refusal }) => {
    term.run(fakeProject.root, ...args);
    expect(await term.exited()).toBe(1);
    expect(term.buffer().filter((line) => line !== "")).toEqual([errorLine(refusal)]);
  });

  it.each([
    {
      name: "card edit C3 (developing)",
      args: ["card", "edit", "C3"],
      title: t("common.edit.title.card", { id: "C3" }),
    },
    {
      name: "task edit T2 (doing)",
      args: ["task", "edit", "T2"],
      title: t("common.edit.title.task", { id: "T2" }),
    },
  ])("$name still opens the board", async ({ args, title }) => {
    term.run(fakeProject.root, ...args);
    await term.waitFor(title);
    await term.press("\x1b");
    expect(await term.exited()).toBe(0);
  });
});

// 交互终端里 version edit 碰到已确认的整个拒绝 (先 unverify), 已发布的照旧报已发布
// 发布前一定 verify 过, 已发布的也带着确认; 对照组: 进行中的照常开看板
describe("version edit in a real terminal", () => {
  let fakeProject: FakeProject;
  let term: PtyTerminal;

  beforeEach(() => {
    fakeProject = fakeInit();
    const db = openDb(cairnPaths(fakeProject.root).db);
    for (let i = 0; i < 3; i++) {
      createVersion(db, fakeProject.root, { type: "y", goal: "能用", gates: [] });
    }
    db.prepare(
      "UPDATE versions SET verified_at = '2026-11-27T00:00:00Z' WHERE id IN ('V2', 'V3')",
    ).run();
    db.prepare(
      "UPDATE versions SET released_at = '2026-11-28T00:00:00Z', number = '0.1.0' WHERE id = 'V3'",
    ).run();
    db.close();
    term = openPty(100, 24);
  });

  afterEach(() => {
    term?.dispose();
    fakeProject.cleanup();
  });

  it.each([
    {
      name: "version edit V2 (verified)",
      number: "V2",
      refusal: t("common.refusal.unverifyVersionFirst", { number: "V2" }),
    },
    {
      name: "version edit V3 (released as 0.1.0)",
      number: "V3",
      refusal: t("version.isReleased", { number: "0.1.0" }),
    },
  ])("$name is refused before the board opens", async ({ number, refusal }) => {
    term.run(fakeProject.root, "version", "edit", number);
    expect(await term.exited()).toBe(1);
    expect(term.buffer().filter((line) => line !== "")).toEqual([errorLine(refusal)]);
  });

  it("version edit V1 (in progress) still opens the board", async () => {
    term.run(fakeProject.root, "version", "edit", "V1");
    await term.waitFor(t("common.edit.title.version", { id: "V1" }));
    await term.press("\x1b");
    expect(await term.exited()).toBe(0);
  });
});

// 四种 edit 在真终端里改第一个文字字段, 保存打 Saved 和 JSON 的绝对路径、只动这个字段; 放弃什么都不打、文件不变
// 每个字段都填上 (列表各一两项), 漏写、多写字段才查得出来; 版本是进行中、没确认的
describe("edit saves and discards in a real terminal", () => {
  const MARK = "=== before board ===";
  const ENTER = "\r";
  const ESC = "\x1b";
  const LEFT = "\x1b[D";
  const objects = [
    {
      noun: "card",
      args: ["card", "edit", "C1"],
      title: t("common.edit.title.card", { id: "C1" }),
      changed: { title: "登录页改版x" },
      json: (root: string) => cardPaths(root, "C1").json,
      full: {
        title: "登录页改版",
        description: "支持手机号登录",
        materials: [{ source: "/abs/讨论.md", tag: "讨论" }, { source: "https://x.y/z" }],
        acceptance: ["能用手机号登录"],
      },
    },
    {
      noun: "task",
      args: ["task", "edit", "T1"],
      title: t("common.edit.title.task", { id: "T1" }),
      changed: { title: "接上命令x" },
      json: (root: string) => taskPaths(root, "C1", "T1").json,
      full: {
        title: "接上命令",
        description: "三条命令",
        materials: [{ source: "https://x.y/t" }],
        verification: [{ tag: "样例", text: "/abs/v.md" }, "跑一遍"],
      },
    },
    {
      noun: "version",
      args: ["version", "edit", "V1"],
      title: t("common.edit.title.version", { id: "V1" }),
      changed: { goal: "能用x" },
      json: (root: string) => versionPaths(root, "V1").json,
      full: {
        goal: "能用",
        criteria: ["上线", { tag: "指标", text: "/abs/c.md" }],
        build: "42",
        tag: "v0.1.0",
        materials: [{ source: "https://x.y/v" }],
      },
    },
    {
      noun: "project",
      args: ["project", "edit"],
      title: t("common.edit.title.project", { id: FAKE_ID }),
      changed: { title: "cairnx" },
      json: (root: string) => cairnPaths(root).project,
      full: {
        id: FAKE_ID,
        title: "cairn",
        description: "项目管理cli软件",
        materials: [{ source: "/abs/spec.md", tag: "规范" }, { source: "https://x.y/p" }],
      },
    },
  ];
  let fakeProject: FakeProject;
  let term: PtyTerminal;

  beforeEach(() => {
    fakeProject = fakeInit();
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const card = createCard(db, root, { type: "story", title: "登录页改版" }); // C1
    createTask(db, root, { cardId: card, title: "接上命令" }, "en"); // T1
    createVersion(db, root, { type: "y", goal: "能用", gates: [] });
    db.close();
    for (const { json, full } of objects) {
      writeFileSync(json(root), `${JSON.stringify(full, null, 2)}\n`);
    }
    term = openPty(100, 24);
  });

  afterEach(() => {
    term?.dispose();
    fakeProject.cleanup();
  });

  /** 打标记和命令行, 起命令, 等看板开好, 在第一个文字字段末尾加一个 x */
  async function openAndChange(args: string[], title: string): Promise<void> {
    await term.print(`${MARK}\n$ cairn ${args.join(" ")}\n`);
    term.run(fakeProject.root, ...args);
    await term.waitFor(title);
    await term.press(ENTER);
    await term.press("x");
    await term.press(ENTER);
    await term.waitFor(t("common.edit.changed", { count: 1 }));
  }

  /** 屏幕上去掉空行剩下的 */
  const shown = () => term.screen().filter((line) => line !== "");

  it.each(objects)(
    "$noun edit: s saves the one changed field and prints the JSON path",
    async ({ args, title, changed, json, full }) => {
      const file = json(fakeProject.root);
      await openAndChange(args, title);
      await term.press("s");
      await term.waitFor(t("common.edit.question.save", { count: 1 }));
      await term.press(ENTER);
      expect(await term.exited()).toBe(0);
      expect(shown()).toEqual([
        MARK,
        `$ cairn ${args.join(" ")}`,
        successLine(t("common.edit.saved", { path: file })),
      ]);
      expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ ...full, ...changed });
    },
  );

  it.each(objects)(
    "$noun edit: discarding prints nothing and leaves the JSON byte for byte",
    async ({ args, title, json }) => {
      const file = json(fakeProject.root);
      const before = readFileSync(file, "utf8");
      await openAndChange(args, title);
      await term.press(ESC);
      await term.waitFor(t("common.edit.question.discard", { count: 1 }));
      await term.press(LEFT);
      await term.press(ENTER);
      expect(await term.exited()).toBe(0);
      expect(shown()).toEqual([MARK, `$ cairn ${args.join(" ")}`]);
      expect(readFileSync(file, "utf8")).toBe(before);
    },
  );
});

describe("edit views", () => {
  // 各字段的说明按输出语言取, 每个字段各有自己的键
  it("card: four fields", () => {
    expect(cardEdit()).toEqual({
      noun: "Card",
      fields: {
        title: { guide: t("card.editGuide.title"), kind: "text" },
        description: { guide: t("card.editGuide.description"), kind: "text" },
        materials: { guide: t("card.editGuide.materials"), kind: "materials" },
        acceptance: { guide: t("card.editGuide.acceptance"), kind: "list" },
      },
    });
  });

  it("card: the four guides in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    try {
      expect(cardEdit()).toEqual({
        noun: "Card",
        fields: {
          title: { guide: t("card.editGuide.title"), kind: "text" },
          description: { guide: t("card.editGuide.description"), kind: "text" },
          materials: { guide: t("card.editGuide.materials"), kind: "materials" },
          acceptance: { guide: t("card.editGuide.acceptance"), kind: "list" },
        },
      });
    } finally {
      initI18n("en");
    }
  });

  it("task: four fields", () => {
    expect(taskEdit()).toEqual({
      noun: "Task",
      fields: {
        title: { guide: t("task.editGuide.title"), kind: "text" },
        description: { guide: t("task.editGuide.description"), kind: "text" },
        materials: { guide: t("task.editGuide.materials"), kind: "materials" },
        verification: { guide: t("task.editGuide.verification"), kind: "list" },
      },
    });
  });

  it("task: the four guides in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    try {
      expect(taskEdit()).toEqual({
        noun: "Task",
        fields: {
          title: { guide: t("task.editGuide.title"), kind: "text" },
          description: { guide: t("task.editGuide.description"), kind: "text" },
          materials: { guide: t("task.editGuide.materials"), kind: "materials" },
          verification: { guide: t("task.editGuide.verification"), kind: "list" },
        },
      });
    } finally {
      initI18n("en");
    }
  });

  // id 不上看板
  it("project: three fields", () => {
    expect(projectEdit()).toEqual({
      noun: "Project",
      fields: {
        title: { guide: t("project.editGuide.title"), kind: "text" },
        description: { guide: t("project.editGuide.description"), kind: "text" },
        materials: { guide: t("project.editGuide.materials"), kind: "materials" },
      },
    });
  });

  it("project: the three guides in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    try {
      expect(projectEdit()).toEqual({
        noun: "Project",
        fields: {
          title: { guide: t("project.editGuide.title"), kind: "text" },
          description: { guide: t("project.editGuide.description"), kind: "text" },
          materials: { guide: t("project.editGuide.materials"), kind: "materials" },
        },
      });
    } finally {
      initI18n("en");
    }
  });

  it("version: five fields", () => {
    expect(versionEdit()).toEqual({
      noun: "Version",
      fields: {
        goal: { guide: t("version.editGuide.goal"), kind: "text" },
        criteria: { guide: t("version.editGuide.criteria"), kind: "list" },
        build: { guide: t("version.editGuide.build"), kind: "text" },
        tag: { guide: t("version.editGuide.tag"), kind: "text" },
        materials: { guide: t("version.editGuide.materials"), kind: "materials" },
      },
    });
  });

  it("version: the five guides in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    try {
      expect(versionEdit()).toEqual({
        noun: "Version",
        fields: {
          goal: { guide: t("version.editGuide.goal"), kind: "text" },
          criteria: { guide: t("version.editGuide.criteria"), kind: "list" },
          build: { guide: t("version.editGuide.build"), kind: "text" },
          tag: { guide: t("version.editGuide.tag"), kind: "text" },
          materials: { guide: t("version.editGuide.materials"), kind: "materials" },
        },
      });
    } finally {
      initI18n("en");
    }
  });
});

describe("edit saved line", () => {
  it("prints Saved <path> in the output language", () => {
    expect(stripAnsi(savedLine("/p/card.json"))).toBe(
      successLine(t("common.edit.saved", { path: "/p/card.json" })),
    );
    initI18n("zh-CN");
    try {
      expect(stripAnsi(savedLine("/p/card.json"))).toBe(
        successLine(t("common.edit.saved", { path: "/p/card.json" })),
      );
    } finally {
      initI18n("en");
    }
  });
});
