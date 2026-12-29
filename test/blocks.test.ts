import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addBlock,
  dependencyTree,
  endedState,
  listBlocked,
  listBlockers,
  listOpenBlocked,
  listOpenBlockers,
  removeBlock,
} from "../src/store/db/blocks.ts";
import { type Db, initDb } from "../src/store/db/db.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";

// blocks 的编号没有外键, 不用先建卡片; 挡路者要看状态, 那几条用例用 put 摆好卡片和 Task

describe("blocks", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-blocks-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("adds, lists in insertion order, and removes", () => {
    addBlock(db, "C1", "C2");
    addBlock(db, "C1", "T3");
    expect(listBlockers(db, "C1")).toEqual(["C2", "T3"]);
    removeBlock(db, "C1", "C2");
    expect(listBlockers(db, "C1")).toEqual(["T3"]);
    expect(() => removeBlock(db, "C1", "C2")).toThrow(
      new Error(t("common.store.notBlocked", { blocked: "C1", blocker: "C2" })),
    );
    expect(() => addBlock(db, "C1", "T3")).toThrow(
      new Error(t("common.store.alreadyBlocked", { blocked: "C1", blocker: "T3" })),
    );
  });

  it("lists what an object blocks, in insertion order", () => {
    addBlock(db, "C1", "C9");
    addBlock(db, "T3", "C9");
    expect(listBlocked(db, "C9")).toEqual(["C1", "T3"]);
    expect(listBlocked(db, "C1")).toEqual([]);
  });

  it("builds the dependency chain top-down: upstream roots, the object itself, then what it blocks", () => {
    expect(dependencyTree(db, "C1")).toEqual([]);
    // C4 ← C3 ← C1 ← C2, and T5 ← C1; C1 also blocks T8 (through C2 is not a path, T8 is direct)
    addBlock(db, "C1", "C3");
    addBlock(db, "C3", "C4");
    addBlock(db, "C2", "C1");
    addBlock(db, "C1", "T5");
    addBlock(db, "T8", "C1");
    const node = (id: string, ...children: ReturnType<typeof dependencyTree>) => ({ id, children });
    expect(dependencyTree(db, "C1")).toEqual([
      node("C4", node("C3", node("C1", node("C2"), node("T8")))),
      node("T5", node("C1")), // 第二次出现, 下游不再画
    ]);
    // 最上游自己: 根就是它, 往下是整条链
    expect(dependencyTree(db, "C4")).toEqual([
      node("C4", node("C3", node("C1", node("C2"), node("T8")))),
    ]);
    // 最下游: 一路上溯, 自己是叶子
    expect(dependencyTree(db, "C2")).toEqual([
      node("C4", node("C3", node("C1", node("C2")))),
      node("T5", node("C1", node("C2"))),
    ]);
  });

  it("refuses a direct cycle and a longer one, naming the chain", () => {
    addBlock(db, "C1", "C2");
    expect(() => addBlock(db, "C2", "C1")).toThrow(
      new Error(
        t("common.store.blockCycle", { blocked: "C2", blocker: "C1", chain: "C1 ← C2 ← C1" }),
      ),
    );
    addBlock(db, "C2", "C3");
    addBlock(db, "C3", "T4");
    expect(() => addBlock(db, "T4", "C1")).toThrow(
      new Error(
        t("common.store.blockCycle", {
          blocked: "T4",
          blocker: "C1",
          chain: "C1 ← C2 ← C3 ← T4 ← C1",
        }),
      ),
    );
    // 不成环的照常加
    expect(() => addBlock(db, "C1", "C9")).not.toThrow();
  });

  /** 摆好一张卡片或一个 Task 的状态; Task 挂在 C100 下面 */
  function put(id: string, state: string): void {
    const at = "2026-10-24T00:00:00Z";
    if (id.startsWith("T")) {
      db.prepare(
        "INSERT OR IGNORE INTO cards (id, state, created_at, updated_at) VALUES ('C100', 'developing', ?, ?)",
      ).run(at, at);
      db.prepare(
        "INSERT INTO tasks (id, card_id, state, created_at, updated_at) VALUES (?, 'C100', ?, ?, ?)",
      ).run(id, state, at, at);
    } else {
      db.prepare("INSERT INTO cards (id, state, created_at, updated_at) VALUES (?, ?, ?, ?)").run(
        id,
        state,
        at,
        at,
      );
    }
  }

  const setState = (id: string, state: string) =>
    db
      .prepare(`UPDATE ${id.startsWith("T") ? "tasks" : "cards"} SET state = ? WHERE id = ?`)
      .run(state, id);

  it("tells done, dropped and not ended apart; a missing object counts as not ended", () => {
    put("C1", "done");
    put("C2", "dropped");
    put("C3", "validating");
    put("T1", "done");
    put("T2", "dropped");
    put("T3", "verifying");
    expect(
      ["C1", "C2", "C3", "T1", "T2", "T3", "C9", "T9"].map((id) => endedState(db, id)),
    ).toEqual(["done", "dropped", null, "done", "dropped", null, null, null]);
  });

  it("open blockers: not ended ones block, a dropped one lets go without its upstream taking over", () => {
    // C5 ← C3 ← C2
    put("C5", "discussing");
    put("C3", "pool");
    put("C2", "pool");
    addBlock(db, "C5", "C3");
    addBlock(db, "C3", "C2");
    expect(listOpenBlockers(db, "C5")).toEqual(["C3"]);
    setState("C3", "dropped");
    expect(listOpenBlockers(db, "C5")).toEqual([]);
    expect(listOpenBlockers(db, "C3")).toEqual(["C2"]);
  });

  it("open blockers: a done one lets go, its upstream does not count", () => {
    put("C5", "discussing");
    put("C3", "done");
    put("C2", "pool");
    addBlock(db, "C5", "C3");
    addBlock(db, "C3", "C2");
    expect(listOpenBlockers(db, "C5")).toEqual([]);
  });

  it("open blockers: tasks and cards follow the same rule", () => {
    // T3 ← T1 ← C2, T1 废弃
    put("T3", "todo");
    put("T1", "dropped");
    put("C2", "developing");
    addBlock(db, "T3", "T1");
    addBlock(db, "T1", "C2");
    expect(listOpenBlockers(db, "T3")).toEqual([]);
  });

  it("open blockers: only direct blockers not ended, in insertion order", () => {
    // C5 依次被 C3、C6、T7、C4 挡; C3 废弃且被 C2 挡; C4 已完成
    put("C5", "discussing");
    put("C3", "dropped");
    put("C6", "ready");
    put("T7", "doing");
    put("C4", "done");
    put("C2", "pool");
    addBlock(db, "C5", "C3");
    addBlock(db, "C5", "C6");
    addBlock(db, "C5", "T7");
    addBlock(db, "C5", "C4");
    addBlock(db, "C3", "C2");
    expect(listOpenBlockers(db, "C5")).toEqual(["C6", "T7"]);
  });

  it("open blocked: what it blocks and is not ended, in insertion order", () => {
    // C3 依次挡着 C7、T2、C5、T4、C6; C5 已完成, T4 已废弃
    put("C3", "dropped");
    put("C7", "ready");
    put("T2", "todo");
    put("C5", "done");
    put("T4", "dropped");
    put("C6", "pool");
    addBlock(db, "C7", "C3");
    addBlock(db, "T2", "C3");
    addBlock(db, "C5", "C3");
    addBlock(db, "T4", "C3");
    addBlock(db, "C6", "C3");
    expect(listOpenBlocked(db, "C3")).toEqual(["C7", "T2", "C6"]);
    expect(listOpenBlocked(db, "C7")).toEqual([]);
  });
});
