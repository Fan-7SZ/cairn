import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard, createEpic } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { openDb } from "../src/store/db/db.ts";
import { addLink } from "../src/store/db/links.ts";
import { cairnPaths, cardPaths } from "../src/store/paths.ts";
import { readCard } from "../src/store/schemas/card.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn, cairnInTty } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { insertLink } from "./utils/links.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { errorLine, failed, ok, successLine, warnLine } from "./utils/result.ts";

// cairn() 没有 TTY, 走没有交互终端那条路; 新建分组前的确认在伪终端里测

// 未分组那段前面的横线
const SEP = "-".repeat(80);

describe("box", () => {
  let fakeProject: FakeProject;
  // 依赖和关联的句子里说的是卡片
  const object = t("common.object.card");

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  function query<T>(sql: string, ...params: unknown[]): T {
    const db = openDb(cairnPaths(fakeProject.root).db);
    try {
      return db.prepare(sql).get(...params) as T;
    } finally {
      db.close();
    }
  }

  function count(table: string): number {
    const db = openDb(cairnPaths(fakeProject.root).db);
    try {
      return db.prepare(`SELECT count(*) FROM ${table}`).pluck().get() as number;
    } finally {
      db.close();
    }
  }

  describe("add", () => {
    // 不带 -t 也能建 (以前 agent 必须带 -t); cairn() 不算 agent (utils/cli.ts), 没有终端也照样建
    it("adds a card without -t even when there is no terminal", async () => {
      const { stdout, status } = await cairn(fakeProject.root, "box", "add", "给 status 加颜色");
      expect(status).toBe(0);
      expect(stdout.split("\n")[0]).toBe(successLine(t("box.added", { id: "C1" })));
      expect(query("SELECT type FROM cards WHERE id = 'C1'")).toEqual({ type: null });
      expect(readdirSync(cairnPaths(fakeProject.root).cards)).toEqual(["C1"]);
    });

    it("creates the card and prints the id and the card.json path", async () => {
      const { root } = fakeProject;
      const { stdout, status } = await cairn(root, "box", "add", "给 status 加颜色", "-t", "story");
      expect(status).toBe(0);
      expect(stdout).toBe(
        `${successLine(t("box.added", { id: "C1" }))}\n  ${cardPaths(root, "C1").json}\n`,
      );
      expect(query("SELECT type, state, epic_id FROM cards WHERE id = 'C1'")).toEqual({
        type: "story",
        state: "inbox",
        epic_id: null,
      });
      expect(readCard(cardPaths(root, "C1").json)).toEqual({ title: "给 status 加颜色" });
    });

    it("wires -b and -l after creating the card, and rolls everything back when one of them is bad", async () => {
      const { root } = fakeProject;
      await cairn(root, "box", "add", "挡路的", "-t", "bug");
      await cairn(root, "box", "add", "相关的", "-t", "bug");
      const added = await cairn(root, "box", "add", "新的", "-t", "story", "-b", "c1", "-l", "C2");
      expect(added.stdout.split("\n").slice(2)).toEqual([
        successLine(t("common.relations.blocked", { object, id: "C3", blocker: "C1" })),
        successLine(t("common.relations.linked", { object, id: "C3", target: "C2" })),
        "",
      ]);
      const bad = await cairn(root, "box", "add", "坏的", "-t", "story", "-l", "C2", "-b", "C99");
      expect(bad.stderr).toBe(`${errorLine(t("common.store.cardNotFound", { id: "C99" }))}\n`);
      expect(count("cards")).toBe(3);
      expect(existsSync(cardPaths(root, "C4").dir)).toBe(false);
      expect(query("SELECT count(*) AS n FROM links WHERE object_id = 'C4'")).toEqual({ n: 0 });
      // -l 只收编号: 网址整条拒绝, 卡片不建
      expect(
        await cairn(
          root,
          "box",
          "add",
          "带网址的",
          "-t",
          "story",
          "-l",
          "C2",
          "-l",
          "https://x.y/z",
        ),
      ).toEqual(failed(t("common.store.notCardOrTask", { reference: "https://x.y/z" })));
      expect(count("cards")).toBe(3);
      expect(existsSync(cardPaths(root, "C4").dir)).toBe(false);
      expect(query("SELECT count(*) AS n FROM links WHERE object_id = 'C4'")).toEqual({ n: 0 });
    });

    it("writes -d into card.json", async () => {
      const { root } = fakeProject;
      await cairn(root, "box", "add", "a", "-t", "bug", "-d", "有 .git/ 时也应该拒绝");
      expect(readCard(cardPaths(root, "C1").json)).toEqual({
        title: "a",
        description: "有 .git/ 时也应该拒绝",
      });
    });

    it("links to an existing epic by name or by id", async () => {
      const { root } = fakeProject;
      const db = openDb(cairnPaths(root).db);
      createEpic(db, "视图");
      db.close();
      await cairn(root, "box", "add", "a", "-t", "bug", "-e", "视图");
      await cairn(root, "box", "add", "b", "-t", "bug", "-e", "e1");
      expect(query("SELECT epic_id FROM cards WHERE id = 'C1'")).toEqual({ epic_id: "E1" });
      expect(query("SELECT epic_id FROM cards WHERE id = 'C2'")).toEqual({ epic_id: "E1" });
      expect(count("epics")).toBe(1);
    });

    it("refuses an epic name that does not exist when there is no terminal, creating neither card nor epic", async () => {
      expect(await cairn(fakeProject.root, "box", "add", "a", "-t", "story", "-e", "视图")).toEqual(
        failed(t("epic.notFound", { id: "视图" })),
      );
      expect(count("cards")).toBe(0);
      expect(count("epics")).toBe(0);
    });

    it("refuses an epic name that does not exist with --epic-desc too when there is no terminal", async () => {
      expect(
        await cairn(
          fakeProject.root,
          "box",
          "add",
          "a",
          "-t",
          "story",
          "-e",
          "视图",
          "--epic-desc",
          "d",
        ),
      ).toEqual(failed(t("epic.notFound", { id: "视图" })));
      expect(count("cards")).toBe(0);
      expect(count("epics")).toBe(0);
    });

    it("overwrites the description of an existing epic with --epic-desc", async () => {
      const { root } = fakeProject;
      const db = openDb(cairnPaths(root).db);
      createEpic(db, "视图", "旧的");
      db.close();
      await cairn(root, "box", "add", "a", "-t", "story", "-e", "E1", "--epic-desc", "新的");
      await cairn(root, "box", "add", "b", "-t", "story", "-e", "视图");
      expect(query("SELECT description FROM epics WHERE id = 'E1'")).toEqual({
        description: "新的",
      });
      expect(count("epics")).toBe(1);
    });

    it("refuses --epic-desc without -e before touching anything", async () => {
      const { stderr, status } = await cairn(
        fakeProject.root,
        "box",
        "add",
        "a",
        "-t",
        "story",
        "--epic-desc",
        "x",
      );
      expect(status).toBe(1);
      expect(stderr).toBe(`${errorLine(t("box.epicDescriptionNeedsEpic"))}\n`);
      expect(count("cards")).toBe(0);
    });

    it("refuses an epic id that does not exist and creates neither card nor epic", async () => {
      const { root } = fakeProject;
      const { stderr, status } = await cairn(root, "box", "add", "a", "-t", "story", "-e", "E9");
      expect(status).toBe(1);
      expect(stderr).toBe(`${errorLine(t("epic.notFound", { id: "E9" }))}\n`);
      expect(count("cards")).toBe(0);
      expect(count("epics")).toBe(0);
    });

    // 新建分组前先问, 只在交互终端里 (utils/pty.ts); 期望值是改成没有终端就拒绝之前实际打出的内容
    describe("new epic name in a real terminal", () => {
      let term: PtyTerminal;
      const question = t("epic.newEpicQuestion", { name: "视图" });

      beforeEach(() => {
        term = openPty(100, 24);
      });

      afterEach(() => {
        term.dispose();
      });

      it("asks first; Yes creates the epic and the card", async () => {
        const { root } = fakeProject;
        term.run(root, "box", "add", "x", "-t", "story", "-e", "视图");
        await term.waitFor(question);
        await term.press("y");
        expect(await term.exited()).toBe(0);
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          "│",
          `◇  ${question}`,
          `│  ${t("common.yes")}`,
          successLine(t("box.added", { id: "C1" })),
          `  ${cardPaths(root, "C1").json}`,
        ]);
        expect(count("epics")).toBe(1);
        expect(query("SELECT epic_id FROM cards WHERE id = 'C1'")).toEqual({ epic_id: "E1" });
      });

      it("No prints Cancelled, exits 1 and creates neither card nor epic", async () => {
        const { root } = fakeProject;
        term.run(root, "box", "add", "x", "-t", "story", "-e", "视图");
        await term.waitFor(question);
        await term.press("n");
        expect(await term.exited()).toBe(1);
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          "│",
          `◇  ${question}`,
          `│  ${t("common.no")}`,
          `└  ${t("common.prompt.cancelled")}`,
        ]);
        expect(count("cards")).toBe(0);
        expect(count("epics")).toBe(0);
      });

      it("Yes with --epic-desc writes the description into the new epic", async () => {
        const { root } = fakeProject;
        term.run(root, "box", "add", "x", "-t", "story", "-e", "视图", "--epic-desc", "d");
        await term.waitFor(question);
        await term.press("y");
        expect(await term.exited()).toBe(0);
        expect(query("SELECT id, name, description FROM epics")).toEqual({
          id: "E1",
          name: "视图",
          description: "d",
        });
        expect(query("SELECT epic_id FROM cards WHERE id = 'C1'")).toEqual({ epic_id: "E1" });
      });

      it("Yes rolls the new epic back when the card cannot be written", async () => {
        const { root } = fakeProject;
        term.run(root, "box", "add", "   ", "-t", "story", "-e", "视图");
        await term.waitFor(question);
        await term.press("y");
        expect(await term.exited()).toBe(1);
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          "│",
          `◇  ${question}`,
          `│  ${t("common.yes")}`,
          errorLine(t("common.invalidFile", { file: cardPaths(root, "C1").json })),
          `title: ${t("common.json.empty")}`,
        ]);
        expect(count("epics")).toBe(0);
        expect(count("cards")).toBe(0);
      });
    });

    it("rejects a type outside the four", async () => {
      const { stderr, status } = await cairn(fakeProject.root, "box", "add", "a", "-t", "feature");
      expect(status).toBe(1);
      expect(stderr).toContain("Allowed choices are story, bug, debt, spike");
    });

    it("fails outside a project folder before touching anything", async () => {
      const { stderr, status } = await cairn(fakeProject.base, "box", "add", "a", "-t", "bug");
      expect(status).toBe(1);
      expect(stderr).toBe(
        `${errorLine(t("common.store.notProject", { from: fakeProject.base }))}\n`,
      );
      expect(existsSync(cairnPaths(fakeProject.base).dir)).toBe(false);
    });
  });

  describe("ls", () => {
    it("prints a hint when the box is empty", async () => {
      const { stdout, status } = await cairn(fakeProject.root, "box", "ls");
      expect(status).toBe(0);
      expect(stdout).toBe(`${t("box.empty")}\n`);
    });

    it("lists inbox cards grouped by epic, ungrouped last, type translated", async () => {
      const { root } = fakeProject;
      const db = openDb(cairnPaths(root).db);
      const epicId = createEpic(db, "初始化与项目");
      createCard(db, root, { title: "给 status 加颜色" });
      createCard(db, root, { type: "bug", title: "init 在非空目录没拦住", epicId });
      createCard(db, root, { type: "debt", title: "pool ls 的表格要处理中文宽度" });
      createCard(db, root, { type: "story", title: "已经进待办池的" });
      db.prepare("UPDATE cards SET state = 'pool' WHERE id = 'C4'").run();
      db.close();

      const { stdout, status } = await cairn(root, "box", "ls");
      expect(status).toBe(0);
      expect(stdout.split("\n")).toEqual([
        ">  E1 初始化与项目",
        "",
        `│  id  type  title${" ".repeat(18)}blocked by  links`,
        "│",
        "│  C2  Bug   init 在非空目录没拦住",
        "",
        SEP,
        `id  type       title${" ".repeat(25)}blocked by  links`,
        "",
        "C1  —          给 status 加颜色",
        "C3  Tech Debt  pool ls 的表格要处理中文宽度",
        "",
      ]);
    });

    it("shows links added from either side in the last column, own ones first, empty when it has none", async () => {
      const { root } = fakeProject;
      const db = openDb(cairnPaths(root).db);
      for (const title of ["a", "b", "c", "d", "e", "f"]) {
        createCard(db, root, { type: "bug", title });
      }
      // C1 和 C2、C2 和 C3 两边各加过一次, 只列一次; C4 按加入先后不排序; C5 都是对方加的; C6 没有
      addLink(db, "C1", "C2");
      insertLink(db, "C2", "C1");
      addLink(db, "C2", "C3");
      addLink(db, "C2", "C5");
      addLink(db, "C3", "C1");
      insertLink(db, "C3", "C2");
      addLink(db, "C4", "C5");
      addLink(db, "C4", "C3");
      db.close();

      const { stdout, status } = await cairn(root, "box", "ls");
      expect(status).toBe(0);
      // 只有未分组那段
      expect(stdout.split("\n")).toEqual([
        SEP,
        "id  type  title  blocked by  links",
        "",
        "C1  Bug   a                  C2 C3",
        "C2  Bug   b                  C1 C3 +1",
        "C3  Bug   c                  C1 C2 +1",
        "C4  Bug   d                  C5 C3",
        "C5  Bug   e                  C2 C4",
        "C6  Bug   f",
        "",
      ]);
    });

    it("lists open blockers in the 依赖 column before 关联, same rule as pool ls", async () => {
      const { root } = fakeProject;
      const db = openDb(cairnPaths(root).db);
      for (const title of ["a", "b", "c", "d", "e", "f"]) {
        createCard(db, root, { type: "bug", title });
      }
      // 只有 C1、C2 留在收件箱; C3 已废弃, 不算, 它的上游 C4 也不算; C5 已完成, 不算
      db.prepare("UPDATE cards SET state = 'pool' WHERE id IN ('C4', 'C6')").run();
      db.prepare("UPDATE cards SET state = 'dropped' WHERE id = 'C3'").run();
      db.prepare("UPDATE cards SET state = 'done' WHERE id = 'C5'").run();
      addBlock(db, "C3", "C4");
      addBlock(db, "C1", "C3");
      addBlock(db, "C1", "C5");
      addBlock(db, "C1", "C6");
      addBlock(db, "C1", "C2");
      addLink(db, "C1", "C6");
      db.close();

      expect((await cairn(root, "box", "ls")).stdout.split("\n")).toEqual([
        SEP,
        "id  type  title  blocked by  links",
        "",
        "C1  Bug   a      C6 C2       C6",
        "C2  Bug   b",
        "",
      ]);
    });

    it("orders C10 after C9", async () => {
      const { root } = fakeProject;
      const db = openDb(cairnPaths(root).db);
      for (let i = 1; i <= 10; i++) {
        createCard(db, root, { type: "bug", title: `t${i}` });
      }
      db.close();
      const ids = (await cairn(root, "box", "ls")).stdout
        .split("\n")
        .slice(3, -1)
        .map((line) => line.split(/\s+/)[0]);
      expect(ids).toEqual(["C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8", "C9", "C10"]);
    });

    it("stops with the JSON error when a card.json is broken", async () => {
      const { root } = fakeProject;
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { type: "bug", title: "a" });
      db.close();
      writeFileSync(cardPaths(root, "C1").json, "{}\n");
      const { stderr, status } = await cairn(root, "box", "ls");
      expect(status).toBe(1);
      expect(stderr).toBe(
        `${errorLine(t("common.invalidFile", { file: cardPaths(root, "C1").json }))}\ntitle: ${t("common.json.required")}\n`,
      );
    });
  });

  describe("accept", () => {
    // "待你过目" 去掉了: 只移进待办池, 不打任何标记
    it("moves the cards to the pool and writes history, without any flag", async () => {
      const { root } = fakeProject;
      await cairn(root, "box", "add", "a", "-t", "bug");
      await cairn(root, "box", "add", "b", "-t", "story");
      const { stdout, status } = await cairn(root, "box", "accept", "C1", "C2");
      expect(status).toBe(0);
      expect(stdout).toBe(
        [
          t("common.resultHeading"),
          "",
          `| C1 a (${t("box.acceptResult")})`,
          `| C2 b (${t("box.acceptResult")})`,
          "",
        ].join("\n"),
      );
      expect(query("SELECT state FROM cards WHERE id = 'C1'")).toEqual({ state: "pool" });
      expect(query("SELECT state FROM cards WHERE id = 'C2'")).toEqual({ state: "pool" });
      expect(count("flags")).toBe(0);
      expect(
        query("SELECT kind, from_state, to_state FROM history WHERE object_id = 'C2'"),
      ).toEqual({ kind: "card", from_state: "inbox", to_state: "pool" });
    });

    it("refuses a card without a type and changes nothing, even for the others", async () => {
      const { root } = fakeProject;
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { title: "no type" });
      createCard(db, root, { type: "bug", title: "typed" });
      db.close();
      const { stderr, status } = await cairn(root, "box", "accept", "C2", "C1");
      expect(status).toBe(1);
      expect(stderr).toBe(`${errorLine(t("box.noType", { id: "C1" }))}\n`);
      expect(query("SELECT state FROM cards WHERE id = 'C2'")).toEqual({ state: "inbox" });
      expect(count("history")).toBe(0);
    });

    it("refuses a card that is not in the box, and an id that does not exist", async () => {
      const { root } = fakeProject;
      await cairn(root, "box", "add", "a", "-t", "bug");
      await cairn(root, "box", "accept", "C1");
      expect((await cairn(root, "box", "accept", "C1")).stderr).toBe(
        `${errorLine(t("box.notInInbox", { id: "C1" }))}\n`,
      );
      expect((await cairn(root, "box", "accept", "C9")).status).toBe(1);
    });
  });

  describe("show", () => {
    it("shows the card, and warns at the end once it has left the box", async () => {
      const { root } = fakeProject;
      await cairn(root, "box", "add", "a", "-t", "bug", "-d", "一句话");
      const before = (await cairn(root, "box", "show", "C1")).stdout;
      expect(before.split("\n").slice(0, 3)).toEqual([
        `C1 a  ${t("card.state.inbox")}`,
        `${t("card.show.fact.type")}: ${t("card.type.bug")}`,
        "一句话",
      ]);
      expect(before).not.toContain(t("common.badge.warn"));
      await cairn(root, "box", "accept", "C1");
      const after = (await cairn(root, "box", "show", "C1")).stdout;
      expect(after.split("\n")[0]).toBe(`C1 a  ${t("card.state.pool")}`);
      expect(after).toContain(`\n\n${warnLine(t("box.notInBox", { id: "C1" }))}\n`);
    });
  });

  describe("triage", () => {
    it("refuses to run without a terminal", async () => {
      const { stderr, status } = await cairn(fakeProject.root, "box", "triage");
      expect(status).toBe(1);
      expect(stderr).toBe(`${errorLine(t("box.triageNeedsTerminal"))}\n`);
    });

    it("prints the same hint as box ls when the box is empty, without opening the board", async () => {
      expect(await cairnInTty(fakeProject.root, "box", "triage")).toEqual(
        ok(`${t("box.empty")}\n`),
      );
    });
  });

  describe("lowercase ids", () => {
    it("accept takes lowercase ids and answers with uppercase ones", async () => {
      const { root } = fakeProject;
      await cairn(root, "box", "add", "a", "-t", "bug");
      await cairn(root, "box", "add", "b", "-t", "story");
      const { stdout, status } = await cairn(root, "box", "accept", "c1", "c2");
      expect(status).toBe(0);
      expect(stdout).toBe(
        [
          t("common.resultHeading"),
          "",
          `| C1 a (${t("box.acceptResult")})`,
          `| C2 b (${t("box.acceptResult")})`,
          "",
        ].join("\n"),
      );
      expect(query("SELECT state FROM cards WHERE id = 'C2'")).toEqual({ state: "pool" });
      expect((await cairn(root, "box", "accept", "c9")).stderr).toBe(
        `${errorLine(t("common.store.cardNotFound", { id: "C9" }))}\n`,
      );
    });

    it("add -b and -l with lowercase ids store and print uppercase ones", async () => {
      const { root } = fakeProject;
      await cairn(root, "box", "add", "挡路的", "-t", "bug");
      await cairn(root, "box", "add", "相关的", "-t", "bug");
      const { stdout } = await cairn(
        root,
        "box",
        "add",
        "新的",
        "-t",
        "story",
        "-b",
        "c1",
        "-l",
        "c2",
      );
      expect(stdout.split("\n").slice(2)).toEqual([
        successLine(t("common.relations.blocked", { object, id: "C3", blocker: "C1" })),
        successLine(t("common.relations.linked", { object, id: "C3", target: "C2" })),
        "",
      ]);
      expect(query("SELECT blocker_id FROM blocks WHERE blocked_id = 'C3'")).toEqual({
        blocker_id: "C1",
      });
      expect(query("SELECT target FROM links WHERE object_id = 'C3'")).toEqual({ target: "C2" });
    });
  });
});
