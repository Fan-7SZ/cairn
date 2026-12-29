import { readFileSync, writeFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildProgram } from "../src/cli/program.ts";
import { createNewVersion } from "../src/services/versions.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { insertHistory } from "../src/store/db/history.ts";
import { releaseVersion, updateVersionVerified } from "../src/store/db/versions.ts";
import { cairnPaths, cardPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn, cairnWithEnv } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { failed, ok } from "./utils/result.ts";

// 列表命令: 七条命令同一套 ls、add、modify、rm、mv, 用真命令跑, 比完整输出
// 资料的四条存 { source, description, tag }, 另外三条存字符串或 { tag, text }
// 封存规则每个对象不一样, 下面逐对象单独测

type Owner = { id: string; lower?: string; placeholder: string; description: string };

type Case = {
  name: string;
  owner?: Owner;
  key: string;
  file: (root: string) => string;
  /** 对象不存在时的报错; project 不用给编号, 没有这种报错 */
  missing: string;
  description: string;
};

const card: Owner = {
  id: "C1",
  lower: "c1",
  placeholder: "<card>",
  description: t("card.help.cardId"),
};
const task: Owner = {
  id: "T1",
  lower: "t1",
  placeholder: "<task>",
  description: t("task.help.taskId"),
};
const version: Owner = {
  id: "V2",
  lower: "v2",
  placeholder: "<version>",
  description: t("version.help.versionId"),
};

const cardJson = (root: string) => cardPaths(root, "C1").json;
const taskJson = (root: string) => taskPaths(root, "C1", "T1").json;
const versionJson = (number: string) => (root: string) => versionPaths(root, number).json;

const CASES: Case[] = [
  {
    name: "project material",
    key: "materials",
    file: (root) => cairnPaths(root).project,
    missing: "",
    description: t("project.help.materials"),
  },
  {
    name: "version material",
    owner: version,
    key: "materials",
    file: versionJson("V2"),
    missing: t("version.notFound", { number: "V99" }),
    description: t("version.help.materials"),
  },
  {
    name: "version criteria",
    owner: version,
    key: "criteria",
    file: versionJson("V2"),
    missing: t("version.notFound", { number: "V99" }),
    description: t("version.help.criteria"),
  },
  {
    name: "card material",
    owner: card,
    key: "materials",
    file: cardJson,
    missing: t("common.store.cardNotFound", { id: "C99" }),
    description: t("card.help.materials"),
  },
  {
    name: "card acceptance",
    owner: card,
    key: "acceptance",
    file: cardJson,
    missing: t("common.store.cardNotFound", { id: "C99" }),
    description: t("card.help.acceptance"),
  },
  {
    name: "task material",
    owner: task,
    key: "materials",
    file: taskJson,
    missing: t("common.store.taskNotFound", { id: "T99" }),
    description: t("task.help.materials"),
  },
  {
    name: "task verification",
    owner: task,
    key: "verification",
    file: taskJson,
    missing: t("common.store.taskNotFound", { id: "T99" }),
    description: t("task.help.verification"),
  },
];

/** 判断一条命令改的是不是资料 */
const isMaterial = (name: string) => name.endsWith("material");

/** 拼出文件里的一项: 资料是 { source, tag }, 别的是字符串或 { tag, text } */
function stored(name: string, content: string, tag?: string): unknown {
  if (isMaterial(name)) return tag === undefined ? { source: content } : { source: content, tag };
  return tag === undefined ? content : { tag, text: content };
}

/** 拼出空列表的提示 */
const emptyHint = (name: string, command: string) =>
  isMaterial(name) ? t("common.material.empty", { command }) : t("common.list.empty", { command });

