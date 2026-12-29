import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { idSummary, releasedLines, startedLines } from "../src/cli/render/relations.ts";
import { DependencyTree } from "../src/cli/render/views/relations.tsx";
import { NO_WRAP, renderPage } from "../src/cli/render/views/shared/page.tsx";
import type { EndedOf, TitleOf } from "../src/services/briefs.ts";
import {
  addBlocker,
  addLinkTarget,
  releasedBy,
  removeBlocker,
  removeLinkTarget,
} from "../src/services/relations.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { addBlock, type DependencyNode, listBlockers } from "../src/store/db/blocks.ts";
import { type Db, initDb } from "../src/store/db/db.ts";
import { NotFoundError } from "../src/store/db/ids.ts";
import { getObjectId, listLinks } from "../src/store/db/links.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { insertLink } from "./utils/links.ts";

// 子进程外跑, 没有 TTY 时 picocolors 不上色; 这里强制上色, 比原始字符串, 颜色画错也会红
vi.mock("picocolors", async (importOriginal) => {
  const pc = await importOriginal<typeof import("picocolors")>();
  return { default: pc.createColors(true) };
});

// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 shared-parts.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const dim = (s: string) => `\x1b[2m${s}\x1b[22m`;
const blue = (s: string) => `\x1b[34m${s}\x1b[39m`;
const inverse = (s: string) => `\x1b[7m${s}\x1b[27m`;

// pool ls / box ls 依赖列和关联列的画法; 比原始返回值, 不经过 strip-ansi: 加了颜色就会红
describe("idSummary", () => {
  it("is empty for no ids", () => {
    expect(idSummary([])).toBe("");
  });

  it("lists one or two ids as they are", () => {
    expect(idSummary(["C3"])).toBe("C3");
    expect(idSummary(["C3", "T5"])).toBe("C3 T5");
  });

  it("keeps the first two and counts the rest as +N", () => {
    expect(idSummary(["C3", "T5", "C14"])).toBe("C3 T5 +1");
    expect(idSummary(["C3", "T5", "C14", "T9"])).toBe("C3 T5 +2");
  });
});

describe("DependencyTree", () => {
  const titles: Record<string, string> = {
    C1: "食材录入",
    C3: "菜谱列表滚动卡顿, 滑起来一顿一顿的, 往下拉到底再往上划就卡住",
    C5: "过期提醒推送",
    C8: "想要一个购物清单",
    T9: "补偿曝光",
  };
  const titleOf: TitleOf = (id) => titles[id] ?? null;
  const tree = [
    {
      id: "C1",
      children: [{ id: "C3", children: [{ id: "C5", children: [{ id: "C8", children: [] }] }] }],
    },
    { id: "T9", children: [{ id: "C5", children: [] }] },
  ];

  /** 画出依赖树, 不折行 */
  const draw = (roots: DependencyNode[], endedOf: EndedOf) =>
    renderPage(h(DependencyTree, { roots, currentId: "C5", titleOf, endedOf }), NO_WRAP);

  it("dims finished nodes as a whole line, no blue id, (Done) / (Dropped) after the cut title; tree lines and open nodes unchanged", () => {
    const endedOf: EndedOf = (id) =>
      (({ C1: "done", C3: "dropped", T9: "done" }) as const)[id] ?? null;
    expect(draw(tree, endedOf)).toBe(
      [
        `├─ ${dim(`C1 食材录入 (${t("card.state.done")})`)}`,
        `│  └─ ${dim(`C3 菜谱列表滚动卡顿, 滑起来一顿一顿的, 往下拉到底再往上划… (${t("card.state.dropped")})`)}`,
        `│     └─ ${inverse(" C5 过期提醒推送 ")}`,
        `│        └─ ${blue("C8")} 想要一个购物清单`,
        `└─ ${dim(`T9 补偿曝光 (${t("task.state.done")})`)}`,
        `   └─ ${inverse(" C5 过期提醒推送 ")}`,
      ].join("\n"),
    );
  });

  it("keeps the current object inverse with no suffix even when it has ended itself", () => {
    const endedOf: EndedOf = (id) => (id === "C5" ? "dropped" : null);
    expect(draw(tree, endedOf)).toBe(
      [
        `├─ ${blue("C1")} 食材录入`,
        `│  └─ ${blue("C3")} 菜谱列表滚动卡顿, 滑起来一顿一顿的, 往下拉到底再往上划…`,
        `│     └─ ${inverse(" C5 过期提醒推送 ")}`,
        `│        └─ ${blue("C8")} 想要一个购物清单`,
        `└─ ${blue("T9")} 补偿曝光`,
        `   └─ ${inverse(" C5 过期提醒推送 ")}`,
      ].join("\n"),
    );
  });

  it("keeps a title of 30 characters whole and cuts a longer one to 30, the last one is …", () => {
    const ten = "十个字的标题在这里了";
    const thirty = ten.repeat(3);
    const byId: Record<string, string> = {
      T1: ten,
      T2: thirty,
      T3: `${thirty}多`,
      T4: "👍".repeat(31),
    };
    const roots = Object.keys(byId).map((id) => ({ id, children: [] }));
    const out = renderPage(
      h(DependencyTree, {
        roots,
        currentId: "T9",
        titleOf: (id) => byId[id] ?? null,
        endedOf: () => null,
      }),
      NO_WRAP,
    );
    expect(out).toBe(
      [
        `├─ ${blue("T1")} ${ten}`,
        `├─ ${blue("T2")} ${thirty}`,
        `├─ ${blue("T3")} ${thirty.slice(0, 29)}…`,
        `└─ ${blue("T4")} ${"👍".repeat(29)}…`,
      ].join("\n"),
    );
  });

  it("shows only the id of a finished node whose title is gone", () => {
    const endedOf: EndedOf = (id) => (id === "C9" ? "done" : null);
    expect(draw([{ id: "C9", children: [{ id: "C5", children: [] }] }], endedOf)).toBe(
      [`└─ ${dim(`C9 (${t("card.state.done")})`)}`, `   └─ ${inverse(" C5 过期提醒推送 ")}`].join(
        "\n",
      ),
    );
  });
});

