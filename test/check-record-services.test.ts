import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  addCheckRecord,
  checkOwnerName,
  checkRecordAccess,
  checkRecordsOf,
  editCheckRecord,
  nextRoundOf,
  readCheckRecord,
  readToCheck,
} from "../src/services/check-records.ts";
import type { Ctx } from "../src/services/context.ts";
import { mergeVersion } from "../src/services/versions.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import type { HistoryKind } from "../src/store/db/history.ts";
import { NotFoundError } from "../src/store/db/ids.ts";
import { cairnPaths, cardPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { refusalOf } from "./utils/refused.ts";

// 核对记录的用例: 列出、读一轮、加一轮、改最后一轮, 卡片、Task、版本各来一遍

const KINDS = ["card", "task", "version"] as const;
const IDS: Record<HistoryKind, string> = { card: "C1", task: "T1", version: "V1" };

describe("check records of a card, a task and a version", () => {
  let fakeProject: FakeProject;
  let root: string;
  let db: Db;
  let ctx: Ctx;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 12, 0) });
    fakeProject = fakeInit();
    root = fakeProject.root;
    db = openDb(cairnPaths(root).db);
    ctx = { db, root, home: fakeProject.base };
    createCard(db, root, { type: "story", title: "登录页改版" });
    createTask(db, root, { cardId: "C1", title: "表单" }, "en");
    createVersion(db, root, { type: "y", gates: [] });
  });

  afterEach(() => {
    vi.useRealTimers();
    db.close();
    fakeProject.cleanup();
    initI18n("en");
  });

  const checksOf = (kind: HistoryKind): string => {
    switch (kind) {
      case "card":
        return cardPaths(root, "C1").checks;
      case "task":
        return taskPaths(root, "C1", "T1").checks;
      case "version":
        return versionPaths(root, "V1").checks;
    }
  };

  /** 直接写一份文件, 返回路径 */
  const put = (dir: string, file: string, text = "随便写的") => {
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, file), text);
    return join(dir, file);
  };

  const read = (path: string) => readFileSync(path, "utf8");

  /** 读出目录里每个文件的内容, 用来证明文件没变 */
  const contents = (dir: string) =>
    existsSync(dir)
      ? Object.fromEntries(
          readdirSync(dir)
            .sort()
            .map((name) => [name, read(join(dir, name))]),
        )
      : null;

  const release = (id: string) =>
    db
      .prepare(
        "UPDATE versions SET number = '0.1.0', verified_at = ?, released_at = ? WHERE id = ?",
      )
      .run("2026-12-24T00:00:00Z", "2026-12-24T00:00:00Z", id);

  /** 把对象摆成不能加、不能改的样子 */
  const end = (kind: HistoryKind, how: "done" | "dropped" | "locked" | "released") => {
    if (how === "released") {
      release(IDS[kind]);
      return;
    }
    const table = kind === "card" ? "cards" : "tasks";
    if (how === "locked") db.prepare(`UPDATE ${table} SET locked = 1, state = 'done'`).run();
    else db.prepare(`UPDATE ${table} SET state = ?`).run(how);
  };

  // 每种结束的样子和抛的错
  const ENDED = [
    ...(["card", "task"] as const).flatMap((kind) =>
      (["done", "dropped", "locked"] as const).map((how) => ({ kind, how })),
    ),
    { kind: "version", how: "released" } as const,
  ];

  /** 核对抛的错: 已结束的是 onlyMaterialAdd, 封存、已发布的是一句话 */
  const expectRefused = (kind: HistoryKind, how: string, run: () => unknown) => {
    if (how === "done" || how === "dropped") {
      const label = kind === "card" ? "Card" : "Task";
      expect(refusalOf(run).refusal).toEqual({
        kind: "onlyMaterialAdd",
        label,
        id: IDS[kind],
        state: how,
      });
      return;
    }
    const message = {
      card: t("card.locked", { id: "C1" }),
      task: t("task.locked", { id: "T1" }),
      version: t("version.isReleased", { number: "0.1.0" }),
    }[kind];
    expect(run).toThrow(new Error(message));
  };

  // 换行、首尾空白都原样写进去
  const text = "\n# 第 1 轮\r\n  末尾有空白  \n\n";

  describe("addCheckRecord", () => {
    it.each(KINDS)("%s: writes the text as it is and returns the round", (kind) => {
      const path = join(checksOf(kind), "2026-12-24-round-1.md");
      expect(addCheckRecord(ctx, kind, IDS[kind].toLowerCase(), text)).toEqual({
        id: IDS[kind],
        path,
        round: 1,
      });
      expect(contents(checksOf(kind))).toEqual({ "2026-12-24-round-1.md": text });
    });

    it.each(KINDS)("%s: with round 2 already there writes round 3", (kind) => {
      put(checksOf(kind), "2026-12-22-round-1.md", "一");
      put(checksOf(kind), "2026-12-23-round-2.md", "二");
      expect(addCheckRecord(ctx, kind, IDS[kind], "三")).toEqual({
        id: IDS[kind],
        path: join(checksOf(kind), "2026-12-24-round-3.md"),
        round: 3,
      });
      expect(contents(checksOf(kind))).toEqual({
        "2026-12-22-round-1.md": "一",
        "2026-12-23-round-2.md": "二",
        "2026-12-24-round-3.md": "三",
      });
    });

    it("writes an empty text as well", () => {
      const { path } = addCheckRecord(ctx, "card", "C1", "");
      expect(read(path)).toBe("");
    });

    it.each(ENDED)("$how $kind: refused, checks/ is not made", ({ kind, how }) => {
      end(kind, how);
      expectRefused(kind, how, () => addCheckRecord(ctx, kind, IDS[kind], text));
      expect(contents(checksOf(kind))).toBeNull();
    });

    it("throws when the object does not exist", () => {
      expect(() => addCheckRecord(ctx, "card", "C9", text)).toThrow(
        new NotFoundError("C9", t("common.store.cardNotFound", { id: "C9" })),
      );
    });
  });

  describe("checkRecordAccess", () => {
    it.each(KINDS)("%s: can be added and edited while it is open", (kind) => {
      expect(checkRecordAccess(ctx, kind, IDS[kind])).toEqual({ can: "all" });
    });

    it.each(ENDED)("$how $kind: cannot", ({ kind, how }) => {
      end(kind, how);
      const can = how === "done" || how === "dropped" ? "add" : "none";
      expect(checkRecordAccess(ctx, kind, IDS[kind])).toEqual({ can, lock: how });
    });

    it("a verified version can still be added to and edited", () => {
      db.prepare("UPDATE versions SET verified_at = '2026-12-24T00:00:00Z'").run();
      expect(checkRecordAccess(ctx, "version", "V1")).toEqual({ can: "all" });
      const { path } = addCheckRecord(ctx, "version", "V1", "一");
      const ref = { file: "2026-12-24-round-1.md" };
      expect(editCheckRecord(ctx, "version", "V1", ref, "一", "改过")).toEqual({
        kind: "done",
        value: { id: "V1", path, round: 1 },
      });
      expect(read(path)).toBe("改过");
    });
  });

  describe("readToCheck", () => {
    /** 给 JSON 文件加几个字段 */
    const fill = (file: string, fields: object) =>
      writeFileSync(file, JSON.stringify({ ...JSON.parse(read(file)), ...fields }));
    const items = ["测试全过", { tag: "手测", text: "看 /tmp/a.md" }];

    it("a card is checked against its acceptance criteria", () => {
      expect(readToCheck(ctx, "card", "C1")).toEqual({ items: [] });
      fill(cardPaths(root, "C1").json, { acceptance: items });
      expect(readToCheck(ctx, "card", "C1")).toEqual({ items });
    });

    it("a task is checked against its verification", () => {
      expect(readToCheck(ctx, "task", "T1")).toEqual({ items: [] });
      fill(taskPaths(root, "C1", "T1").json, { verification: items });
      expect(readToCheck(ctx, "task", "T1")).toEqual({ items });
    });

    it("a version is checked against its success criteria, or the goal without any", () => {
      const { json } = versionPaths(root, "V1");
      expect(readToCheck(ctx, "version", "V1")).toEqual({ goal: "" });
      fill(json, { goal: "能登录" });
      expect(readToCheck(ctx, "version", "V1")).toEqual({ goal: "能登录" });
      fill(json, { criteria: [] });
      expect(readToCheck(ctx, "version", "V1")).toEqual({ goal: "能登录" });
      fill(json, { criteria: items });
      expect(readToCheck(ctx, "version", "V1")).toEqual({ items });
    });
  });

  it("checkOwnerName: the ID, or the number of a released version", () => {
    expect(KINDS.map((kind) => checkOwnerName(ctx, kind, IDS[kind].toLowerCase()))).toEqual([
      "C1",
      "T1",
      "V1",
    ]);
    release("V1");
    expect(checkOwnerName(ctx, "version", "V1")).toBe("0.1.0");
  });

  describe("checkRecordsOf", () => {
    it.each(KINDS)("%s: gives nothing without checks/", (kind) => {
      expect(checkRecordsOf(ctx, kind, IDS[kind])).toEqual([]);
      expect(existsSync(checksOf(kind))).toBe(false);
    });

    it.each(KINDS)("%s: gives the round and the date, only the name when it has none", (kind) => {
      const other = put(checksOf(kind), "手写的.md");
      const second = put(checksOf(kind), "2026-12-23-round-2.md");
      const first = put(checksOf(kind), "2026-12-22-round-1.md");
      expect(checkRecordsOf(ctx, kind, IDS[kind].toLowerCase())).toEqual([
        { file: "2026-12-23-round-2.md", path: second, round: 2, date: "2026-12-23" },
        { file: "2026-12-22-round-1.md", path: first, round: 1, date: "2026-12-22" },
        { file: "手写的.md", path: other, name: "手写的.md" },
      ]);
    });

    it.each(ENDED)("$how $kind: still listed and read", ({ kind, how }) => {
      const { path } = addCheckRecord(ctx, kind, IDS[kind], text);
      const listed = { file: "2026-12-24-round-1.md", path, round: 1, date: "2026-12-24" };
      end(kind, how);
      expect(checkRecordsOf(ctx, kind, IDS[kind])).toEqual([listed]);
      expect(readCheckRecord(ctx, kind, IDS[kind], { file: listed.file })).toEqual({
        ...listed,
        text,
        last: true,
      });
    });

    it("a released version is found by its number too", () => {
      addCheckRecord(ctx, "version", "V1", text);
      release("V1");
      expect(checkRecordsOf(ctx, "version", "0.1.0")).toEqual(checkRecordsOf(ctx, "version", "V1"));
      expect(checkRecordsOf(ctx, "version", "0.1.0")).toHaveLength(1);
    });
  });

  describe("records merged in from another version", () => {
    const file = "2026-12-24-round-1.md";
    let own: string;
    let merged: string;

    beforeEach(() => {
      createVersion(db, root, { type: "z", gates: [] });
      own = addCheckRecord(ctx, "version", "V1", "V1 的").path;
      const before = addCheckRecord(ctx, "version", "V2", "V2 的").path;
      put(dirname(before), "手写的.md");
      const { dir } = mergeVersion(ctx, "V2", "V1");
      merged = join(dir, "checks");
    });

    it("come after its own and carry the version they were written for", () => {
      const round = { file, round: 1, date: "2026-12-24" };
      expect(checkRecordsOf(ctx, "version", "V1")).toEqual([
        { ...round, path: own },
        { ...round, path: join(merged, file), from: "V2" },
        { file: "手写的.md", path: join(merged, "手写的.md"), name: "手写的.md", from: "V2" },
      ]);
    });

    it("two records of the same name are told apart by from", () => {
      expect(readCheckRecord(ctx, "version", "V1", { file })).toMatchObject({
        text: "V1 的",
        path: own,
        last: true,
      });
      expect(readCheckRecord(ctx, "version", "V1", { file, from: "V2" })).toMatchObject({
        text: "V2 的",
        path: join(merged, file),
        from: "V2",
        last: false,
      });
    });

    it("cannot be edited, and do not count for the next round", () => {
      const before = contents(merged);
      expect(() =>
        editCheckRecord(ctx, "version", "V1", { file, from: "V2" }, "V2 的", "改过"),
      ).toThrow(new Error(t("web.checkRecord.notLast", { round: 1 })));
      expect(contents(merged)).toEqual(before);
      expect(nextRoundOf(ctx, "version", "V1")).toEqual({ round: 2, date: "2026-12-24" });
    });

    it("are not found under a version they do not come from", () => {
      expect(() => readCheckRecord(ctx, "version", "V1", { file, from: "V3" })).toThrow(
        new NotFoundError(file, t("web.error.notFound", { id: file })),
      );
      expect(() => readCheckRecord(ctx, "version", "V1", { file: "手写的.md" })).toThrow(
        new NotFoundError("手写的.md", t("web.error.notFound", { id: "手写的.md" })),
      );
    });
  });

  describe("readCheckRecord", () => {
    it.each(KINDS)("%s: only the largest round is the last one", (kind) => {
      const checks = checksOf(kind);
      put(checks, "2026-12-24-round-1.md", "一");
      const path = put(checks, "2026-12-23-round-2.md", text);
      put(checks, "手写的.md", "手写");
      const readOne = (file: string) => readCheckRecord(ctx, kind, IDS[kind], { file });
      expect(readOne("2026-12-23-round-2.md")).toEqual({
        file: "2026-12-23-round-2.md",
        path,
        round: 2,
        date: "2026-12-23",
        text,
        last: true,
      });
      expect(readOne("2026-12-24-round-1.md")).toMatchObject({ text: "一", last: false });
      expect(readOne("手写的.md")).toEqual({
        file: "手写的.md",
        path: join(checks, "手写的.md"),
        name: "手写的.md",
        text: "手写",
        last: false,
      });
    });

    it.each(KINDS)(
      "%s: of three rounds only the latest can be edited, the next is round 4",
      (kind) => {
        for (const each of ["一", "二", "三"]) addCheckRecord(ctx, kind, IDS[kind], each);
        const files = checkRecordsOf(ctx, kind, IDS[kind]).map(({ file }) => file);
        expect(files).toEqual([3, 2, 1].map((round) => `2026-12-24-round-${round}.md`));
        const lasts = files.map((file) => readCheckRecord(ctx, kind, IDS[kind], { file }).last);
        expect(lasts).toEqual([true, false, false]);
        const [third, , first] = files as [string, string, string];
        editCheckRecord(ctx, kind, IDS[kind], { file: third }, "三", "三改过");
        expect(readCheckRecord(ctx, kind, IDS[kind], { file: third }).text).toBe("三改过");
        expect(() =>
          editCheckRecord(ctx, kind, IDS[kind], { file: first }, "一", "一改过"),
        ).toThrow(new Error(t("web.checkRecord.notLast", { round: 1 })));
        expect(addCheckRecord(ctx, kind, IDS[kind], "四").round).toBe(4);
      },
    );

    it("a record without a round is never the last one, even when it is alone", () => {
      put(checksOf("card"), "手写的.md");
      expect(readCheckRecord(ctx, "card", "C1", { file: "手写的.md" }).last).toBe(false);
    });

    it.each([
      { kind: "card", file: "2026-12-24-round-9.md" },
      { kind: "card", file: "../card.json" },
      { kind: "task", file: "../task.json" },
      { kind: "version", file: "../version.json" },
    ] as const)("$kind: $file is not found, for reading and for editing", ({ kind, file }) => {
      addCheckRecord(ctx, kind, IDS[kind], text);
      const missing = new NotFoundError(file, t("web.error.notFound", { id: file }));
      expect(() => readCheckRecord(ctx, kind, IDS[kind], { file })).toThrow(missing);
      expect(() => editCheckRecord(ctx, kind, IDS[kind], { file }, text, "改过")).toThrow(missing);
      try {
        readCheckRecord(ctx, kind, IDS[kind], { file });
      } catch (error) {
        expect((error as NotFoundError).id).toBe(file);
      }
    });
  });

  describe("nextRoundOf", () => {
    it.each(KINDS)("%s: gives the round and today, makes nothing", (kind) => {
      expect(nextRoundOf(ctx, kind, IDS[kind])).toEqual({ round: 1, date: "2026-12-24" });
      expect(existsSync(checksOf(kind))).toBe(false);
      put(checksOf(kind), "2026-12-20-round-4.md");
      expect(nextRoundOf(ctx, kind, IDS[kind])).toEqual({ round: 5, date: "2026-12-24" });
    });
  });

  describe("editCheckRecord", () => {
    const file = "2026-12-23-round-2.md";

    /** 摆好两轮和一份手写的, 返回 checks/ */
    const putRounds = (kind: HistoryKind) => {
      const checks = checksOf(kind);
      put(checks, "2026-12-22-round-1.md", "一");
      put(checks, file, "二");
      put(checks, "手写的.md", "手写");
      return checks;
    };

    it.each(KINDS)("%s: rewrites the last round, the file name stays", (kind) => {
      const checks = putRounds(kind);
      const id = IDS[kind].toLowerCase();
      expect(editCheckRecord(ctx, kind, id, { file }, "二", text)).toEqual({
        kind: "done",
        value: { id: IDS[kind], path: join(checks, file), round: 2 },
      });
      expect(contents(checks)).toEqual({
        "2026-12-22-round-1.md": "一",
        [file]: text,
        "手写的.md": "手写",
      });
    });

    it.each(KINDS)(
      "%s: the text changed elsewhere: not written, returns it as it is now",
      (kind) => {
        const checks = putRounds(kind);
        put(checks, file, "别处改的\n");
        const before = contents(checks);
        const edit = (seen: string) =>
          editCheckRecord(ctx, kind, IDS[kind], { file }, seen, "我写的");
        expect(edit("二")).toEqual({ kind: "changed", now: "别处改的\n" });
        expect(contents(checks)).toEqual(before);
        // 只差一个换行也算不一样
        expect(edit("别处改的")).toEqual({ kind: "changed", now: "别处改的\n" });
        expect(edit("别处改的\n").kind).toBe("done");
        expect(read(join(checks, file))).toBe("我写的");
      },
    );

    it.each(["en", "zh-CN"] as const)(
      "%s: an earlier round or a hand-named file is refused",
      (l) => {
        initI18n(l);
        const checks = putRounds("card");
        const before = contents(checks);
        const edit = (name: string, seen: string) => () =>
          editCheckRecord(ctx, "card", "C1", { file: name }, seen, "改过");
        const notLast = new Error(t("web.checkRecord.notLast", { round: 1 }));
        expect(edit("2026-12-22-round-1.md", "一")).toThrow(notLast);
        // 先查是不是最后一轮, 再比内容
        expect(edit("2026-12-22-round-1.md", "看到的不一样")).toThrow(notLast);
        expect(edit("手写的.md", "手写")).toThrow(
          new Error(t("web.checkRecord.fileNotLast", { file: "手写的.md" })),
        );
        expect(contents(checks)).toEqual(before);
      },
    );

    it("a round was added elsewhere while editing: refused", () => {
      const checks = putRounds("task");
      addCheckRecord(ctx, "task", "T1", "三");
      const before = contents(checks);
      expect(() => editCheckRecord(ctx, "task", "T1", { file }, "二", "改过")).toThrow(
        new Error(t("web.checkRecord.notLast", { round: 2 })),
      );
      expect(contents(checks)).toEqual(before);
    });

    it.each(ENDED)("$how $kind: refused before anything else, not written", ({ kind, how }) => {
      const checks = putRounds(kind);
      const before = contents(checks);
      end(kind, how);
      for (const name of [file, "2026-12-22-round-1.md", "没有的.md"]) {
        expectRefused(kind, how, () =>
          editCheckRecord(ctx, kind, IDS[kind], { file: name }, "二", "改过"),
        );
      }
      expect(contents(checks)).toEqual(before);
    });
  });
});
