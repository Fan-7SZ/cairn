import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNewVersion } from "../src/services/versions.ts";
import { nextCheckRecord } from "../src/store/check-records.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { releaseVersion } from "../src/store/db/versions.ts";
import {
  cairnDataPaths,
  cairnPaths,
  cardPaths,
  taskPaths,
  versionPaths,
} from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import {
  cairn,
  cairnInHome,
  cairnInSubprocess,
  cairnWithEnv,
  cairnWithInput,
} from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { failed, success } from "./utils/result.ts";

// set 命令: card set、task set、project set 改单值字段, version set 加 -g; 用真命令跑, 比完整输出

describe("set commands", () => {
  let fakeProject: FakeProject;
  let root: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "y", "首版");
    createNewVersion({ db, root, home: fakeProject.base }, "y", "食材过期提醒");
    createCard(db, root, { type: "story", title: "过期提醒推送", description: "原描述" });
    createTask(db, root, { cardId: "C1", title: "推送时间计算", description: "原描述" }, "en");
    releaseVersion(db, "V1", "0.1.0");
    db.close();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  const cardFile = () => cardPaths(root, "C1").json;
  const taskFile = () => taskPaths(root, "C1", "T1").json;
  const projectFile = () => cairnPaths(root).project;
  const versionFile = (number: string) => versionPaths(root, number).json;
  const json = (file: string) => JSON.parse(readFileSync(file, "utf8"));

  function sql(statement: string): void {
    const db = openDb(cairnPaths(root).db);
    db.prepare(statement).run();
    db.close();
  }

  describe.each([
    {
      name: "card",
      words: ["card", "set", "C1"],
      subject: t("card.subject", { id: "C1" }),
      needsChange: t("card.setNeedsChange"),
      emptyTitle: t("card.emptyTitle"),
      file: cardFile,
      fixed: { title: "过期提醒推送", description: "原描述" },
    },
    {
      name: "task",
      words: ["task", "set", "T1"],
      subject: t("task.subject", { id: "T1" }),
      needsChange: t("task.setNeedsChange"),
      emptyTitle: t("task.emptyTitle"),
      file: taskFile,
      fixed: { title: "推送时间计算", description: "原描述" },
    },
  ])("$name set", ({ words, subject, needsChange, emptyTitle, file, fixed }) => {
    const run = (...rest: string[]) => cairn(root, ...words, ...rest);

    it("changes the title and the description, and says so", async () => {
      expect(await run("-n", "新标题", "-d", "新描述")).toEqual(
        success(t("common.updated", { subject, changes: "title → 新标题, description → 新描述" })),
      );
      expect(json(file())).toEqual({ title: "新标题", description: "新描述" });
    });

    it("lists only the fields it was given", async () => {
      expect(await run("-n", "新标题")).toEqual(
        success(t("common.updated", { subject, changes: "title → 新标题" })),
      );
      expect(json(file())).toEqual({ ...fixed, title: "新标题" });
      expect(await run("--desc", "新描述")).toEqual(
        success(t("common.updated", { subject, changes: "description → 新描述" })),
      );
      expect(json(file())).toEqual({ title: "新标题", description: "新描述" });
    });

    it("keeps the other fields", async () => {
      const seeded = {
        ...json(file()),
        materials: [{ source: "a" }, { source: "b", tag: "设计" }],
      };
      writeFileSync(file(), `${JSON.stringify(seeded)}\n`);
      await run("-n", "新标题");
      expect(json(file())).toEqual({ ...seeded, title: "新标题" });
    });

    it("shows the title with the surrounding blanks removed", async () => {
      expect(await run("-n", "  新标题  ")).toEqual(
        success(t("common.updated", { subject, changes: "title → 新标题" })),
      );
      expect(json(file()).title).toBe("新标题");
    });

    it.each([
      { label: "empty", value: "" },
      { label: "blank", value: "   " },
    ])("drops the description key on an $label -d", async ({ value }) => {
      expect(await run("-d", value)).toEqual(
        success(t("common.updated", { subject, changes: "description →" })),
      );
      expect(json(file())).toEqual({ title: fixed.title });
      expect(Object.keys(json(file()))).toEqual(["title"]);
    });

    it("keeps -d as written", async () => {
      await run("-d", "  有空白  ");
      expect(json(file()).description).toBe("  有空白  ");
    });

    it("refuses no option at all, before opening the project", async () => {
      expect(await run()).toEqual(failed(needsChange));
      expect(await cairn(fakeProject.base, ...words)).toEqual(failed(needsChange));
    });

    it.each(["", "   "])("refuses the title %j, changes nothing", async (value) => {
      const before = readFileSync(file(), "utf8");
      expect(await run("-n", value)).toEqual(failed(emptyTitle));
      expect(await run("-n", value, "-d", "新描述")).toEqual(failed(emptyTitle));
      expect(await cairn(fakeProject.base, ...words, "-n", value)).toEqual(failed(emptyTitle));
      expect(readFileSync(file(), "utf8")).toBe(before);
    });
  });

  it("normalizes a lowercase id in the output", async () => {
    expect(await cairn(root, "card", "set", "c1", "-n", "x")).toEqual(
      success(
        t("common.updated", { subject: t("card.subject", { id: "C1" }), changes: "title → x" }),
      ),
    );
    expect(await cairn(root, "task", "set", "t1", "-n", "x")).toEqual(
      success(
        t("common.updated", { subject: t("task.subject", { id: "T1" }), changes: "title → x" }),
      ),
    );
  });

  it("refuses an id that does not exist", async () => {
    expect(await cairn(root, "card", "set", "C9", "-n", "x")).toEqual(
      failed(t("common.store.cardNotFound", { id: "C9" })),
    );
    expect(await cairn(root, "task", "set", "T9", "-n", "x")).toEqual(
      failed(t("common.store.taskNotFound", { id: "T9" })),
    );
  });

  it("refuses a locked card and leaves card.json alone", async () => {
    sql("UPDATE cards SET locked = 1 WHERE id = 'C1'");
    const before = readFileSync(cardFile(), "utf8");
    const refused = failed(t("card.locked", { id: "C1" }));
    expect(await cairn(root, "card", "set", "c1", "-n", "x")).toEqual(refused);
    expect(await cairn(root, "card", "set", "C1", "-d", "")).toEqual(refused);
    expect(readFileSync(cardFile(), "utf8")).toBe(before);
  });

  it("refuses a locked task and leaves task.json alone", async () => {
    sql("UPDATE tasks SET locked = 1 WHERE id = 'T1'");
    const before = readFileSync(taskFile(), "utf8");
    const refused = failed(t("task.locked", { id: "T1" }));
    expect(await cairn(root, "task", "set", "t1", "-n", "x")).toEqual(refused);
    expect(await cairn(root, "task", "set", "T1", "-d", "")).toEqual(refused);
    expect(readFileSync(taskFile(), "utf8")).toBe(before);
  });

  // 已结束 (完成或废弃) 没封存的也拒绝, 看对象自己的状态
  it.each(["done", "dropped"])(
    "refuses a %s card and task, leaving the json alone",
    async (state) => {
      sql(`UPDATE cards SET state = '${state}' WHERE id = 'C1'`);
      sql(`UPDATE tasks SET state = '${state}' WHERE id = 'T1'`);
      const cardBefore = readFileSync(cardFile(), "utf8");
      const taskBefore = readFileSync(taskFile(), "utf8");
      const card = failed(
        t("common.refusal.onlyMaterialAdd", {
          object: t("common.object.card"),
          id: "C1",
          state,
          command: "card material add",
        }),
      );
      const task = failed(
        t("common.refusal.onlyMaterialAdd", {
          object: t("common.object.task"),
          id: "T1",
          state,
          command: "task material add",
        }),
      );
      expect(await cairn(root, "card", "set", "c1", "-n", "x")).toEqual(card);
      expect(await cairn(root, "card", "set", "C1", "-d", "")).toEqual(card);
      expect(await cairn(root, "task", "set", "t1", "-n", "x")).toEqual(task);
      expect(await cairn(root, "task", "set", "T1", "-d", "")).toEqual(task);
      expect(readFileSync(cardFile(), "utf8")).toBe(cardBefore);
      expect(readFileSync(taskFile(), "utf8")).toBe(taskBefore);
    },
    30_000,
  );

  describe("project set", () => {
    const subject = t("project.subject");
    const run = (...rest: string[]) => cairn(root, "project", "set", ...rest);

    it("changes the title and the description, and says so; id and materials stay", async () => {
      const before = json(projectFile());
      expect(await run("-n", "cairn", "-d", "项目管理")).toEqual(
        success(t("common.updated", { subject, changes: "title → cairn, description → 项目管理" })),
      );
      expect(json(projectFile())).toEqual({ ...before, title: "cairn", description: "项目管理" });
    });

    it("lists only the fields it was given", async () => {
      const before = json(projectFile());
      expect(await run("-n", "cairn")).toEqual(
        success(t("common.updated", { subject, changes: "title → cairn" })),
      );
      expect(json(projectFile())).toEqual({ ...before, title: "cairn" });
      expect(await run("-d", "项目管理")).toEqual(
        success(t("common.updated", { subject, changes: "description → 项目管理" })),
      );
      expect(json(projectFile())).toEqual({ ...before, title: "cairn", description: "项目管理" });
    });

    it("shows both fields with the surrounding blanks removed", async () => {
      expect(await run("-n", "  cairn  ", "-d", "  项目管理  ")).toEqual(
        success(t("common.updated", { subject, changes: "title → cairn, description → 项目管理" })),
      );
    });

    it("refuses no option at all, before opening the project", async () => {
      const refused = failed(t("project.setNeedsChange"));
      expect(await run()).toEqual(refused);
      expect(await cairn(fakeProject.base, "project", "set")).toEqual(refused);
    });

    it.each(["", "   "])(
      "refuses the title and the description %j",
      async (value) => {
        const before = readFileSync(projectFile(), "utf8");
        const title = failed(t("project.emptyTitle"));
        const description = failed(t("project.emptyDescription"));
        expect(await run("-n", value)).toEqual(title);
        expect(await run("-d", value)).toEqual(description);
        expect(await run("-n", "cairn", "-d", value)).toEqual(description);
        expect(await run("-n", value, "-d", "x")).toEqual(title);
        expect(await cairn(fakeProject.base, "project", "set", "-n", value)).toEqual(title);
        expect(await cairn(fakeProject.base, "project", "set", "-d", value)).toEqual(description);
        expect(readFileSync(projectFile(), "utf8")).toBe(before);
      },
      40_000,
    );
  });

  describe("version set", () => {
    const run = (...rest: string[]) => cairn(root, "version", "set", ...rest);

    it("changes the goal and prints it first", async () => {
      expect(await run("V2", "--tag", "v2", "--build", "b1", "-g", "能发布")).toEqual(
        success(
          t("version.recordUpdated", { number: "V2", changes: "goal 能发布, build b1, tag v2" }),
        ),
      );
      expect(json(versionFile("V2"))).toEqual({ goal: "能发布", build: "b1", tag: "v2" });
    });

    it("takes --goal alone and with --build", async () => {
      expect(await run("V2", "--goal", "x")).toEqual(
        success(t("version.recordUpdated", { number: "V2", changes: "goal x" })),
      );
      expect(await run("V2", "-g", "y", "--build", "b")).toEqual(
        success(t("version.recordUpdated", { number: "V2", changes: "goal y, build b" })),
      );
      expect(json(versionFile("V2"))).toEqual({ goal: "y", build: "b" });
    });

    it.each(["", "   "])("drops the goal key on -g %j", async (value) => {
      expect(await run("V2", "-g", value)).toEqual(
        success(t("version.recordUpdated", { number: "V2", changes: "goal" })),
      );
      expect(Object.keys(json(versionFile("V2")))).toEqual([]);
    });

    it("clears the goal and writes the build in one go", async () => {
      expect(await run("V2", "-g", "", "--build", "b")).toEqual(
        success(t("version.recordUpdated", { number: "V2", changes: "goal, build b" })),
      );
      expect(json(versionFile("V2"))).toEqual({ build: "b" });
    });

    it.each(["", "   "])("drops the build and tag keys on --build %j, --tag %j", async (value) => {
      const full = { goal: "g", build: "b", tag: "t", materials: [{ source: "https://a" }] };
      for (const [id, label] of [
        ["V1", "0.1.0"],
        ["V2", "V2"],
      ]) {
        writeFileSync(versionFile(id), JSON.stringify(full));
        expect(await run(id, "--build", value)).toEqual(
          success(t("version.recordUpdated", { number: label, changes: "build" })),
        );
        expect(json(versionFile(id))).toEqual({
          goal: "g",
          tag: "t",
          materials: [{ source: "https://a" }],
        });
        expect(await run(id, "--tag", value)).toEqual(
          success(t("version.recordUpdated", { number: label, changes: "tag" })),
        );
        expect(json(versionFile(id))).toEqual({ goal: "g", materials: [{ source: "https://a" }] });
      }
    });

    it("clears the build and writes the tag in one go", async () => {
      expect(await run("V2", "--build", "b")).toMatchObject({ status: 0 });
      expect(await run("V2", "--build", "", "--tag", "t")).toEqual(
        success(t("version.recordUpdated", { number: "V2", changes: "build, tag t" })),
      );
      expect(json(versionFile("V2"))).toEqual({ goal: "食材过期提醒", tag: "t" });
    });

    it("refuses no option at all, before opening the project", async () => {
      const refused = failed(t("version.setNeedsChange"));
      expect(await run("V2")).toEqual(refused);
      expect(await cairn(fakeProject.base, "version", "set", "V2")).toEqual(refused);
    });

    it("refuses -g on a released version and writes nothing", async () => {
      const before = readFileSync(versionFile("V1"), "utf8");
      const refused = failed(t("version.isReleased", { number: "0.1.0" }));
      expect(await run("0.1.0", "-g", "新目标")).toEqual(refused);
      expect(await run("0.1.0", "-g", "")).toEqual(refused);
      expect(await run("0.1.0", "-g", "新目标", "--build", "b", "--tag", "t")).toEqual(refused);
      expect(readFileSync(versionFile("V1"), "utf8")).toBe(before);
    });

    // 已确认的版本改目标先 unverify, 一起给的构建号、标签也不写; 只给构建号、标签的照旧
    it("refuses -g on a verified version and writes nothing; --build and --tag alone still work", async () => {
      sql("UPDATE versions SET verified_at = '2026-11-27T00:00:00Z' WHERE id = 'V2'");
      const before = readFileSync(versionFile("V2"), "utf8");
      const refused = failed(t("common.refusal.unverifyVersionFirst", { number: "V2" }));
      expect(await run("V2", "-g", "新目标")).toEqual(refused);
      expect(await run("V2", "-g", "")).toEqual(refused);
      expect(await run("V2", "-g", "新目标", "--build", "b", "--tag", "t")).toEqual(refused);
      expect(readFileSync(versionFile("V2"), "utf8")).toBe(before);
      expect(await run("V2", "--build", "b", "--tag", "t")).toEqual(
        success(t("version.recordUpdated", { number: "V2", changes: "build b, tag t" })),
      );
      expect(json(versionFile("V2"))).toEqual({ goal: "食材过期提醒", build: "b", tag: "t" });
    });

    it("says released, not verified, for a released version that was verified before release", async () => {
      sql("UPDATE versions SET verified_at = '2026-11-27T00:00:00Z' WHERE number = '0.1.0'");
      expect(await run("0.1.0", "-g", "新目标")).toEqual(
        failed(t("version.isReleased", { number: "0.1.0" })),
      );
    });

    it("still takes --build and --tag on a released version", async () => {
      expect(await run("0.1.0", "--build", "b")).toEqual(
        success(t("version.recordUpdated", { number: "0.1.0", changes: "build b" })),
      );
      expect(await run("0.1.0", "--tag", "t")).toEqual(
        success(t("version.recordUpdated", { number: "0.1.0", changes: "tag t" })),
      );
      expect(json(versionFile("V1"))).toEqual({ goal: "首版", build: "b", tag: "t" });
    });

    /** 版本在库里的类型 */
    function typeOf(id: string): string {
      const db = openDb(cairnPaths(root).db);
      const type = db.prepare("SELECT type FROM versions WHERE id = ?").pluck().get(id) as string;
      db.close();
      return type;
    }

    /** version show 的版本行 */
    const head = async (ref: string) =>
      (await cairn(root, "version", "show", ref)).stdout.split("\n")[0];

    // -t 改类型, 类型在库里, version.json 不动
    it("-t changes the type in either case; version show follows and version.json stays", async () => {
      const before = readFileSync(versionFile("V2"), "utf8");
      expect(await run("v2", "-t", "Z")).toEqual(
        success(
          t("version.recordUpdated", { number: "V2", changes: `type ${t("version.type.z")}` }),
        ),
      );
      expect(typeOf("V2")).toBe("z");
      expect(await head("V2")).toBe(`V2  ${t("version.type.z")}`);
      expect(readFileSync(versionFile("V2"), "utf8")).toBe(before);
    });

    it("-t z is refused while the version holds stories, listing them; the type stays", async () => {
      sql("UPDATE cards SET version = 'V2', state = 'discussing' WHERE id = 'C1'");
      expect(await run("V2", "-t", "z")).toEqual(
        failed(t("version.hasStories", { number: "V2", cards: "C1" })),
      );
      expect(typeOf("V2")).toBe("y");
      // 别的类型照常能改
      expect((await run("V2", "-t", "x")).status).toBe(0);
      expect(typeOf("V2")).toBe("x");
    });

    it("-t works on a verified version, which stays verified", async () => {
      sql("UPDATE versions SET verified_at = '2026-11-27T00:00:00Z' WHERE id = 'V2'");
      expect(await run("V2", "-t", "x")).toEqual(
        success(
          t("version.recordUpdated", { number: "V2", changes: `type ${t("version.type.x")}` }),
        ),
      );
      expect(await head("V2")).toBe(`V2  ${t("version.type.x")}   ${t("version.badge.verified")}`);
    });

    it("-t is refused on a released version, written as its number or its ID, and nothing changes", async () => {
      const before = readFileSync(versionFile("V1"), "utf8");
      const refused = failed(t("version.isReleased", { number: "0.1.0" }));
      expect(await run("0.1.0", "-t", "z")).toEqual(refused);
      expect(await run("V1", "-t", "z", "--build", "b")).toEqual(refused);
      expect(typeOf("V1")).toBe("y");
      expect(readFileSync(versionFile("V1"), "utf8")).toBe(before);
    });

    it("-t with -g and --build writes all of them in one line; one refused part writes nothing", async () => {
      expect(await run("V2", "-g", "能发布", "-t", "x", "--build", "b1")).toEqual(
        success(
          t("version.recordUpdated", {
            number: "V2",
            changes: `type ${t("version.type.x")}, goal 能发布, build b1`,
          }),
        ),
      );
      expect(typeOf("V2")).toBe("x");
      expect(json(versionFile("V2"))).toEqual({ goal: "能发布", build: "b1" });
      // 已确认时 -g 要先 unverify: 一起给的 -t 也不改
      sql("UPDATE versions SET verified_at = '2026-11-27T00:00:00Z' WHERE id = 'V2'");
      const before = readFileSync(versionFile("V2"), "utf8");
      expect(await run("V2", "-t", "y", "-g", "新目标")).toEqual(
        failed(t("common.refusal.unverifyVersionFirst", { number: "V2" })),
      );
      expect(typeOf("V2")).toBe("x");
      expect(readFileSync(versionFile("V2"), "utf8")).toBe(before);
      // 有 Story 时 -t z 被拒: 一起给的 --build 也不写
      sql("UPDATE cards SET version = 'V2', state = 'discussing' WHERE id = 'C1'");
      expect(await run("V2", "-t", "z", "--build", "b2")).toEqual(
        failed(t("version.hasStories", { number: "V2", cards: "C1" })),
      );
      expect(readFileSync(versionFile("V2"), "utf8")).toBe(before);
    });

    it("-t with anything but x, y, z is refused before opening the project", async () => {
      const refused = failed(t("version.invalidType", { type: "w" }));
      expect(await run("V2", "-t", "w")).toEqual(refused);
      expect(await cairn(fakeProject.base, "version", "set", "V2", "-t", "w")).toEqual(refused);
      expect(typeOf("V2")).toBe("y");
    });

    it("says a version does not exist, with or without -g", async () => {
      const missing = failed(t("version.notFound", { number: "V9" }));
      expect(await run("v9", "-g", "x")).toEqual(missing);
      expect(await run("V9", "--tag", "x")).toEqual(missing);
      expect(await run("V9", "-t", "y")).toEqual(missing);
    });
  });

  describe("help", () => {
    const help = async (...words: string[]) =>
      (await cairn(root, ...words, "set", "--help")).stdout;

    it("names the placeholders after the fields; card and task say how to clear", async () => {
      expect(await help("card")).toBe(
        [
          "Usage: cairn card set [options] <card>",
          "",
          t("card.help.set"),
          "",
          "Arguments:",
          `  card                      ${t("card.help.cardId")}`,
          "",
          "Options:",
          `  -n, --name <title>        ${t("card.help.newTitle")}`,
          `  -d, --desc <description>  ${t("card.help.newDescription")}`,
          "  -h, --help                display help for command",
          "",
        ].join("\n"),
      );
      expect(await help("task")).toBe(
        [
          "Usage: cairn task set [options] <task>",
          "",
          t("task.help.set"),
          "",
          "Arguments:",
          `  task                      ${t("task.help.taskId")}`,
          "",
          "Options:",
          `  -n, --name <title>        ${t("task.help.newTitle")}`,
          `  -d, --desc <description>  ${t("task.help.newDescription")}`,
          "  -h, --help                display help for command",
          "",
        ].join("\n"),
      );
    });

    it("project set has no id and its description cannot be cleared", async () => {
      expect(await help("project")).toBe(
        [
          "Usage: cairn project set [options]",
          "",
          t("project.help.set"),
          "",
          "Options:",
          `  -n, --name <title>        ${t("project.help.newTitle")}`,
          `  -d, --desc <description>  ${t("project.help.newDescription")}`,
          "  -h, --help                display help for command",
          "",
        ].join("\n"),
      );
    });

    it("version set shows -t with the three types and -g with how to clear it", async () => {
      expect(await help("version")).toBe(
        [
          "Usage: cairn version set [options] <version>",
          "",
          t("version.help.set"),
          "",
          "Arguments:",
          `  version            ${t("version.help.versionId")}`,
          "",
          "Options:",
          `  -t, --type <type>  ${t("version.help.type")}`,
          `  -g, --goal <goal>  ${t("version.help.newGoal")}`,
          `  --build <build>    ${t("version.help.build")}`,
          `  --tag <tag>        ${t("version.help.tag")}`,
          "  -h, --help         display help for command",
          "",
        ].join("\n"),
      );
    });
  });

  it("writes no history", async () => {
    const count = () => {
      const db = openDb(cairnPaths(root).db);
      const row = db.prepare("SELECT count(*) AS n FROM history").get() as { n: number };
      db.close();
      return row.n;
    };
    const before = count();
    expect((await cairn(root, "card", "set", "C1", "-n", "x")).status).toBe(0);
    expect((await cairn(root, "task", "set", "T1", "-n", "x")).status).toBe(0);
    expect((await cairn(root, "project", "set", "-n", "x")).status).toBe(0);
    expect((await cairn(root, "version", "set", "V2", "-g", "x")).status).toBe(0);
    expect(count()).toBe(before);
  });

  it("is allowed for agents by default", async () => {
    const agent = { AI_AGENT: "test-agent" };
    expect(await cairnWithEnv(agent, root, "card", "set", "C1", "-n", "x")).toEqual(
      success(
        t("common.updated", { subject: t("card.subject", { id: "C1" }), changes: "title → x" }),
      ),
    );
    expect(await cairnWithEnv(agent, root, "task", "set", "T1", "-n", "x")).toEqual(
      success(
        t("common.updated", { subject: t("task.subject", { id: "T1" }), changes: "title → x" }),
      ),
    );
    expect(await cairnWithEnv(agent, root, "project", "set", "-n", "x")).toEqual(
      success(t("common.updated", { subject: t("project.subject"), changes: "title → x" })),
    );
  });

  /** 不依赖全局 git 配置, 输出不打到测试里 */
  function git(cwd: string, ...args: string[]): void {
    execFileSync(
      "git",
      ["-c", "init.defaultBranch=main", "-c", "user.name=t", "-c", "user.email=t@t", ...args],
      { cwd, stdio: "pipe" },
    );
  }

  // task impl: 文件或标准输入整份写成实施文档; 测试名前的编号是验收条目的序号
  describe("task impl", () => {
    const impl = () => taskPaths(root, "C1", "T1").implementation;
    const written = () => success(`${t("task.implementationWritten", { id: "T1" })}\n  ${impl()}`);
    // 换行、首尾空白都原样写进去
    const text = "\n# T1 推送时间计算 实施记录\r\n  末尾有空白  \n\n";

    function history(): number {
      const db = openDb(cairnPaths(root).db);
      const row = db.prepare("SELECT count(*) AS n FROM history").get() as { n: number };
      db.close();
      return row.n;
    }

    it("1. writes the file as a new implementation.md and prints its path indented", async () => {
      const file = join(fakeProject.base, "impl.md");
      writeFileSync(file, text);
      const before = history();
      expect(existsSync(impl())).toBe(false);
      expect(await cairn(root, "task", "impl", "t1", file)).toEqual(written());
      expect(readFileSync(impl(), "utf8")).toBe(text);
      expect(history()).toBe(before);
    });

    it("1. overwrites an existing implementation.md as a whole", async () => {
      writeFileSync(impl(), "旧的实施文档, 比新的长很多很多很多很多很多\n还有第二行\n");
      const file = join(fakeProject.base, "impl.md");
      writeFileSync(file, "新的\n");
      expect(await cairn(root, "task", "impl", "T1", file)).toEqual(written());
      expect(readFileSync(impl(), "utf8")).toBe("新的\n");
    });

    it("2. - reads the content from stdin", () => {
      expect(cairnWithInput(text, root, "task", "impl", "T1", "-")).toEqual(written());
      expect(readFileSync(impl(), "utf8")).toBe(text);
      expect(cairnWithInput("再写一次\n", root, "task", "impl", "T1", "-")).toEqual(written());
      expect(readFileSync(impl(), "utf8")).toBe("再写一次\n");
    });

    it("3. resolves a relative path against the current folder", async () => {
      const sub = join(root, "sub");
      mkdirSync(sub);
      writeFileSync(join(sub, "notes.md"), "在 sub 里\n");
      writeFileSync(join(root, "impl.md"), "在根上\n");
      expect(await cairn(sub, "task", "impl", "T1", "notes.md")).toEqual(written());
      expect(readFileSync(impl(), "utf8")).toBe("在 sub 里\n");
      expect(await cairn(sub, "task", "impl", "T1", "../impl.md")).toEqual(written());
      expect(readFileSync(impl(), "utf8")).toBe("在根上\n");
    });

    it("3. refuses a file that does not exist with its absolute path; implementation.md stays", async () => {
      const sub = join(root, "sub");
      mkdirSync(sub);
      const missing = failed(t("task.fileNotFound", { path: join(sub, "missing.md") }));
      expect(await cairn(sub, "task", "impl", "T1", "missing.md")).toEqual(missing);
      expect(existsSync(impl())).toBe(false);
      writeFileSync(impl(), "原来的\n");
      expect(await cairn(sub, "task", "impl", "T1", "missing.md")).toEqual(missing);
      expect(readFileSync(impl(), "utf8")).toBe("原来的\n");
    });

    it("refuses a task that does not exist", () => {
      expect(cairnWithInput("x", root, "task", "impl", "T9", "-")).toEqual(
        failed(t("common.store.taskNotFound", { id: "T9" })),
      );
    });

    it.each(["done", "dropped"])(
      "4. refuses a %s task like task set; implementation.md stays",
      async (state) => {
        sql(`UPDATE tasks SET state = '${state}' WHERE id = 'T1'`);
        writeFileSync(impl(), "原来的\n");
        const file = join(fakeProject.base, "impl.md");
        writeFileSync(file, "新的\n");
        const refused = failed(
          t("common.refusal.onlyMaterialAdd", {
            object: t("common.object.task"),
            id: "T1",
            state,
            command: "task material add",
          }),
        );
        expect(await cairn(root, "task", "impl", "T1", file)).toEqual(refused);
        expect(cairnWithInput("新的\n", root, "task", "impl", "t1", "-")).toEqual(refused);
        expect(readFileSync(impl(), "utf8")).toBe("原来的\n");
        // 先读输入、后查 Task: 文件不存在时先报文件不存在
        expect(await cairn(root, "task", "impl", "T1", "missing.md")).toEqual(
          failed(t("task.fileNotFound", { path: join(root, "missing.md") })),
        );
      },
    );

    it("4. refuses a locked task; implementation.md stays", async () => {
      sql("UPDATE tasks SET locked = 1 WHERE id = 'T1'");
      const file = join(fakeProject.base, "impl.md");
      writeFileSync(file, "新的\n");
      const refused = failed(t("task.locked", { id: "T1" }));
      expect(await cairn(root, "task", "impl", "T1", file)).toEqual(refused);
      expect(existsSync(impl())).toBe(false);
      writeFileSync(impl(), "原来的\n");
      expect(cairnWithInput("新的\n", root, "task", "impl", "T1", "-")).toEqual(refused);
      expect(readFileSync(impl(), "utf8")).toBe("原来的\n");
    });

    it("5. from a linked worktree writes the main worktree's implementation.md, nothing in the worktree", () => {
      git(root, "init", "-q");
      git(root, "commit", "-q", "--allow-empty", "-m", "init");
      const wt = join(fakeProject.base, "wt");
      git(root, "worktree", "add", "-q", wt);
      expect(readdirSync(wt)).toEqual([".git"]);
      expect(cairnWithInput(text, wt, "task", "impl", "T1", "-")).toEqual(written());
      expect(readFileSync(impl(), "utf8")).toBe(text);
      expect(readdirSync(wt)).toEqual([".git"]);
    });

    describe("6. permission", () => {
      let home: string;
      const configure = () => cairnDataPaths(home, FAKE_ID).configure;

      beforeEach(() => {
        home = join(fakeProject.base, "home");
        mkdirSync(home);
      });

      it("config ls lists task impl as allow, and an agent runs it by default", async () => {
        const { stdout } = await cairnInHome(home, {}, root, "config", "ls");
        expect(stdout.split("\n")).toContain("│  task impl          allow");
        expect(
          cairnInSubprocess(home, { AI_AGENT: "test-agent" }, root, "task", "impl", "T1", "-"),
        ).toEqual(written());
      });

      it("set to deny refuses an agent and leaves implementation.md alone; the user still runs it", async () => {
        mkdirSync(dirname(configure()), { recursive: true });
        writeFileSync(configure(), `${JSON.stringify({ commands: { "task impl": "deny" } })}\n`);
        const file = join(fakeProject.base, "impl.md");
        writeFileSync(file, "新的\n");
        expect(
          await cairnInHome(home, { AI_AGENT: "test-agent" }, root, "task", "impl", "T1", file),
        ).toEqual(failed(t("common.permission.denied", { command: "task impl" })));
        expect(existsSync(impl())).toBe(false);
        expect(await cairnInHome(home, {}, root, "task", "impl", "T1", file)).toEqual(written());
        expect(readFileSync(impl(), "utf8")).toBe("新的\n");
      });
    });

    it("help says what it writes and what - means", async () => {
      expect((await cairn(root, "task", "impl", "--help")).stdout).toBe(
        [
          "Usage: cairn task impl [options] <task> <file>",
          "",
          t("task.help.impl"),
          "",
          "Arguments:",
          `  task        ${t("task.help.taskId")}`,
          `  file        ${t("task.help.implFile")}`,
          "",
          "Options:",
          "  -h, --help  display help for command",
          "",
        ].join("\n"),
      );
      // stdout 不是终端, commander 按 80 列折行; 测的是折在哪, 文字写死
      const lines = (await cairn(root, "task", "--help")).stdout.split("\n");
      const at = lines.findIndex((line) => line.startsWith("  impl "));
      expect(lines.slice(at - 2, at + 3)).toEqual([
        "  verification                   list, add, modify, remove and move the",
        "                                 verification steps of a task by number",
        "  impl <task> <file>             write the implementation notes of a task from a",
        "                                 file; - reads stdin",
        "  check <task> <file>            write a new check record of a task from a file;",
      ]);
    });
  });

  // task check: 文件或标准输入写成新的一轮核对记录; 测试名前的编号是验收条目的序号
  describe("task check", () => {
    const checks = () => taskPaths(root, "C1", "T1").checks;
    const written = (path: string) =>
      success(`${t("task.checkRecordWritten", { id: "T1" })}\n  ${path}`);
    const names = () => readdirSync(checks()).sort();
    const read = (name: string) => readFileSync(join(checks(), name), "utf8");
    // 换行、首尾空白都原样写进去
    const text = "\n# 第 1 轮\r\n  末尾有空白  \n\n";
    let file: string;

    beforeEach(() => {
      file = join(fakeProject.base, "round.md");
      writeFileSync(file, text);
    });

    afterEach(() => {
      vi.useRealTimers();
    });

    /** Task 的行和全部历史, 用来证明状态、标记、历史没变 */
    function stored(): unknown {
      const db = openDb(cairnPaths(root).db);
      try {
        return [
          db.prepare("SELECT * FROM tasks").all(),
          db.prepare("SELECT * FROM flags").all(),
          db.prepare("SELECT * FROM history").all(),
        ];
      } finally {
        db.close();
      }
    }

    it("1 / 2 / 6. writes a new round each time, keeps the earlier ones and changes nothing in the db", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 0, 30) });
      sql("UPDATE tasks SET state = 'verifying', assignee = 'subagent' WHERE id = 'T1'");
      const before = stored();
      expect(await cairn(root, "task", "check", "t1", file)).toEqual(
        written(join(checks(), "2026-12-24-round-1.md")),
      );
      expect(read("2026-12-24-round-1.md")).toBe(text);
      writeFileSync(file, "第 2 轮\n");
      vi.setSystemTime(new Date(2026, 11, 25, 0, 30));
      expect(await cairn(root, "task", "check", "T1", file)).toEqual(
        written(join(checks(), "2026-12-25-round-2.md")),
      );
      expect(read("2026-12-25-round-2.md")).toBe("第 2 轮\n");
      expect(read("2026-12-24-round-1.md")).toBe(text);
      expect(names()).toEqual(["2026-12-24-round-1.md", "2026-12-25-round-2.md"]);
      expect(stored()).toEqual(before);
    });

    it("3. - reads the content from stdin", () => {
      const path = nextCheckRecord(checks());
      expect(cairnWithInput(text, root, "task", "check", "T1", "-")).toEqual(written(path));
      expect(readFileSync(path, "utf8")).toBe(text);
    });

    it("4. refuses a missing file, a folder and no file at all like task impl; no checks/ is made", async () => {
      const both = async (...rest: string[]) => [
        await cairn(root, "task", "impl", "T1", ...rest),
        await cairn(root, "task", "check", "T1", ...rest),
      ];
      const [, missing] = await both("missing.md");
      expect(missing).toEqual(failed(t("task.fileNotFound", { path: join(root, "missing.md") })));
      for (const rest of [[root], []]) {
        const [impl, check] = await both(...rest);
        expect(check).toEqual(impl);
        expect(check?.status).toBe(1);
      }
      expect(existsSync(checks())).toBe(false);
    });

    it("never overwrites: a file already at the path is an error and stays", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 0, 30) });
      // 列文件时不算数、写的时候却占着这个名字的: 指向别处的软链, 用来摆出 "刚被别人写了" 的样子
      const taken = join(fakeProject.base, "别人写的.md");
      writeFileSync(taken, "别人写的\n");
      mkdirSync(checks());
      symlinkSync(taken, join(checks(), "2026-12-24-round-1.md"));
      expect((await cairn(root, "task", "check", "T1", file)).status).toBe(1);
      expect(readFileSync(taken, "utf8")).toBe("别人写的\n");
      expect(names()).toEqual(["2026-12-24-round-1.md"]);
    });

    it.each(["todo", "doing", "verifying"])("5. writes for a %s task", async (state) => {
      sql(`UPDATE tasks SET state = '${state}' WHERE id = 'T1'`);
      const path = nextCheckRecord(checks());
      expect(await cairn(root, "task", "check", "T1", file)).toEqual(written(path));
    });

    it.each(["done", "dropped"])("5. refuses a %s task; checks/ is not touched", async (state) => {
      sql(`UPDATE tasks SET state = '${state}' WHERE id = 'T1'`);
      expect(await cairn(root, "task", "check", "T1", file)).toEqual(
        failed(
          t("common.refusal.onlyMaterialAdd", {
            object: t("common.object.task"),
            id: "T1",
            state,
            command: "task material add",
          }),
        ),
      );
      expect(existsSync(checks())).toBe(false);
      // 先读输入、后查 Task: 文件不存在时先报文件不存在
      expect(await cairn(root, "task", "check", "T1", "missing.md")).toEqual(
        failed(t("task.fileNotFound", { path: join(root, "missing.md") })),
      );
    });

    it("5. refuses a locked task; checks/ is not touched", async () => {
      sql("UPDATE tasks SET locked = 1 WHERE id = 'T1'");
      expect(await cairn(root, "task", "check", "T1", file)).toEqual(
        failed(t("task.locked", { id: "T1" })),
      );
      expect(existsSync(checks())).toBe(false);
    });

    it("7. an agent runs it by default; set to deny refuses the agent and writes nothing", async () => {
      const home = join(fakeProject.base, "home");
      const { configure } = cairnDataPaths(home, FAKE_ID);
      const agent = { AI_AGENT: "test-agent" };
      const path = nextCheckRecord(checks());
      expect(await cairnInHome(home, agent, root, "task", "check", "T1", file)).toEqual(
        written(path),
      );
      writeFileSync(configure, `${JSON.stringify({ commands: { "task check": "deny" } })}\n`);
      expect(await cairnInHome(home, agent, root, "task", "check", "T1", file)).toEqual(
        failed(t("common.permission.denied", { command: "task check" })),
      );
      expect(names()).toHaveLength(1);
    });

    it("8. help says what it writes and what - means", async () => {
      expect((await cairn(root, "task", "check", "--help")).stdout).toBe(
        [
          "Usage: cairn task check [options] <task> <file>",
          "",
          t("task.help.check"),
          "",
          "Arguments:",
          `  task        ${t("task.help.taskId")}`,
          `  file        ${t("task.help.checkFile")}`,
          "",
          "Options:",
          "  -h, --help  display help for command",
          "",
        ].join("\n"),
      );
    });

    it("9. from a linked worktree writes into the main worktree, nothing in the worktree", () => {
      git(root, "init", "-q");
      git(root, "commit", "-q", "--allow-empty", "-m", "init");
      const wt = join(fakeProject.base, "wt");
      git(root, "worktree", "add", "-q", wt);
      const path = nextCheckRecord(checks());
      expect(cairnWithInput(text, wt, "task", "check", "T1", "-")).toEqual(written(path));
      expect(readFileSync(path, "utf8")).toBe(text);
      expect(readdirSync(wt)).toEqual([".git"]);
    });
  });
});