// 废弃、删除后不再被挡的: card drop / task drop / card rm / task rm 共用
// 只算没结束的; 删除不再拒绝, 删之前用它算提醒
describe("releasedBy", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-relations-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("lists, per object in the given order, what it blocks that has not ended, in insertion order; skips an object that blocks nothing open", () => {
    const blocker = createCard(db, root, { type: "story", title: "挡路" });
    const dropped = createCard(db, root, { type: "story", title: "废弃的" });
    const open = createCard(db, root, { type: "bug", title: "没结束的" });
    const parent = createCard(db, root, { type: "story", title: "开发中" });
    const done = createTask(db, root, { cardId: parent, title: "完成的" }, "en");
    const todo = createTask(db, root, { cardId: parent, title: "待开始" }, "en");
    db.prepare(`UPDATE cards SET state = 'dropped' WHERE id = ?`).run(dropped);
    db.prepare(`UPDATE tasks SET state = 'done' WHERE id = ?`).run(done);
    addBlock(db, dropped, blocker);
    addBlock(db, todo, blocker);
    addBlock(db, done, blocker);
    addBlock(db, open, blocker);
    addBlock(db, open, parent);
    addBlock(db, done, dropped);
    expect(releasedBy(db, [parent, blocker, dropped])).toEqual([
      { by: parent, ids: [open] },
      { by: blocker, ids: [todo, open] },
    ]);
    expect(releasedBy(db, [open])).toEqual([]);
  });
});

// 删除、废弃、退回待开始结果后面的提醒: 几行都整句黄色
describe("releasedLines and startedLines", () => {
  const yellow = (s: string) => `\x1b[33m${s}\x1b[39m`;

  it("releasedLines: one yellow line per object, is for one id and are for more", () => {
    expect(
      releasedLines([
        { by: "C4", ids: ["C7", "T9"] },
        { by: "T3", ids: ["C5"] },
      ]),
    ).toEqual([
      yellow(t("common.relations.released", { count: 2, ids: "C7, T9", blocker: "C4" })),
      yellow(t("common.relations.released", { count: 1, ids: "C5", blocker: "T3" })),
    ]);
    expect(releasedLines([])).toEqual([]);
  });

  it("startedLines: a yellow heading, then one yellow line per started object with its state; nothing when none started", () => {
    expect(
      startedLines("T1", [
        { id: "T2", state: "done" },
        { id: "T3", state: "doing" },
        { id: "C12", state: "developing" },
      ]),
    ).toEqual([
      yellow(t("common.relations.started", { blocker: "T1" })),
      yellow("T2 (done)"),
      yellow("T3 (doing)"),
      yellow("C12 (developing)"),
    ]);
    expect(startedLines("T1", [])).toEqual([]);
  });
});