describe("list commands", () => {
  let fakeProject: FakeProject;
  let root: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "y", "首版");
    createNewVersion({ db, root, home: fakeProject.base }, "y", "食材过期提醒");
    createCard(db, root, { type: "story", title: "过期提醒推送" });
    createTask(db, root, { cardId: "C1", title: "推送时间计算" }, "en");
    releaseVersion(db, "V1", "0.1.0");
    db.close();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  /** 在 JSON 文件里摆好几个键, 别的键不动 */
  function seed(file: string, fields: Record<string, unknown>): void {
    writeFileSync(
      file,
      `${JSON.stringify({ ...JSON.parse(readFileSync(file, "utf8")), ...fields })}\n`,
    );
  }

  function sql(statement: string): void {
    const db = openDb(cairnPaths(root).db);
    db.prepare(statement).run();
    db.close();
  }

  describe.each(CASES)("$name", (c) => {
    const words = c.name.split(" ");
    /** 子命令 + 对象 + 其余参数, 如 card material add C1 a */
    const run = async (action: string, ...rest: string[]) =>
      await cairn(root, ...words, action, ...(c.owner ? [c.owner.id] : []), ...rest);
    const command = c.owner ? `${c.name} add ${c.owner.id}` : `${c.name} add`;
    const empty = `${emptyHint(c.name, command)}\n`;

    it("ls, add, modify, mv and rm print the whole list; removing the last leaves the file as it was", async () => {
      const file = c.file(root);
      const initial = readFileSync(file, "utf8");
      expect(await run("ls")).toEqual(ok(empty));
      expect(await run("add", "a.md")).toEqual(ok("1  a.md\n"));
      expect(await run("add", "https://b", "--tag", "链接")).toEqual(
        ok("1  a.md\n2  [链接] https://b\n"),
      );
      expect(await run("ls")).toEqual(ok("1  a.md\n2  [链接] https://b\n"));
      expect(await run("modify", "1", "c.md")).toEqual(ok("1  c.md\n2  [链接] https://b\n"));
      expect(await run("modify", "1", "--tag", "规范")).toEqual(
        ok("1  [规范] c.md\n2  [链接] https://b\n"),
      );
      expect(await run("modify", "2", "--tag", "")).toEqual(ok("1  [规范] c.md\n2  https://b\n"));
      expect(await run("mv", "2", "--to", "1")).toEqual(ok("1  https://b\n2  [规范] c.md\n"));
      expect(JSON.parse(readFileSync(file, "utf8"))[c.key]).toEqual([
        stored(c.name, "https://b"),
        stored(c.name, "c.md", "规范"),
      ]);
      expect(await run("rm", "1")).toEqual(ok("1  [规范] c.md\n"));
      expect(await run("rm", "1")).toEqual(ok(empty));
      // 一项都没有时 project 写 [], 别的去掉键
      expect(readFileSync(file, "utf8")).toBe(initial);
    }, 60_000);

    it("refuses bad arguments word for word, leaving the file alone", async () => {
      const file = c.file(root);
      seed(file, { [c.key]: [stored(c.name, "a"), stored(c.name, "b")] });
      const before = readFileSync(file, "utf8");
      const shape = c.owner ? `${c.owner.placeholder} <no>` : "<no>";
      expect(await run("modify", "1")).toEqual(
        failed(
          isMaterial(c.name)
            ? t("common.material.modifyNeedsChange")
            : t("common.list.modifyNeedsChange"),
        ),
      );
      expect(await run("mv", "1")).toEqual(failed(t("common.list.moveNeedsTo", { shape })));
      expect(await run("mv", "1", "--to", "x")).toEqual(
        failed(t("common.list.positiveInteger", { flag: "--to", placeholder: "<position>" })),
      );
      expect(await run("mv", "1", "--to", "9")).toEqual(
        failed(t("common.items.positionOutOfRange", { position: 9, range: "1-2" })),
      );
      const notFound = failed(
        t("common.items.itemNotFound", { number: "5", range: "1-2", total: 2 }),
      );
      expect(await run("rm", "5")).toEqual(notFound);
      expect(await run("modify", "5", "x")).toEqual(notFound);
      if (c.owner) {
        const missing = c.owner.lower ? `${c.owner.id[0]}99` : "9.9.9";
        expect(await cairn(root, ...words, "ls", missing)).toEqual(failed(c.missing));
        expect(await cairn(root, ...words, "add", missing, "x")).toEqual(failed(c.missing));
      }
      expect(readFileSync(file, "utf8")).toBe(before);
    }, 60_000);

    it("registers ls, add, modify, rm and mv with lowercase english help", () => {
      const [parent, name] = words;
      const group = buildProgram(fakeProject.base)
        .commands.find((command) => command.name() === parent)
        ?.commands.find((command) => command.name() === name);
      expect(group?.description()).toBe(c.description);
      const content = isMaterial(c.name) ? "source" : "content";
      const first = c.owner ? `${c.owner.placeholder} ` : "";
      expect(group?.commands.map((sub) => `${sub.name()} ${sub.usage()}`)).toEqual([
        `ls [options]${c.owner ? ` ${c.owner.placeholder}` : ""}`,
        `add [options] ${first}<${content}>`,
        `modify [options] ${first}<no> [${content}]`,
        `rm [options] ${first}<no>`,
        `mv [options] ${first}<no>`,
      ]);
      if (c.owner) {
        expect(group?.commands.map((sub) => sub.registeredArguments[0].description)).toEqual(
          Array(5).fill(c.owner.description),
        );
      }
    });
  });

  // 描述: 只有资料的四条有 -d, 没给的保留原值, 空的去掉
  describe.each(CASES.filter((c) => isMaterial(c.name)))("$name: description", (c) => {
    const words = c.name.split(" ");
    const run = async (action: string, ...rest: string[]) =>
      await cairn(root, ...words, action, ...(c.owner ? [c.owner.id] : []), ...rest);
    /** 文件里的 materials, 按写出的 JSON 比: 键的顺序、没有的键都看得出来 */
    const written = () => JSON.stringify(JSON.parse(readFileSync(c.file(root), "utf8"))[c.key]);

    it("add stores what is given and prints [tag] source description", async () => {
      await run("add", "/tmp/a.md");
      await run("add", "/tmp/b.md", "-d", "第 2 节");
      await run("add", "https://example.com/x", "--tag", "原型");
      expect(await run("add", "随便一句话", "--desc", "说明", "--tag", "其他")).toEqual(
        ok(
          [
            "1  /tmp/a.md",
            "2  /tmp/b.md 第 2 节",
            "3  [原型] https://example.com/x",
            "4  [其他] 随便一句话 说明",
            "",
          ].join("\n"),
        ),
      );
      expect(written()).toBe(
        JSON.stringify([
          { source: "/tmp/a.md" },
          { source: "/tmp/b.md", description: "第 2 节" },
          { source: "https://example.com/x", tag: "原型" },
          { source: "随便一句话", description: "说明", tag: "其他" },
        ]),
      );
    }, 40_000);

    it("modify keeps what is not given; an empty -d or --tag drops the key", async () => {
      seed(c.file(root), { [c.key]: [{ source: "/tmp/b.md", description: "第 2 节" }] });
      expect(await run("modify", "1", "/tmp/c.md")).toEqual(ok("1  /tmp/c.md 第 2 节\n"));
      expect(await run("modify", "1", "-d", "第 3 节")).toEqual(ok("1  /tmp/c.md 第 3 节\n"));
      expect(await run("modify", "1", "--tag", "讨论")).toEqual(
        ok("1  [讨论] /tmp/c.md 第 3 节\n"),
      );
      expect(written()).toBe('[{"source":"/tmp/c.md","description":"第 3 节","tag":"讨论"}]');
      expect(await run("modify", "1", "-d", "")).toEqual(ok("1  [讨论] /tmp/c.md\n"));
      expect(written()).toBe('[{"source":"/tmp/c.md","tag":"讨论"}]');
      expect(await run("modify", "1", "--tag", "")).toEqual(ok("1  /tmp/c.md\n"));
      expect(written()).toBe('[{"source":"/tmp/c.md"}]');
    }, 40_000);

    it("refuses an empty source as a badly formed item, leaving the file alone", async () => {
      const file = c.file(root);
      const before = readFileSync(file, "utf8");
      expect(await run("add", "")).toEqual(
        failed(
          [
            t("common.invalidFile", { file }),
            `materials ${t("common.json.item", { number: 1 })}: ${t("common.json.invalidMaterial")}`,
          ].join("\n"),
        ),
      );
      expect(readFileSync(file, "utf8")).toBe(before);
    });
  });

  it.each(CASES.filter((c) => !isMaterial(c.name)))("$name takes no -d", async (c) => {
    const file = c.file(root);
    const before = readFileSync(file, "utf8");
    const refused = { stdout: "", stderr: "error: unknown option '-d'\n", status: 1 };
    const run = async (...args: string[]) => await cairn(root, ...c.name.split(" "), ...args);
    const id = c.owner?.id ?? "";
    expect(await run("add", id, "a", "-d", "x")).toEqual(refused);
    expect(await run("modify", id, "1", "-d", "x")).toEqual(refused);
    expect(readFileSync(file, "utf8")).toBe(before);
  });

  describe("owner IDs", () => {
    it.each([
      { args: ["card", "material"], lower: "c1", hint: "card material add C1" },
      { args: ["card", "acceptance"], lower: "c1", hint: "card acceptance add C1" },
      { args: ["task", "material"], lower: "t1", hint: "task material add T1" },
      { args: ["task", "verification"], lower: "t1", hint: "task verification add T1" },
      { args: ["version", "material"], lower: "v2", hint: "version material add V2" },
      { args: ["version", "criteria"], lower: "v2", hint: "version criteria add V2" },
    ])(
      "$hint: the empty hint shows the normalized ID for lowercase input",
      async ({ args, lower, hint }) => {
        const empty = ok(`${emptyHint(args.join(" "), hint)}\n`);
        expect(await cairn(root, ...args, "ls", lower)).toEqual(empty);
        expect(await cairn(root, ...args, "add", lower, "a")).toEqual(ok("1  a\n"));
        expect(await cairn(root, ...args, "rm", lower, "1")).toEqual(empty);
      },
      30_000,
    );
  });

  it("the two lists of one object are independent", async () => {
    seed(cardJson(root), { materials: [{ source: "m" }], acceptance: ["a"] });
    seed(taskJson(root), { materials: [{ source: "m" }], verification: ["v"] });
    seed(versionJson("V2")(root), { materials: [{ source: "m" }], criteria: ["c"] });
    await cairn(root, "card", "acceptance", "add", "C1", "x");
    await cairn(root, "task", "verification", "add", "T1", "x");
    await cairn(root, "version", "criteria", "add", "V2", "x");
    await cairn(root, "card", "material", "rm", "C1", "1");
    await cairn(root, "task", "material", "rm", "T1", "1");
    await cairn(root, "version", "material", "rm", "V2", "1");
    expect(JSON.parse(readFileSync(cardJson(root), "utf8"))).toEqual({
      title: "过期提醒推送",
      acceptance: ["a", "x"],
    });
    expect(JSON.parse(readFileSync(taskJson(root), "utf8"))).toEqual({
      title: "推送时间计算",
      verification: ["v", "x"],
    });
    expect(JSON.parse(readFileSync(versionJson("V2")(root), "utf8"))).toEqual({
      goal: "食材过期提醒",
      criteria: ["c", "x"],
    });
  }, 40_000);

  describe.each([
    {
      name: "card material",
      args: ["card", "material"],
      key: "materials",
      file: cardJson,
      owner: "c1",
      lock: "UPDATE cards SET locked = 1 WHERE id = 'C1'",
      refusal: t("card.locked", { id: "C1" }),
    },
    {
      name: "card acceptance",
      args: ["card", "acceptance"],
      key: "acceptance",
      file: cardJson,
      owner: "c1",
      lock: "UPDATE cards SET locked = 1 WHERE id = 'C1'",
      refusal: t("card.locked", { id: "C1" }),
    },
    {
      name: "task material",
      args: ["task", "material"],
      key: "materials",
      file: taskJson,
      owner: "t1",
      lock: "UPDATE tasks SET locked = 1 WHERE id = 'T1'",
      refusal: t("task.locked", { id: "T1" }),
    },
    {
      name: "task verification",
      args: ["task", "verification"],
      key: "verification",
      file: taskJson,
      owner: "t1",
      lock: "UPDATE tasks SET locked = 1 WHERE id = 'T1'",
      refusal: t("task.locked", { id: "T1" }),
    },
    {
      name: "version criteria",
      args: ["version", "criteria"],
      key: "criteria",
      file: versionJson("V1"),
      owner: "0.1.0",
      // 发布前一定 verify 过: 已发布又已确认的, 先报已发布
      lock: "UPDATE versions SET verified_at = '2026-11-27T00:00:00Z' WHERE number = '0.1.0'",
      refusal: t("version.isReleased", { number: "0.1.0" }),
    },
  ])("sealed: $name", ({ args, key, file, owner, lock, refusal }) => {
    it("refuses every write and leaves the file alone; ls still works", async () => {
      seed(file(root), { [key]: [stored(args.join(" "), "a"), stored(args.join(" "), "b")] });
      sql(lock);
      const before = readFileSync(file(root), "utf8");
      expect(await cairn(root, ...args, "add", owner, "x")).toEqual(failed(refusal));
      expect(await cairn(root, ...args, "modify", owner, "1", "x")).toEqual(failed(refusal));
      expect(await cairn(root, ...args, "rm", owner, "1")).toEqual(failed(refusal));
      expect(await cairn(root, ...args, "mv", owner, "2", "--to", "1")).toEqual(failed(refusal));
      // 封存在序号之前查
      expect(await cairn(root, ...args, "rm", owner, "9")).toEqual(failed(refusal));
      expect(readFileSync(file(root), "utf8")).toBe(before);
      expect(await cairn(root, ...args, "ls", owner)).toEqual(ok("1  a\n2  b\n"));
    }, 40_000);
  });

  // 已结束 (完成或废弃) 没封存: materials 只收 add, 别的列表命令都拒绝; 和封存一样在序号之前查
  describe.each([
    {
      name: "card material",
      args: ["card", "material"],
      key: "materials",
      file: cardJson,
      owner: "c1",
      finish: (state: string) => `UPDATE cards SET state = '${state}' WHERE id = 'C1'`,
      object: t("common.object.card"),
      id: "C1",
      command: "card material add",
      addable: true,
    },
    {
      name: "card acceptance",
      args: ["card", "acceptance"],
      key: "acceptance",
      file: cardJson,
      owner: "c1",
      finish: (state: string) => `UPDATE cards SET state = '${state}' WHERE id = 'C1'`,
      object: t("common.object.card"),
      id: "C1",
      command: "card material add",
      addable: false,
    },
    {
      name: "task material",
      args: ["task", "material"],
      key: "materials",
      file: taskJson,
      owner: "t1",
      finish: (state: string) => `UPDATE tasks SET state = '${state}' WHERE id = 'T1'`,
      object: t("common.object.task"),
      id: "T1",
      command: "task material add",
      addable: true,
    },
    {
      name: "task verification",
      args: ["task", "verification"],
      key: "verification",
      file: taskJson,
      owner: "t1",
      finish: (state: string) => `UPDATE tasks SET state = '${state}' WHERE id = 'T1'`,
      object: t("common.object.task"),
      id: "T1",
      command: "task material add",
      addable: false,
    },
  ])("finished: $name", ({ args, key, file, owner, finish, object, id, command, addable }) => {
    it.each(["done", "dropped"])(
      "%s: only materials take add; the rest is refused before the item number, ls still works",
      async (state) => {
        seed(file(root), { [key]: [stored(args.join(" "), "a"), stored(args.join(" "), "b")] });
        sql(finish(state));
        const before = readFileSync(file(root), "utf8");
        const refused = failed(t("common.refusal.onlyMaterialAdd", { object, id, state, command }));
        expect(await cairn(root, ...args, "modify", owner, "1", "x")).toEqual(refused);
        expect(await cairn(root, ...args, "rm", owner, "1")).toEqual(refused);
        expect(await cairn(root, ...args, "mv", owner, "2", "--to", "1")).toEqual(refused);
        expect(await cairn(root, ...args, "rm", owner, "9")).toEqual(refused);
        expect(readFileSync(file(root), "utf8")).toBe(before);
        if (addable) {
          expect(await cairn(root, ...args, "add", owner, "c")).toEqual(ok("1  a\n2  b\n3  c\n"));
          expect(JSON.parse(readFileSync(file(root), "utf8"))[key]).toEqual(
            ["a", "b", "c"].map((content) => stored(args.join(" "), content)),
          );
        } else {
          expect(await cairn(root, ...args, "add", owner, "c")).toEqual(refused);
          expect(readFileSync(file(root), "utf8")).toBe(before);
        }
        expect(await cairn(root, ...args, "ls", owner)).toEqual(
          ok(addable ? "1  a\n2  b\n3  c\n" : "1  a\n2  b\n"),
        );
      },
      40_000,
    );
  });

  describe("versions", () => {
    it("version material still takes every write on a released version", async () => {
      const file = versionJson("V1")(root);
      const material = async (...rest: string[]) =>
        await cairn(root, "version", "material", ...rest);
      seed(file, { materials: [{ source: "a" }, { source: "b" }] });
      expect(await material("add", "0.1.0", "c")).toEqual(ok("1  a\n2  b\n3  c\n"));
      expect(await material("modify", "0.1.0", "3", "d")).toEqual(ok("1  a\n2  b\n3  d\n"));
      expect(await material("mv", "0.1.0", "3", "--to", "1")).toEqual(ok("1  d\n2  a\n3  b\n"));
      expect(await material("rm", "0.1.0", "1")).toEqual(ok("1  a\n2  b\n"));
      expect(JSON.parse(readFileSync(file, "utf8")).materials).toEqual([
        { source: "a" },
        { source: "b" },
      ]);
    }, 40_000);

    // 已确认的版本, criteria 的任何改动都要先 unverify, 和已发布一样在序号之前查; materials 照旧
    it("version criteria refuses every write on a verified version before the item number; ls still works, materials still take writes", async () => {
      const file = versionJson("V2")(root);
      seed(file, { criteria: ["a", "b"], materials: [{ source: "m" }] });
      const db = openDb(cairnPaths(root).db);
      updateVersionVerified(db, "V2", true);
      db.close();
      const before = readFileSync(file, "utf8");
      const criteria = async (...rest: string[]) =>
        await cairn(root, "version", "criteria", ...rest);
      const refused = failed(t("common.refusal.unverifyVersionFirst", { number: "V2" }));
      expect(await criteria("add", "V2", "x")).toEqual(refused);
      expect(await criteria("modify", "V2", "1", "x")).toEqual(refused);
      expect(await criteria("rm", "V2", "1")).toEqual(refused);
      expect(await criteria("mv", "V2", "2", "--to", "1")).toEqual(refused);
      expect(await criteria("rm", "V2", "9")).toEqual(refused);
      expect(readFileSync(file, "utf8")).toBe(before);
      expect(await criteria("ls", "V2")).toEqual(ok("1  a\n2  b\n"));
      expect(await cairn(root, "version", "material", "add", "V2", "n")).toEqual(
        ok("1  m\n2  n\n"),
      );
      expect(await cairn(root, "version", "material", "rm", "V2", "1")).toEqual(ok("1  n\n"));
    }, 40_000);
  });

  it("writes no history: the history section of card show and task show stays the same", async () => {
    const db = openDb(cairnPaths(root).db);
    insertHistory(db, { kind: "card", objectId: "C1", from: "pool", to: "refining" });
    insertHistory(db, { kind: "task", objectId: "T1", from: "todo", to: "doing" });
    db.close();
    /** show 输出里从 heading 那一行到它下面第一个空行 */
    const history = async (heading: string, ...args: string[]) => {
      const lines = (await cairn(root, ...args)).stdout.split("\n");
      const start = lines.findIndex((line) => line.includes(heading));
      const end = lines.indexOf("", start);
      return lines.slice(start, end);
    };
    const count = () => {
      const check = openDb(cairnPaths(root).db);
      const n = check.prepare("SELECT count(*) FROM history").pluck().get();
      check.close();
      return n;
    };
    const cardHistory = async () =>
      await history(t("card.show.section.history"), "card", "show", "C1");
    const taskHistory = async () =>
      await history(t("task.show.section.history"), "task", "show", "T1");
    const cardBefore = await cardHistory();
    const taskBefore = await taskHistory();
    expect(cardBefore).toHaveLength(2);
    expect(taskBefore).toHaveLength(2);
    expect(count()).toBe(2);
    await cairn(root, "card", "material", "add", "C1", "a");
    await cairn(root, "card", "acceptance", "add", "C1", "a");
    await cairn(root, "task", "material", "add", "T1", "a");
    await cairn(root, "task", "verification", "add", "T1", "a");
    await cairn(root, "version", "criteria", "add", "V2", "a");
    expect(await cardHistory()).toEqual(cardBefore);
    expect(await taskHistory()).toEqual(taskBefore);
    expect(count()).toBe(2);
  }, 40_000);

  it("runs for an agent: the five new commands are allow by default", async () => {
    const agent = async (...args: string[]) =>
      await cairnWithEnv({ AI_AGENT: "test-agent" }, root, ...args);
    expect(await agent("card", "material", "add", "C1", "a")).toEqual(ok("1  a\n"));
    expect(await agent("card", "acceptance", "add", "C1", "a")).toEqual(ok("1  a\n"));
    expect(await agent("task", "material", "add", "T1", "a")).toEqual(ok("1  a\n"));
    expect(await agent("task", "verification", "add", "T1", "a")).toEqual(ok("1  a\n"));
    expect(await agent("version", "criteria", "add", "V2", "a")).toEqual(ok("1  a\n"));
  }, 40_000);
});
