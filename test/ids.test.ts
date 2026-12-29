import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard, createTask } from "../src/store/create.ts";
import { findCard, getRowById } from "../src/store/db/cards.ts";
import { type Db, initDb } from "../src/store/db/db.ts";
import { type IdKind, NotFoundError, nextId, normalizeId, peekId } from "../src/store/db/ids.ts";
import { findTask, getTaskById } from "../src/store/db/tasks.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";

describe("nextId", () => {
  let dir: string;
  let db: Db;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-ids-"));
    db = initDb(join(dir, "cairn.db"));
  });

  afterEach(() => {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  });

  it("hands out C1, C2, C3 on a fresh database", () => {
    expect([nextId(db, "card"), nextId(db, "card"), nextId(db, "card")]).toEqual([
      "C1",
      "C2",
      "C3",
    ]);
  });

  it("counts each kind separately without zero padding", () => {
    nextId(db, "card");
    expect(nextId(db, "task")).toBe("T1");
    expect(nextId(db, "epic")).toBe("E1");
    expect(nextId(db, "version")).toBe("V1");
    expect(nextId(db, "card")).toBe("C2");
  });

  it("advances counters.next by exactly one", () => {
    nextId(db, "task");
    const rows = db.prepare("SELECT kind, next FROM counters ORDER BY kind").all();
    expect(rows).toEqual([
      { kind: "card", next: 1 },
      { kind: "epic", next: 1 },
      { kind: "task", next: 2 },
      { kind: "version", next: 1 },
    ]);
  });

  it("peekId reads the next ID without handing it out", () => {
    nextId(db, "version");
    expect(peekId(db, "version")).toBe("V2");
    expect(peekId(db, "version")).toBe("V2");
    expect(nextId(db, "version")).toBe("V2");
  });

  it("throws when the counter row is missing", () => {
    db.prepare("DELETE FROM counters WHERE kind = 'epic'").run();
    expect(() => nextId(db, "epic")).toThrow(
      new Error(t("common.store.noCounter", { kind: "epic" })),
    );
    expect(() => peekId(db, "epic")).toThrow(
      new Error(t("common.store.noCounter", { kind: "epic" })),
    );
    expect(() => nextId(db, "nope" as IdKind)).toThrow(
      new Error(t("common.store.noCounter", { kind: "nope" })),
    );
  });
});

describe("normalizeId", () => {
  it("uppercases lowercase card, task and version ids", () => {
    expect(normalizeId("c5")).toBe("C5");
    expect(normalizeId("t12")).toBe("T12");
    expect(normalizeId("v3")).toBe("V3");
  });

  it("leaves uppercase ids as they are", () => {
    expect(normalizeId("C5")).toBe("C5");
    expect(normalizeId("T12")).toBe("T12");
  });

  it("returns anything that is not shaped like a card, task or version id unchanged", () => {
    expect(normalizeId("foo")).toBe("foo");
    expect(normalizeId("e1")).toBe("e1");
    expect(normalizeId("c5a")).toBe("c5a");
    expect(normalizeId("tc5")).toBe("tc5");
    expect(normalizeId("c")).toBe("c");
    expect(normalizeId("0.1.0")).toBe("0.1.0");
    expect(normalizeId("v1.0")).toBe("v1.0");
  });
});

// 规范化在存储层的查询函数里, 用例层直接调用时也有保护
describe("lookups by id", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-ids-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
    createCard(db, root, { type: "story", title: "a" });
    createTask(db, root, { cardId: "C1", title: "t" }, "en");
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("findCard and getRowById find a lowercase id; a missing one is reported in uppercase", () => {
    expect(findCard(db, "c1")?.id).toBe("C1");
    expect(getRowById(db, "c1").id).toBe("C1");
    expect(findCard(db, "c9")).toBeUndefined();
    expect(() => getRowById(db, "c9")).toThrow(
      new NotFoundError("C9", t("common.store.cardNotFound", { id: "C9" })),
    );
    expect(() => getRowById(db, "foo")).toThrow(
      new NotFoundError("foo", t("common.store.cardNotFound", { id: "foo" })),
    );
  });

  it("findTask and getTaskById find a lowercase id; a missing one is reported in uppercase", () => {
    expect(findTask(db, "t1")?.id).toBe("T1");
    expect(getTaskById(db, "t1").id).toBe("T1");
    expect(findTask(db, "t9")).toBeUndefined();
    expect(() => getTaskById(db, "t9")).toThrow(
      new NotFoundError("T9", t("common.store.taskNotFound", { id: "T9" })),
    );
    expect(() => getTaskById(db, "foo")).toThrow(
      new NotFoundError("foo", t("common.store.taskNotFound", { id: "foo" })),
    );
  });
});
