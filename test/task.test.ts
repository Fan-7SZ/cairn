import { rmSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard, createTask } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { addFlag } from "../src/store/db/flags.ts";
import { cairnPaths, taskPaths } from "../src/store/paths.ts";
import { writeTask } from "../src/store/schemas/task.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { failed, ok } from "./utils/result.ts";

describe("task show", () => {
  let fakeProject: FakeProject;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  it("shows the task with its card, verification, both documents and history", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    const c = createCard(db, root, { type: "story", title: "过期提醒推送" });
    db.prepare(`UPDATE cards SET state = 'developing', version = 'V1' WHERE id = '${c}'`).run();
    const taskId = createTask(db, root, { cardId: c, title: "推送时间计算" }, "en");
    db.prepare(`UPDATE tasks SET state = 'doing' WHERE id = '${taskId}'`).run();
    db.prepare(
      "INSERT INTO history (kind, object_id, from_state, to_state, message, at) VALUES ('task', ?, 'todo', 'doing', NULL, '2026-10-15T01:00:00.000Z')",
    ).run(taskId);
    db.close();
    const paths = taskPaths(root, c, taskId);
    writeTask(paths.json, {
      title: "推送时间计算",
      description: "到期前一天 20:00, 按本地时区",
      materials: [
        { source: "https://x.y/z" },
        { source: "../设计.md", description: "第 2 节", tag: "设计" },
      ],
      verification: ["20:00 前后各推一次, 只有 20:00 那次到", { tag: "样例", text: "验收.md" }],
    });
    writeFileSync(paths.handoff, "# handoff\n");

    const { stdout, status } = await cairn(root, "task", "show", taskId.toLowerCase());
    expect(status).toBe(0);
    // 交接单、实施文档在文档段最前, 再接 materials (原样, 相对路径不换算)
    expect(stdout.split("\n")).toEqual([
      `${taskId} 推送时间计算  ${t("task.state.doing")}`,
      `${t("task.show.fact.card")}: ${c} 过期提醒推送 · ${t("task.show.fact.version")}: V1`,
      "到期前一天 20:00, 按本地时区",
      "",
      t("task.show.section.verification"),
      "│  1. 20:00 前后各推一次, 只有 20:00 那次到",
      "│  2. [样例] 验收.md",
      "",
      t("task.show.section.materials"),
      `│  ${paths.handoff}`,
      `│  ${paths.implementation} ${t("task.show.missing")}`,
      "│  https://x.y/z",
      "│  [设计] ../设计.md 第 2 节",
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

  it("marks a missing handoff with (missing), not an existing implementation", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const c = createCard(db, root, { type: "story", title: "过期提醒推送" });
    const taskId = createTask(db, root, { cardId: c, title: "推送时间计算" }, "en");
    db.close();
    const paths = taskPaths(root, c, taskId);
    // createTask 按模板建了交接单, 删掉才是缺失
    rmSync(paths.handoff);
    writeFileSync(paths.implementation, "# implementation\n");

    const out = (await cairn(root, "task", "show", taskId)).stdout;
    expect(out).toContain(
      [
        t("task.show.section.materials"),
        `│  ${paths.handoff} ${t("task.show.missing")}`,
        `│  ${paths.implementation}`,
        "",
      ].join("\n"),
    );
  });

  it("shows the dependency chain and links", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const c = createCard(db, root, { type: "story", title: "过期提醒推送" });
    db.prepare(`UPDATE cards SET state = 'developing' WHERE id = '${c}'`).run();
    const t1 = createTask(db, root, { cardId: c, title: "推送时间计算" }, "en");
    const t2 = createTask(
      db,
      root,
      { cardId: c, title: "点开跳转到食材详情页面, 食材已经删掉时停在列表页并提示一句话" },
      "en",
    );
    db.close();
    await cairn(root, "task", "block", t2, "--by", t1);
    await cairn(root, "task", "link", t2, c);
    const out = (await cairn(root, "task", "show", t2)).stdout;
    expect(out).toContain(
      [
        t("task.show.section.dependencies"),
        `│  └─ ${t1} 推送时间计算`,
        `│     └─  ${t2} 点开跳转到食材详情页面, 食材已经删掉时停在列表页并提示一…`,
        "",
        t("task.show.section.links"),
        `│  ${c} 过期提醒推送`,
        "",
      ].join("\n"),
    );
  });

  it("marks finished nodes of the dependency tree with (Done) / (Dropped)", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const c = createCard(db, root, { type: "story", title: "过期提醒推送" });
    const up = createCard(db, root, { type: "debt", title: "菜谱列表滚动卡顿" });
    db.prepare(`UPDATE cards SET state = 'developing' WHERE id = '${c}'`).run();
    db.prepare(`UPDATE cards SET state = 'dropped' WHERE id = '${up}'`).run();
    const t9 = createTask(db, root, { cardId: c, title: "补偿曝光" }, "en");
    const t1 = createTask(db, root, { cardId: c, title: "推送时间计算" }, "en");
    const t2 = createTask(
      db,
      root,
      { cardId: c, title: "点开跳转到食材详情页面, 食材已经删掉时停在列表页并提示一句话" },
      "en",
    );
    db.close();
    // 先加依赖再改成已完成: 已完成的 Task 不能再加依赖
    await cairn(root, "task", "block", t9, "--by", up);
    await cairn(root, "task", "block", t1, "--by", t9);
    await cairn(root, "task", "block", t2, "--by", t1);
    const done = openDb(cairnPaths(root).db);
    done.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${t9}'`).run();
    done.close();
    expect((await cairn(root, "task", "show", t1)).stdout).toContain(
      [
        t("task.show.section.dependencies"),
        `│  └─ ${up} 菜谱列表滚动卡顿 (${t("card.state.dropped")})`,
        `│     └─ ${t9} 补偿曝光 (${t("task.state.done")})`,
        `│        └─  ${t1} 推送时间计算`,
        `│           └─ ${t2} 点开跳转到食材详情页面, 食材已经删掉时停在列表页并提示一…`,
        "",
      ].join("\n"),
    );
  });

  it("shows the flag as a badge after the state: Needs Review for review, Delayed for delayed", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const c = createCard(db, root, { type: "story", title: "过期提醒推送" });
    db.prepare(`UPDATE cards SET state = 'discussing' WHERE id = '${c}'`).run();
    const review = createTask(db, root, { cardId: c, title: "推送时间计算" }, "en");
    const delayed = createTask(db, root, { cardId: c, title: "点开跳转" }, "en");
    db.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${delayed}'`).run();
    addFlag(db, review, "review");
    addFlag(db, delayed, "delayed");
    db.close();
    expect((await cairn(root, "task", "show", review)).stdout.split("\n")[0]).toBe(
      `${review} 推送时间计算  ${t("task.state.todo")}   ${t("task.flag.review")}`,
    );
    expect((await cairn(root, "task", "show", delayed)).stdout.split("\n")[0]).toBe(
      `${delayed} 点开跳转  ${t("task.state.done")}   ${t("task.flag.delayed")}`,
    );
  });

  it("fails for a task that does not exist", async () => {
    expect(await cairn(fakeProject.root, "task", "show", "T9")).toEqual(
      failed(t("common.store.taskNotFound", { id: "T9" })),
    );
  });
});