// 依赖和关联的另一头, 编号形状规范化成大写存, 不是编号形状的原样
describe("relation targets are normalized", () => {
  let root: string;
  let db: Db;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), "cairn-relations-"));
    const paths = cairnPaths(root);
    mkdirSync(paths.dir);
    mkdirSync(paths.cards);
    db = initDb(paths.db);
    createCard(db, root, { type: "story", title: "a" });
    createCard(db, root, { type: "story", title: "b" });
  });

  afterEach(() => {
    db.close();
    rmSync(root, { recursive: true, force: true });
  });

  it("getObjectId returns the uppercase id; not-found errors show it; other shapes keep the input", () => {
    expect(getObjectId(db, "c2")).toBe("C2");
    expect(() => getObjectId(db, "c9")).toThrow(
      new NotFoundError("C9", t("common.store.cardNotFound", { id: "C9" })),
    );
    expect(() => getObjectId(db, "t9")).toThrow(
      new NotFoundError("T9", t("common.store.taskNotFound", { id: "T9" })),
    );
    expect(() => getObjectId(db, "foo")).toThrow(
      new Error(t("common.store.notCardOrTask", { reference: "foo" })),
    );
    expect(() => getObjectId(db, "e1")).toThrow(
      new Error(t("common.store.notCardOrTask", { reference: "e1" })),
    );
  });

  it("a lowercase blocker is stored and removed in uppercase", () => {
    expect(addBlocker(db, "Card", "C1", "c2")).toBe("C2");
    expect(listBlockers(db, "C1")).toEqual(["C2"]);
    expect(removeBlocker(db, "C1", "c2")).toBe("C2");
    expect(listBlockers(db, "C1")).toEqual([]);
  });

  it("removeBlocker keeps a non-id as typed in the error", () => {
    expect(() => removeBlocker(db, "C1", "foo")).toThrow(
      new Error(t("common.store.notBlocked", { blocked: "C1", blocker: "foo" })),
    );
  });

  it("a lowercase link target is stored and removed in uppercase; a URL is refused", () => {
    expect(addLinkTarget(db, "C1", "c2")).toBe("C2");
    expect(() => addLinkTarget(db, "C1", "https://X.y/Z")).toThrow(
      new Error(t("common.store.notCardOrTask", { reference: "https://X.y/Z" })),
    );
    expect(listLinks(db, "C1")).toEqual(["C2"]);
    expect(removeLinkTarget(db, "C1", "c2")).toBe("C2");
    expect(listLinks(db, "C1")).toEqual([]);
  });

  describe("links between two sides", () => {
    beforeEach(() => {
      createCard(db, root, { type: "story", title: "c" });
      createCard(db, root, { type: "story", title: "d" });
      createTask(db, root, { cardId: "C1", title: "t" }, "en");
    });

    it("a link is seen from both sides, own ones first, each in the order they were added", () => {
      addLinkTarget(db, "C3", "C1");
      addLinkTarget(db, "C1", "C4");
      addLinkTarget(db, "C2", "C1");
      addLinkTarget(db, "C1", "T1");
      expect(listLinks(db, "C1")).toEqual(["C4", "T1", "C3", "C2"]);
      expect(["C2", "C3", "C4", "T1"].map((id) => listLinks(db, id))).toEqual([
        ["C1"],
        ["C1"],
        ["C1"],
        ["C1"],
      ]);
    });

    it("a link added from one side is refused and can be removed from the other", () => {
      addLinkTarget(db, "C1", "T1");
      expect(() => addLinkTarget(db, "T1", "C1")).toThrow(
        new Error(t("common.store.alreadyLinked", { id: "T1", target: "C1" })),
      );
      removeLinkTarget(db, "T1", "C1");
      expect([listLinks(db, "C1"), listLinks(db, "T1")]).toEqual([[], []]);
      expect(() => removeLinkTarget(db, "C1", "T1")).toThrow(
        new Error(t("common.store.notLinked", { id: "C1", target: "T1" })),
      );
    });

    it("a pair linked from both sides in old data is one link: listed once, refused again, removed together", () => {
      const count = () => db.prepare("SELECT count(*) FROM links").pluck().get();
      for (const [from, other] of [
        ["C1", "C2"],
        ["C2", "C1"],
      ] as const) {
        addLinkTarget(db, "C1", "C3");
        insertLink(db, "C1", "C2");
        insertLink(db, "C2", "C1");
        expect([listLinks(db, "C1"), listLinks(db, "C2")]).toEqual([["C3", "C2"], ["C1"]]);
        expect(() => addLinkTarget(db, from, other)).toThrow(
          new Error(t("common.store.alreadyLinked", { id: from, target: other })),
        );
        removeLinkTarget(db, from, other);
        expect([listLinks(db, "C1"), listLinks(db, "C2")]).toEqual([["C3"], []]);
        // 和别人的那条还在
        expect(count()).toBe(1);
        removeLinkTarget(db, "C1", "C3");
      }
    });
  });
});
