import { describe, expect, it } from "vitest";
import type { GateItem } from "../src/domain/gates.ts";
import { insertGate, moveGate, removeGate, renameGate, setCheck } from "../src/domain/gates.ts";
import { t } from "../src/utils/i18n.ts";

// 三项的清单: 1. ✓ 手动回归  2. ○ 真机回归  3. ○ 提审
function gates(): GateItem[] {
  return [
    { item: "手动回归", check: true },
    { item: "真机回归", check: false },
    { item: "提审", check: false },
  ];
}

const names = (list: GateItem[]) => list.map((g) => g.item);

/** 位置超出范围的报错 */
const outOfRange = (position: number, range: string) =>
  new Error(t("common.items.positionOutOfRange", { position, range }));

/** 没有这个检查点的报错; 范围英文用 range, 中文用 total */
const notFound = (number: number, range: string, total: number) =>
  new Error(t("version.gate.notFound", { number, range, total }));

describe("insertGate", () => {
  it("inserts an unticked item so that it ends up at the given position", () => {
    expect(insertGate(gates(), "更新截图", 1)).toEqual([
      { item: "更新截图", check: false },
      ...gates(),
    ]);
    expect(names(insertGate(gates(), "更新截图", 2))).toEqual([
      "手动回归",
      "更新截图",
      "真机回归",
      "提审",
    ]);
    expect(names(insertGate(gates(), "更新截图", 3))).toEqual([
      "手动回归",
      "真机回归",
      "更新截图",
      "提审",
    ]);
    expect(names(insertGate(gates(), "更新截图", 4))).toEqual([
      "手动回归",
      "真机回归",
      "提审",
      "更新截图",
    ]);
  });

  it("appends to the end without a position, also to an empty list", () => {
    expect(insertGate(gates(), "更新截图")).toEqual([
      ...gates(),
      { item: "更新截图", check: false },
    ]);
    expect(insertGate([], "更新截图")).toEqual([{ item: "更新截图", check: false }]);
  });

  it("allows a name that is already there", () => {
    expect(names(insertGate(gates(), "提审"))).toEqual(["手动回归", "真机回归", "提审", "提审"]);
  });

  it("rejects a position outside 1 to n+1", () => {
    expect(() => insertGate(gates(), "x", 0)).toThrow(outOfRange(0, "1-4"));
    expect(() => insertGate(gates(), "x", 5)).toThrow(outOfRange(5, "1-4"));
    expect(() => insertGate(gates(), "x", -1)).toThrow(outOfRange(-1, "1-4"));
    expect(() => insertGate([], "x", 2)).toThrow(outOfRange(2, "1-1"));
  });
});

describe("removeGate", () => {
  it("removes the item with the given number", () => {
    expect(removeGate(gates(), 1)).toEqual(gates().slice(1));
    expect(names(removeGate(gates(), 2))).toEqual(["手动回归", "提审"]);
    expect(names(removeGate(gates(), 3))).toEqual(["手动回归", "真机回归"]);
  });

  it("rejects a number outside 1 to n", () => {
    expect(() => removeGate(gates(), 0)).toThrow(notFound(0, "1-3", 3));
    expect(() => removeGate(gates(), 4)).toThrow(notFound(4, "1-3", 3));
    expect(() => removeGate(gates(), -1)).toThrow(notFound(-1, "1-3", 3));
    expect(() => removeGate([], 1)).toThrow(notFound(1, t("common.items.none"), 0));
  });
});

describe("moveGate", () => {
  it("moves an item forward", () => {
    expect(moveGate(gates(), 3, 1)).toEqual([gates()[2], gates()[0], gates()[1]]);
  });

  it("moves an item backward", () => {
    expect(moveGate(gates(), 1, 3)).toEqual([gates()[1], gates()[2], gates()[0]]);
    expect(names(moveGate(gates(), 1, 2))).toEqual(["真机回归", "手动回归", "提审"]);
  });

  it("keeps the list as it is when moving to its own position", () => {
    expect(moveGate(gates(), 2, 2)).toEqual(gates());
  });

  it("rejects a number outside 1 to n and a position outside 1 to n", () => {
    expect(() => moveGate(gates(), 0, 1)).toThrow(notFound(0, "1-3", 3));
    expect(() => moveGate(gates(), 4, 1)).toThrow(notFound(4, "1-3", 3));
    expect(() => moveGate(gates(), -1, 1)).toThrow(notFound(-1, "1-3", 3));
    expect(() => moveGate(gates(), 1, 0)).toThrow(outOfRange(0, "1-3"));
    expect(() => moveGate(gates(), 1, 4)).toThrow(outOfRange(4, "1-3"));
    expect(() => moveGate(gates(), 1, -1)).toThrow(outOfRange(-1, "1-3"));
  });
});

describe("renameGate", () => {
  it("renames the item and keeps its tick", () => {
    expect(renameGate(gates(), 1, "手动回归 (Android)")).toEqual([
      { item: "手动回归 (Android)", check: true },
      gates()[1],
      gates()[2],
    ]);
  });

  it("rejects a number outside 1 to n", () => {
    expect(() => renameGate(gates(), 0, "x")).toThrow(notFound(0, "1-3", 3));
    expect(() => renameGate(gates(), 4, "x")).toThrow(notFound(4, "1-3", 3));
    expect(() => renameGate(gates(), -1, "x")).toThrow(notFound(-1, "1-3", 3));
  });
});

describe("setCheck", () => {
  it("ticks and unticks the item with the given number", () => {
    expect(setCheck(gates(), 2, true)).toEqual([
      gates()[0],
      { item: "真机回归", check: true },
      gates()[2],
    ]);
    expect(setCheck(gates(), 1, false)).toEqual([
      { item: "手动回归", check: false },
      gates()[1],
      gates()[2],
    ]);
  });

  it("rejects a number outside 1 to n", () => {
    expect(() => setCheck(gates(), 0, true)).toThrow(notFound(0, "1-3", 3));
    expect(() => setCheck(gates(), 4, true)).toThrow(notFound(4, "1-3", 3));
    expect(() => setCheck(gates(), -1, true)).toThrow(notFound(-1, "1-3", 3));
  });
});

describe("the input list", () => {
  it("is never changed", () => {
    const list = gates();
    insertGate(list, "x", 1);
    removeGate(list, 1);
    moveGate(list, 1, 3);
    renameGate(list, 1, "x");
    setCheck(list, 2, true);
    expect(list).toEqual(gates());
  });
});
