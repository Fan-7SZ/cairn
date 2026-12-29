import { existsSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard, createEpic, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { openDb } from "../src/store/db/db.ts";
import { addLink } from "../src/store/db/links.ts";
import { cairnPaths, cardPaths } from "../src/store/paths.ts";
import { readCard, writeCard } from "../src/store/schemas/card.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { insertLink } from "./utils/links.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { errorLine, failed, ok, successLine, warnLine } from "./utils/result.ts";

// 未分组那段前面的横线
const SEP = "-".repeat(80);

describe("pool show", () => {
  let fakeProject: FakeProject;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  it("shows title with the state badge, facts, description, docs, acceptance and history", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const epic = createEpic(db, "食材库");
    createCard(db, root, {
      type: "story",
      title: "过期提醒推送",
      epicId: epic,
      description: "到期前一天推一条",
    });
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL)",
    ).run();
    db.prepare("UPDATE cards SET state = 'developing', version = 'V1' WHERE id = 'C1'").run();
    db.prepare(
      "INSERT INTO history (kind, object_id, from_state, to_state, message, at) VALUES ('card', 'C1', 'discussing', 'developing', NULL, '2026-10-13T08:20:00.000Z')",
    ).run();
    db.close();
    const paths = cardPaths(root, "C1");
    writeCard(paths.json, {
      title: "过期提醒推送",
      description: "到期前一天推一条",
      materials: [
        { source: "https://example.com/design" },
        { source: join(paths.dir, "梳理.md"), tag: "梳理" },
        { source: "没有的.md" },
      ],
      acceptance: ["到期前一天 20:00 推送", { tag: "截图", text: "验收/截图.md" }],
    });

    const { stdout, status } = await cairn(root, "pool", "show", "C1");
    expect(status).toBe(0);
    expect(stdout.split("\n")).toEqual([
      `C1 过期提醒推送  ${t("card.state.developing")}`,
      [
        `${t("card.show.fact.type")}: ${t("card.type.story")}`,
        `${t("card.show.fact.version")}: V1`,
        `${t("card.show.fact.epic")}: E1 食材库`,
      ].join(" | "),
      "到期前一天推一条",
      "",
      t("card.show.section.materials"),
      "│  https://example.com/design",
      `│  [梳理] ${join(paths.dir, "梳理.md")}`,
      "│  没有的.md", // 原样, 相对路径不换算
      "",
      t("card.show.section.acceptance"),
      "│  1. 到期前一天 20:00 推送",
      "│  2. [截图] 验收/截图.md",
      "",
      t("card.show.section.history"),
      expect.stringMatching(
        new RegExp(
          `^│ {2}\\d{4}-\\d{2}-\\d{2} \\d{2}:\\d{2} {2}${t("card.state.discussing")} → ${t("card.state.developing")}$`,
        ),
      ),
      "",
      paths.json,
      "",
    ]);
    expect(stdout).not.toContain(t("common.badge.warn"));
  });

  it("lists tasks with their state, the dependency chain as a tree, and links", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const c = createCard(db, root, { type: "story", title: "过期提醒推送" });
    const up = createCard(db, root, {
      type: "debt",
      title: "菜谱列表滚动卡顿, 滑起来一顿一顿的, 往下拉到底再往上划就卡住",
    });
    const down = createCard(db, root, { type: "bug", title: "扫码录入时条形码识别不到" });
    db.prepare(`UPDATE cards SET state = 'developing' WHERE id = '${c}'`).run();
    const t1 = createTask(db, root, { cardId: c, title: "推送时间计算" }, "en");
    const t2 = createTask(db, root, { cardId: c, title: "点开跳转" }, "en");
    db.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${t1}'`).run();
    db.close();
    await cairn(root, "card", "block", c, "--by", up);
    await cairn(root, "card", "block", down, "--by", c);
    await cairn(root, "card", "link", c, t2);
    await cairn(root, "card", "link", c, down);
    const lines = (await cairn(root, "pool", "show", c)).stdout.split("\n");
    expect(lines.slice(3, 16)).toEqual([
      t("card.show.section.tasks"),
      `│  ${t1} 推送时间计算 (${t("task.state.done")})`,
      `│  ${t2} 点开跳转 (${t("task.state.todo")})`,
      "",
      t("card.show.section.dependencies"),
      `│  └─ ${up} 菜谱列表滚动卡顿, 滑起来一顿一顿的, 往下拉到底再往上划…`, // 标题最多 30 个字符
      `│     └─  ${c} 过期提醒推送`, // 当前卡反色, 剥掉颜色后只剩左边的空格 (行尾的被 Ink 删掉)
      `│        └─ ${down} 扫码录入时条形码识别不到`,
      "",
      t("card.show.section.links"),
      `│  ${t2} 点开跳转`,
      `│  ${down} 扫码录入时条形码识别不到`,
      "",
    ]);
  }, 30_000);

  it("card show marks finished nodes of the tree with (Done) / (Dropped), but not the card itself", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const top = createCard(db, root, { type: "story", title: "食材录入" });
    const up = createCard(db, root, {
      type: "debt",
      title: "菜谱列表滚动卡顿, 滑起来一顿一顿的, 往下拉到底再往上划就卡住",
    });
    const c = createCard(db, root, { type: "story", title: "过期提醒推送" });
    const down = createCard(db, root, { type: "story", title: "想要一个购物清单" });
    const taskId = createTask(db, root, { cardId: top, title: "补偿曝光" }, "en");
    db.prepare(`UPDATE cards SET state = 'pool' WHERE id IN ('${top}', '${down}')`).run();
    db.prepare(`UPDATE cards SET state = 'dropped' WHERE id IN ('${up}', '${c}')`).run();
    db.prepare(`UPDATE tasks SET state = 'done' WHERE id = '${taskId}'`).run();
    addBlock(db, up, top);
    addBlock(db, c, up);
    addBlock(db, c, taskId);
    addBlock(db, down, c);
    db.close();
    const out = (await cairn(root, "card", "show", c)).stdout;
    expect(out).toContain(
      [
        t("card.show.section.dependencies"),
        `│  ├─ ${top} 食材录入`, // 没结束: 照旧
        `│  │  └─ ${up} 菜谱列表滚动卡顿, 滑起来一顿一顿的, 往下拉到底再往上划… (${t("card.state.dropped")})`, // 后缀不算进 30 个字符
        `│  │     └─  ${c} 过期提醒推送`, // 自己已废弃也不加后缀
        `│  │        └─ ${down} 想要一个购物清单`,
        `│  └─ ${taskId} 补偿曝光 (${t("task.state.done")})`,
        `│     └─  ${c} 过期提醒推送`,
        "",
      ].join("\n"),
    );
  });

  it("warns at the end when the card is still in the box", async () => {
    const { root } = fakeProject;
    await cairn(root, "box", "add", "a", "-t", "bug");
    const { stdout } = await cairn(root, "pool", "show", "C1");
    expect(stdout.split("\n")[0]).toBe(`C1 a  ${t("card.state.inbox")}`);
    expect(stdout).toContain(`\n\n${warnLine(t("pool.stillInBox", { id: "C1" }))}\n`);
  });

  it("fails for an id that does not exist", async () => {
    expect((await cairn(fakeProject.root, "pool", "show", "C9")).status).toBe(1);
  });
});