describe("task ls", () => {
  let fakeProject: FakeProject;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  it("lays the tasks out one section per state without a terminal: cards as groups, -s / -a / -i filters", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL), ('V2', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    const a = createCard(db, root, { type: "story", title: "过期提醒推送" });
    const b = createCard(db, root, { type: "bug", title: "扫码识别不到" });
    db.prepare(`UPDATE cards SET state = 'developing', version = 'V1' WHERE id = '${a}'`).run();
    db.prepare(`UPDATE cards SET state = 'developing', version = 'V2' WHERE id = '${b}'`).run();
    const t1 = createTask(db, root, { cardId: a, title: "推送时间计算" }, "en");
    const t2 = createTask(db, root, { cardId: a, title: "点开跳转" }, "en");
    const t3 = createTask(db, root, { cardId: b, title: "灯光补偿" }, "en");
    const t4 = createTask(db, root, { cardId: a, title: "已经完成的" }, "en");
    db.prepare(`UPDATE tasks SET state = 'doing' WHERE id = '${t1}'`).run();
    db.prepare(`UPDATE tasks SET state = 'verifying' WHERE id = '${t3}'`).run();
    db.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${t4}'`).run();
    db.close();

    // 没有终端: 每个状态一段上下排, 段之间空一行, 空的状态写 —
    const rule = "─".repeat(80);
    const aLine = `${a} 过期提醒推送  ${t("card.type.story")}   V1`;
    const bLine = `${b} 扫码识别不到  ${t("card.type.bug")}   V2`;
    expect((await cairn(root, "task", "ls")).stdout.split("\n")).toEqual([
      t("task.state.todo"),
      rule,
      aLine,
      `│  ${t2} 点开跳转`,
      "",
      t("task.state.doing"),
      rule,
      aLine,
      `│  ${t1} 推送时间计算`,
      "",
      t("task.state.verifying"),
      rule,
      bLine,
      `│  ${t3} 灯光补偿`,
      "",
    ]);
    expect((await cairn(root, "task", "ls", "-a")).stdout.split("\n")).toEqual([
      t("task.state.todo"),
      rule,
      aLine,
      `│  ${t2} 点开跳转`,
      "",
      t("task.state.doing"),
      rule,
      aLine,
      `│  ${t1} 推送时间计算`,
      "",
      t("task.state.verifying"),
      rule,
      bLine,
      `│  ${t3} 灯光补偿`,
      "",
      t("task.state.done"),
      rule,
      aLine,
      `│  ${t4} 已经完成的`,
      "",
      t("task.state.dropped"),
      rule,
      "—",
      "",
    ]);
    expect((await cairn(root, "task", "ls", "-s", "doing")).stdout.split("\n")).toEqual([
      t("task.state.doing"),
      rule,
      aLine,
      `│  ${t1} 推送时间计算`,
      "",
    ]);
    expect((await cairn(root, "task", "ls", "-i", "v2")).stdout.split("\n")).toEqual([
      t("task.state.todo"),
      rule,
      "—",
      "",
      t("task.state.doing"),
      rule,
      "—",
      "",
      t("task.state.verifying"),
      rule,
      bLine,
      `│  ${t3} 灯光补偿`,
      "",
    ]);
    expect((await cairn(root, "task", "ls", "-s", "inbox")).status).toBe(1);
  }, 30_000);

  it("prints a hint when there are no tasks", async () => {
    expect(await cairn(fakeProject.root, "task", "ls")).toEqual(ok(`${t("task.board.empty")}\n`));
  });

  it("prints the same hint when the filter leaves no task", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const c = createCard(db, root, { type: "story", title: "过期提醒推送" });
    db.prepare(`UPDATE cards SET state = 'developing' WHERE id = '${c}'`).run();
    createTask(db, root, { cardId: c, title: "推送时间计算" }, "en");
    db.close();
    expect(await cairn(root, "task", "ls", "-s", "verifying")).toEqual(
      ok(`${t("task.board.empty")}\n`),
    );
  });

  it("-i refuses a version that does not exist", async () => {
    expect(await cairn(fakeProject.root, "task", "ls", "-i", "9.9.9")).toEqual(
      failed(t("task.versionNotFound", { version: "9.9.9" })),
    );
  });

  it("sealed tasks have finished like any other: -a and -s done / -s dropped show them without -i, plain task ls does not; -i only filters by version", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "INSERT INTO versions VALUES ('V1', '0.1.0', 'y', '2026-10-01', '', '', NULL, NULL, NULL)",
    ).run();
    const c = createCard(db, root, { type: "story", title: "已经发布的" });
    db.prepare(
      `UPDATE cards SET state = 'done', version = 'V1', locked = 1 WHERE id = '${c}'`,
    ).run();
    const taskId = createTask(db, root, { cardId: c, title: "推送时间计算" }, "en");
    const d = createTask(db, root, { cardId: c, title: "换方案了" }, "en");
    db.prepare(`UPDATE tasks SET state = 'done', locked = 1 WHERE id = '${taskId}'`).run();
    db.prepare(`UPDATE tasks SET state = 'dropped', locked = 1 WHERE id = '${d}'`).run();
    db.close();

    const rule = "─".repeat(80);
    const cardLine = `${c} 已经发布的  ${t("card.type.story")}   0.1.0`;
    const fiveSections = [
      t("task.state.todo"),
      rule,
      "—",
      "",
      t("task.state.doing"),
      rule,
      "—",
      "",
      t("task.state.verifying"),
      rule,
      "—",
      "",
      t("task.state.done"),
      rule,
      cardLine,
      `│  ${taskId} 推送时间计算`,
      "",
      t("task.state.dropped"),
      rule,
      cardLine,
      `│  ${d} 换方案了`,
      "",
    ];
    const shown = await cairn(root, "task", "ls", "-i", "0.1.0", "-a");
    expect(shown.status).toBe(0);
    expect(shown.stdout.split("\n")).toEqual(fiveSections);
    const done = (await cairn(root, "task", "ls", "-i", "0.1.0", "-s", "done")).stdout.split("\n");
    expect(done[0]).toBe(t("task.state.done"));
    expect(done[2]).toBe(cardLine);
    expect(done.slice(3)).toEqual([`│  ${taskId} 推送时间计算`, ""]);
    expect((await cairn(root, "task", "ls", "-i", "0.1.0")).stdout).toBe(
      `${t("task.board.empty")}\n`,
    );

    // 不带 -i: 封存的和别的已结束的一样, 加 -a 或 -s done / -s dropped 就显示, 版本徽章照常是版本号
    expect((await cairn(root, "task", "ls")).stdout).toBe(`${t("task.board.empty")}\n`);
    expect((await cairn(root, "task", "ls", "-a")).stdout.split("\n")).toEqual(fiveSections);
    expect((await cairn(root, "task", "ls", "-s", "done")).stdout.split("\n")).toEqual([
      t("task.state.done"),
      "─".repeat(80),
      cardLine,
      `│  ${taskId} 推送时间计算`,
      "",
    ]);
    expect((await cairn(root, "task", "ls", "-s", "dropped")).stdout.split("\n")).toEqual([
      t("task.state.dropped"),
      "─".repeat(80),
      cardLine,
      `│  ${d} 换方案了`,
      "",
    ]);
  }, 30_000);
});