describe("pool add", () => {
  let fakeProject: FakeProject;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  // cairn() 不算 agent (utils/cli.ts); 给全了标题和 -t, 没有终端也能加; agent 跑 deny 档被拒在 permissions-check.test.ts
  it("adds straight into the pool without a terminal when the title and -t are given", async () => {
    const { stdout, status } = await cairn(fakeProject.root, "pool", "add", "a", "-t", "story");
    expect(status).toBe(0);
    expect(stdout.split("\n")[0]).toBe(successLine(t("pool.added", { id: "C1" })));
    const db = openDb(cairnPaths(fakeProject.root).db);
    expect(db.prepare("SELECT state FROM cards WHERE id = 'C1'").pluck().get()).toBe("pool");
    db.close();
  });

  it("wires -b and -l after creating the card and prints one line for each", async () => {
    const { root } = fakeProject;
    const object = t("common.object.card");
    await cairn(root, "pool", "add", "挡路的", "-t", "bug");
    await cairn(root, "pool", "add", "相关的", "-t", "bug");
    expect(await cairn(root, "pool", "add", "新的", "-t", "story", "-b", "C1", "-l", "C2")).toEqual(
      ok(
        [
          successLine(t("pool.added", { id: "C3" })),
          `  ${cardPaths(root, "C3").json}`,
          successLine(t("common.relations.blocked", { object, id: "C3", blocker: "C1" })),
          successLine(t("common.relations.linked", { object, id: "C3", target: "C2" })),
          "",
        ].join("\n"),
      ),
    );
    const db = openDb(cairnPaths(root).db);
    expect(db.prepare("SELECT blocked_id, blocker_id FROM blocks").all()).toEqual([
      { blocked_id: "C3", blocker_id: "C1" },
    ]);
    expect(db.prepare("SELECT object_id, target FROM links").all()).toEqual([
      { object_id: "C3", target: "C2" },
    ]);
    db.close();
  });

  it("refuses an epic name that does not exist without a terminal, creating neither card nor epic", async () => {
    const { root } = fakeProject;
    expect(await cairn(root, "pool", "add", "a", "-t", "story", "-e", "视图")).toEqual(
      failed(t("epic.notFound", { id: "视图" })),
    );
    const db = openDb(cairnPaths(root).db);
    expect(db.prepare("SELECT count(*) FROM cards").pluck().get()).toBe(0);
    expect(db.prepare("SELECT count(*) FROM epics").pluck().get()).toBe(0);
    db.close();
  });

  it("refuses --epic-desc without -e, creating neither card nor epic", async () => {
    const { root } = fakeProject;
    expect(await cairn(root, "pool", "add", "x", "-t", "bug", "--epic-desc", "y")).toEqual(
      failed(t("pool.epicDescriptionNeedsEpic")),
    );
    const db = openDb(cairnPaths(root).db);
    expect(db.prepare("SELECT count(*) FROM cards").pluck().get()).toBe(0);
    expect(db.prepare("SELECT count(*) FROM epics").pluck().get()).toBe(0);
    db.close();
  });

  it("refuses a URL in -l, creating no card", async () => {
    const { root } = fakeProject;
    await cairn(root, "pool", "add", "a", "-t", "story");
    expect(
      await cairn(root, "pool", "add", "b", "-t", "story", "-l", "C1", "-l", "https://x.y/z"),
    ).toEqual(failed(t("common.store.notCardOrTask", { reference: "https://x.y/z" })));
    expect(existsSync(cardPaths(root, "C2").dir)).toBe(false);
    const db = openDb(cairnPaths(root).db);
    expect(db.prepare("SELECT count(*) FROM cards").pluck().get()).toBe(1);
    expect(db.prepare("SELECT count(*) FROM links").pluck().get()).toBe(0);
    db.close();
  });

  it("refuses without a terminal when it would have to ask for the title or type", async () => {
    const { stderr, status } = await cairn(fakeProject.root, "pool", "add");
    expect(status).toBe(1);
    expect(stderr).toBe(`${errorLine(t("pool.addNeedsTerminal"))}\n`);
    expect((await cairn(fakeProject.root, "pool", "add", "a")).stderr).toBe(
      `${errorLine(t("pool.addNeedsTerminal"))}\n`,
    );
  });

  describe("in a real terminal", () => {
    let term: PtyTerminal;

    beforeEach(() => {
      term = openPty(100, 24);
    });

    afterEach(() => {
      term.dispose();
    });

    it("asks for the title, insisting on one, then the type, and adds the card into the pool", async () => {
      const { root } = fakeProject;
      term.run(root, "pool", "add");
      await term.waitFor(t("pool.titleQuestion"));
      await term.press("\r");
      await term.waitFor(t("common.prompt.required"));
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `▲  ${t("pool.titleQuestion")}`,
        "│  _", // clack 在空输入框的光标处画的隐藏字符
        `└  ${t("common.prompt.required")}`,
      ]);
      await term.press("扫码没反应");
      await term.press("\r");
      await term.waitFor(t("card.typeQuestion"));
      await term.press("\x1b[B"); // story → bug
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      const { json } = cardPaths(root, "C1");
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("pool.titleQuestion")}`,
        "│  扫码没反应",
        "│",
        `◇  ${t("card.typeQuestion")}`,
        `│  ${t("card.type.bug")}`,
        successLine(t("pool.added", { id: "C1" })),
        `  ${json}`,
      ]);
      expect(readCard(json)).toEqual({ title: "扫码没反应" });
      const db = openDb(cairnPaths(root).db);
      expect(db.prepare("SELECT id, type, state FROM cards").all()).toEqual([
        { id: "C1", type: "bug", state: "pool" },
      ]);
      db.close();
    });
  });
});

describe("pool ls", () => {
  let fakeProject: FakeProject;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  /** 搭一个有分组、有各种状态的待办池; 返回每张卡的编号方便断言 */
  function seed() {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const e1 = createEpic(db, "食材库", "冰箱里有什么: 录入、过期提醒、扫码");
    const e2 = createEpic(db, "推荐");
    const set = (id: string, sql: string) =>
      db.prepare(`UPDATE cards SET ${sql} WHERE id = '${id}'`).run();
    db.prepare(
      "INSERT INTO versions VALUES ('V1', NULL, 'y', NULL, '', '', NULL, NULL, NULL), ('V2', '0.2.0', 'y', '2026-10-01', '', '', NULL, NULL, NULL)",
    ).run();

    createCard(db, root, { type: "story", title: "过期提醒推送", epicId: e1 }); // C1
    set("C1", "state = 'developing', version = 'V1'");
    createCard(db, root, { type: "bug", title: "扫码识别不到", epicId: e1 }); // C2
    set("C2", "state = 'pool'");
    createCard(db, root, { type: "debt", title: "列表滚动卡顿", epicId: e2 }); // C3
    set("C3", "state = 'done', version = 'V1'");
    createCard(db, root, { type: "spike", title: "要不要做会员", epicId: e2 }); // C4
    set("C4", "state = 'done', product_bound = 1, locked = 1");
    createCard(db, root, { type: "story", title: "首页按餐次分组" }); // C5 未分组
    set("C5", "state = 'refining'");
    createCard(db, root, { type: "story", title: "已经发布的", epicId: e1 }); // C6 随 0.2.0 发布封存: 已结束, 加 -a 才显示
    set("C6", "state = 'done', version = 'V2', locked = 1");
    createCard(db, root, { title: "还在收件箱" }); // C7 inbox
    createCard(db, root, { type: "story", title: "agent 代收的", epicId: e2 }); // C8
    set("C8", "state = 'pool'");
    // 关联: C1 超过两个编号, C5、C8 正好两个, C1 和 C8 两边各加过一次; C2、C3 都是对方加的
    addLink(db, "C1", "C2");
    addLink(db, "C1", "C5");
    addLink(db, "C1", "C8");
    insertLink(db, "C8", "C1");
    addLink(db, "C8", "C3");
    addLink(db, "C5", "C3");
    db.close();
  }

  it("prints a hint when the pool is empty", async () => {
    const { stdout, status } = await cairn(fakeProject.root, "pool", "ls");
    expect(status).toBe(0);
    expect(stdout).toBe(`${t("pool.empty")}\n`);
  });

  it("groups by epic with progress, ungrouped last, open states only", async () => {
    seed();
    const { stdout, status } = await cairn(fakeProject.root, "pool", "ls");
    expect(status).toBe(0);
    expect(stdout.split("\n")).toEqual([
      ">  E1 食材库",
      "   冰箱里有什么: 录入、过期提醒、扫码",
      "",
      "│  id  type   title         state         version  blocked by  links",
      "│",
      "│  C2  Bug    扫码识别不到   In Pool                           C1",
      "│  C1  Story  过期提醒推送   Developing   V1                   C2 C5 +1",
      "",
      ">  E2 推荐",
      "",
      "│  id  type   title         state      version  blocked by  links",
      "│",
      "│  C8  Story  agent 代收的   In Pool                        C1 C3",
      "",
      SEP,
      "id  type   title           state       version  blocked by  links",
      "",
      "C5  Story  首页按餐次分组   Refining                        C3 C1",
      "",
    ]);
  });

  // 谁在核的标签跟在状态后面; 两种语言的整张表在 card-text.test.ts
  it("puts who is checking a validating card after its state, in epic groups too", async () => {
    seed();
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    db.prepare(
      "UPDATE cards SET state = 'validating', assignee = 'user', version = 'V1' WHERE id = 'C1'",
    ).run();
    db.prepare("UPDATE cards SET state = 'validating' WHERE id = 'C5'").run();
    db.close();
    const { stdout } = await cairn(root, "pool", "ls", "-s", "validating");
    expect(stdout.split("\n")).toEqual([
      ">  E1 食材库",
      "   冰箱里有什么: 录入、过期提醒、扫码",
      "",
      "│  id  type   title         state                               version  blocked by  links",
      "│",
      "│  C1  Story  过期提醒推送   Validating   Needs Manual Action   V1                   C2 C5 +1",
      "",
      SEP,
      "id  type   title           state         version  blocked by  links",
      "",
      "C5  Story  首页按餐次分组   Validating                        C3 C1",
      "",
    ]);
  });

  // 标成 user 的按核对的结果换标签
  it("names what the check found on a validating card waiting for the user", async () => {
    seed();
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const mark = db.prepare(
      "UPDATE cards SET state = 'validating', assignee = 'user', check_result = ? WHERE id = ?",
    );
    mark.run("passed", "C1");
    mark.run("failed", "C5");
    db.close();
    const { stdout } = await cairn(root, "pool", "ls", "-s", "validating");
    expect(stdout.split("\n").filter((line) => /C[15] {2}Story/.test(line))).toEqual([
      "│  C1  Story  过期提醒推送   Validating   Checks Passed   V1                   C2 C5 +1",
      "C5  Story  首页按餐次分组   Validating   Checks Failed                        C3 C1",
    ]);
  });

  it("shows the 关联 of a card that is only linked by others", async () => {
    seed();
    const lines = (await cairn(fakeProject.root, "pool", "ls")).stdout.split("\n");
    expect(lines.filter((l) => l.startsWith("│  C2 "))).toEqual([
      "│  C2  Bug    扫码识别不到   In Pool                           C1",
    ]);
  });

  it("-s keeps the 关联 column", async () => {
    seed();
    const lines = (await cairn(fakeProject.root, "pool", "ls", "-s", "pool")).stdout.split("\n");
    expect(lines.filter((l) => l.startsWith("│  C8 "))).toEqual([
      "│  C8  Story  agent 代收的   In Pool                        C1 C3",
    ]);
  });

  it("lists open blockers in the 依赖 column before 关联: a dropped one and its upstream left out, at most two plus +N, empty when none", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    for (const title of ["a", "b", "c", "d", "e", "f", "g", "h"]) {
      createCard(db, root, { type: "bug", title });
    }
    db.prepare("UPDATE cards SET state = 'pool'").run();
    db.prepare("UPDATE cards SET state = 'dropped' WHERE id = 'C2'").run();
    db.prepare("UPDATE cards SET state = 'done' WHERE id IN ('C6', 'C7')").run();
    const taskId = createTask(db, root, { cardId: "C3", title: "t" }, "en");
    // C1 被 C2 (已废弃, 它的上游 C3 也不算)、C4、C5、C6 (已完成, 不算)、C8 挡: C4 C5 +1
    addBlock(db, "C2", "C3");
    addBlock(db, "C1", "C2");
    addBlock(db, "C1", "C4");
    addBlock(db, "C1", "C5");
    addBlock(db, "C1", "C6");
    addBlock(db, "C1", "C8");
    // C4 被一个 Task 挡; 已完成的 C7 被 C5 挡, -a 里同一条规则
    addBlock(db, "C4", taskId);
    addBlock(db, "C7", "C5");
    addLink(db, "C1", "C5");
    db.close();

    expect((await cairn(root, "pool", "ls")).stdout.split("\n")).toEqual([
      SEP,
      "id  type  title  state      version  blocked by  links",
      "",
      "C1  Bug   a       In Pool            C4 C5 +1    C5",
      "C3  Bug   c       In Pool",
      "C4  Bug   d       In Pool            T1",
      "C5  Bug   e       In Pool                        C1",
      "C8  Bug   h       In Pool",
      "",
    ]);
    expect(
      (await cairn(root, "pool", "ls", "-a")).stdout.split("\n").filter((l) => /^C[267] /.test(l)),
    ).toEqual([
      "C6  Bug   f       Done",
      "C7  Bug   g       Done               C5",
      "C2  Bug   b       Dropped            C3",
    ]);
  });

  it("-a adds every finished card: a released one with its version, a sealed product-bound spike with product; the inbox stays out", async () => {
    seed();
    const { stdout, status } = await cairn(fakeProject.root, "pool", "ls", "-a");
    expect(status).toBe(0);
    expect(stdout.split("\n")).toEqual([
      ">  E1 食材库",
      "   冰箱里有什么: 录入、过期提醒、扫码",
      "",
      "│  id  type   title         state         version  blocked by  links",
      "│",
      "│  C2  Bug    扫码识别不到   In Pool                           C1",
      "│  C1  Story  过期提醒推送   Developing   V1                   C2 C5 +1",
      "│  C6  Story  已经发布的     Done         0.2.0",
      "",
      ">  E2 推荐",
      "",
      "│  id  type       title         state      version  blocked by  links",
      "│",
      "│  C8  Story      agent 代收的   In Pool                        C1 C3",
      "│  C3  Tech Debt  列表滚动卡顿   Done      V1                   C8 C5",
      "│  C4  Spike      要不要做会员   Done      product",
      "",
      SEP,
      "id  type   title           state       version  blocked by  links",
      "",
      "C5  Story  首页按餐次分组   Refining                        C3 C1",
      "",
    ]);
  });

  it("-a with -t / -e, -s done and -s dropped list released cards with their version; a sealed product-bound spike only with -a", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const e1 = createEpic(db, "食材库");
    const set = (id: string, sql: string) =>
      db.prepare(`UPDATE cards SET ${sql} WHERE id = '${id}'`).run();
    db.prepare(
      "INSERT INTO versions VALUES ('V1', '0.1.0', 'y', '2026-10-01', '', '', NULL, NULL, NULL)",
    ).run();
    createCard(db, root, { type: "story", title: "过期提醒推送", epicId: e1 }); // C1 随 0.1.0 发布封存, 完成
    set("C1", "state = 'done', version = 'V1', locked = 1");
    createCard(db, root, { type: "bug", title: "扫码识别不到", epicId: e1 }); // C2 随 0.1.0 发布封存, 废弃
    set("C2", "state = 'dropped', version = 'V1', locked = 1");
    createCard(db, root, { type: "spike", title: "要不要做会员" }); // C3 绑定产品层, 废弃时封存
    set("C3", "state = 'dropped', product_bound = 1, locked = 1");
    createCard(db, root, { type: "story", title: "首页按餐次分组" }); // C4 没结束
    set("C4", "state = 'pool'");
    db.close();
    const lines = async (...args: string[]) =>
      (await cairn(root, "pool", "ls", ...args)).stdout.split("\n");

    expect(await lines()).toEqual([
      SEP,
      "id  type   title           state      version  blocked by  links",
      "",
      "C4  Story  首页按餐次分组   In Pool",
      "",
    ]);
    expect(await lines("-a", "-t", "bug")).toEqual([
      ">  E1 食材库",
      "",
      "│  id  type  title         state      version  blocked by  links",
      "│",
      "│  C2  Bug   扫码识别不到   Dropped   0.1.0",
      "",
    ]);
    expect(await lines("-a", "-e", "食材库")).toEqual([
      ">  E1 食材库",
      "",
      "│  id  type   title         state      version  blocked by  links",
      "│",
      "│  C1  Story  过期提醒推送   Done      0.1.0",
      "│  C2  Bug    扫码识别不到   Dropped   0.1.0",
      "",
    ]);
    expect(await lines("-s", "done")).toEqual([
      ">  E1 食材库",
      "",
      "│  id  type   title         state   version  blocked by  links",
      "│",
      "│  C1  Story  过期提醒推送   Done   0.1.0",
      "",
    ]);
    expect(await lines("-s", "dropped")).toEqual([
      ">  E1 食材库",
      "",
      "│  id  type  title         state      version  blocked by  links",
      "│",
      "│  C2  Bug   扫码识别不到   Dropped   0.1.0",
      "",
      SEP,
      "id  type   title         state      version  blocked by  links",
      "",
      "C3  Spike  要不要做会员   Dropped   product",
      "",
    ]);
    expect(await lines("-a", "-t", "spike")).toEqual([
      SEP,
      "id  type   title         state      version  blocked by  links",
      "",
      "C3  Spike  要不要做会员   Dropped   product",
      "",
    ]);
  }, 30_000); // 跑六次命令

  it("ls --help no longer says released cards only show with -i", async () => {
    const { stdout, status } = await cairn(fakeProject.root, "pool", "ls", "--help");
    expect(status).toBe(0);
    // -t、-s 的说明被 commander 按 80 列折成两行以上, 整条写死
    expect(stdout.split("\n")).toEqual([
      "Usage: cairn pool ls [options]",
      "",
      t("pool.help.list"),
      "",
      "Options:",
      '  -t, --type <type>    filter by card type (choices: "story", "bug", "debt",',
      '                       "spike")',
      `  -e, --epic <epic>    ${t("pool.help.filterEpic")}`,
      '  -s, --state <state>  filter by state (choices: "pool", "refining", "ready",',
      '                       "exploring", "discussing", "developing", "validating",',
      '                       "done", "dropped")',
      `  -i, --in <version>   ${t("pool.help.filterVersion")}`,
      `  -a, --all            ${t("pool.help.all")}`,
      "  -h, --help           display help for command",
      "",
    ]);
  });

  it("-t spike only filters: same table as without -t, empty groups left out", async () => {
    seed();
    const { stdout, status } = await cairn(fakeProject.root, "pool", "ls", "-t", "spike", "-a");
    expect(status).toBe(0);
    expect(stdout.split("\n")).toEqual([
      ">  E2 推荐",
      "",
      "│  id  type   title         state   version  blocked by  links",
      "│",
      "│  C4  Spike  要不要做会员   Done   product",
      "",
    ]);
  });

  it("filters by type, state, version and epic (name or id); unknown epic is refused", async () => {
    seed();
    const ids = async (...args: string[]) =>
      (await cairn(fakeProject.root, "pool", "ls", ...args)).stdout
        .split("\n")
        .map((l) => l.replace(/^│ {2}/, ""))
        .filter((l) => /^C\d+ /.test(l))
        .map((l) => l.split(/\s+/)[0]);
    expect(await ids("-t", "story")).toEqual(["C1", "C8", "C5"]);
    expect(await ids("-s", "done")).toEqual(["C6", "C3", "C4"]); // C6 随 0.2.0 发布封存, 照常列出
    expect(await ids("-i", "v1")).toEqual(["C1"]);
    expect(await ids("-e", "食材库")).toEqual(["C2", "C1"]);
    expect(await ids("-e", "e2")).toEqual(["C8"]);
    const { stderr, status } = await cairn(fakeProject.root, "pool", "ls", "-e", "没有的");
    expect(status).toBe(1);
    expect(stderr).toBe(`${errorLine(t("epic.notFound", { id: "没有的" }))}\n`);
  }, 20_000); // 跑六次命令

  it("prints the same hint when the filter leaves no card", async () => {
    seed();
    const { stdout, status } = await cairn(fakeProject.root, "pool", "ls", "-s", "validating");
    expect(status).toBe(0);
    expect(stdout).toBe(`${t("pool.empty")}\n`);
  });

  it("-i refuses a version that does not exist", async () => {
    seed();
    const { stdout, stderr, status } = await cairn(fakeProject.root, "pool", "ls", "-i", "v9");
    expect(status).toBe(1);
    expect(stderr).toBe(`${errorLine(t("pool.versionNotFound", { version: "V9" }))}\n`);
    expect(stdout).toBe("");
  });

  it("-i a released version only filters by version: its cards have all finished, so -a lists them and without -a it prints the empty hint", async () => {
    seed();
    const { stdout, status } = await cairn(fakeProject.root, "pool", "ls", "-i", "0.2.0", "-a");
    expect(status).toBe(0);
    expect(stdout.split("\n")).toEqual([
      ">  E1 食材库",
      "   冰箱里有什么: 录入、过期提醒、扫码",
      "",
      "│  id  type   title       state   version  blocked by  links",
      "│",
      "│  C6  Story  已经发布的   Done   0.2.0",
      "",
    ]);
    expect((await cairn(fakeProject.root, "pool", "ls", "-i", "0.2.0")).stdout).toBe(
      `${t("pool.empty")}\n`,
    );
    // 已发布的写编号也认, 显示照旧写版本号
    expect((await cairn(fakeProject.root, "pool", "ls", "-i", "V2", "-a")).stdout).toBe(stdout);
  });
});
