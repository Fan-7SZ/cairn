import { describe, expect, it } from "vitest";
import {
  addItem,
  applyItemChange,
  assertPosition,
  itemNoOf,
  makeItem,
  modifyItem,
  moveItem,
  parseItemNo,
  range,
  removeItem,
  withOptional,
} from "../src/domain/items.ts";
import { t } from "../src/utils/i18n.ts";

/** 位置超出范围的报错 */
const outOfRange = (position: number, range: string) =>
  new Error(t("common.items.positionOutOfRange", { position, range }));

/** 没有这一项的报错; 范围英文用 range, 中文用 total */
const notFound = (number: string, range: string, total: number) =>
  new Error(t("common.items.itemNotFound", { number, range, total }));

describe("parseItemNo", () => {
  it("accepts 1..count", () => {
    expect(parseItemNo("1", 3)).toBe(1);
    expect(parseItemNo("3", 3)).toBe(3);
  });

  it("rejects anything else", () => {
    for (const bad of ["0", "4", "x", "1.5", "-1", ""]) {
      expect(() => parseItemNo(bad, 3)).toThrow(notFound(bad, "1-3", 3));
    }
  });
});

describe("itemNoOf", () => {
  it("finds a plain or tagged item by its content, whatever the order of the keys", () => {
    const items = ["a.md", { tag: "规范", text: "a.md" }, "b.md"];
    expect(itemNoOf(items, "a.md")).toBe(1);
    expect(itemNoOf(items, { text: "a.md", tag: "规范" })).toBe(2);
    expect(itemNoOf(items, "b.md")).toBe(3);
  });

  it("finds a material only when every field is the same", () => {
    const materials = [
      { source: "a.md", tag: "规范" },
      { source: "a.md" },
      { source: "a.md", description: "第 2 节" },
    ];
    expect(itemNoOf(materials, { source: "a.md" })).toBe(2);
    expect(itemNoOf(materials, { source: "a.md", description: "第 2 节" })).toBe(3);
    expect(itemNoOf(materials, { source: "a.md", description: "第 3 节" })).toBeUndefined();
  });

  it("takes the first of several identical items, undefined when there is none", () => {
    expect(itemNoOf(["x", "a", "a"], "a")).toBe(2);
    expect(itemNoOf(["x"], "a")).toBeUndefined();
    expect(itemNoOf([], "a")).toBeUndefined();
  });
});

describe("makeItem", () => {
  it("stores a string without a tag, { tag, text } with one", () => {
    expect(makeItem("a.md", undefined)).toBe("a.md");
    expect(makeItem("a.md", "")).toBe("a.md");
    expect(makeItem("a.md", "规范")).toEqual({ tag: "规范", text: "a.md" });
  });

  it("keeps the content as given: no link or path detection", () => {
    expect(makeItem("../x/a.md", undefined)).toBe("../x/a.md");
    expect(makeItem("notion.so/xxx", "调研")).toEqual({ tag: "调研", text: "notion.so/xxx" });
  });
});

describe("range / assertPosition", () => {
  it("writes the legal range, none when empty", () => {
    expect(range(3)).toBe("1-3");
    expect(range(0)).toBe(t("common.items.none"));
  });

  it("accepts 1..max and refuses anything else", () => {
    expect(() => assertPosition(1, 2)).not.toThrow();
    expect(() => assertPosition(2, 2)).not.toThrow();
    expect(() => assertPosition(0, 2)).toThrow(outOfRange(0, "1-2"));
    expect(() => assertPosition(3, 2)).toThrow(outOfRange(3, "1-2"));
    expect(() => assertPosition(1.5, 2)).toThrow(outOfRange(1.5, "1-2"));
    expect(() => assertPosition(1, 0)).toThrow(outOfRange(1, t("common.items.none")));
  });
});

describe("withOptional", () => {
  type Sample = { goal?: string; materials?: string[]; build?: string };
  const sample: Sample = { goal: "g", materials: ["a"], build: "1" };

  it("drops the key for undefined, an empty string and an empty array", () => {
    expect(withOptional(sample, "goal", undefined)).toEqual({ materials: ["a"], build: "1" });
    expect(withOptional(sample, "goal", "")).toEqual({ materials: ["a"], build: "1" });
    expect(withOptional(sample, "materials", [])).toEqual({ goal: "g", build: "1" });
    // toEqual 不区分没有键和值是 undefined, 键要单独比
    expect(Object.keys(withOptional(sample, "goal", undefined))).toEqual(["materials", "build"]);
    expect(Object.keys(withOptional(sample, "goal", ""))).toEqual(["materials", "build"]);
    expect(Object.keys(withOptional(sample, "materials", []))).toEqual(["goal", "build"]);
  });

  it("writes a value, keeping the key where it was, and adds a missing key at the end", () => {
    const changed = withOptional(sample, "goal", "x");
    expect(changed).toEqual({ goal: "x", materials: ["a"], build: "1" });
    expect(Object.keys(changed)).toEqual(["goal", "materials", "build"]);
    expect(Object.keys(withOptional({ goal: "g" } as Sample, "build", "2"))).toEqual([
      "goal",
      "build",
    ]);
  });

  it("returns a new object and leaves the input alone", () => {
    expect(withOptional(sample, "goal", undefined)).not.toBe(sample);
    expect(withOptional(sample, "goal", "x")).not.toBe(sample);
    expect(sample).toEqual({ goal: "g", materials: ["a"], build: "1" });
  });
});

describe("addItem / modifyItem / moveItem / removeItem", () => {
  const materials = [{ tag: "A", text: "a.md" }, "https://b", "c.md"];

  it("appends at the end without touching the input", () => {
    expect(addItem(materials, "https://d").at(-1)).toBe("https://d");
    expect(materials).toHaveLength(3);
  });

  it("replaces the content and keeps the tag", () => {
    expect(modifyItem(materials, 1, { text: "x.md" })[0]).toEqual({ tag: "A", text: "x.md" });
    expect(modifyItem(materials, 2, { text: "https://c" })[1]).toBe("https://c");
  });

  it("replaces the tag and keeps the content", () => {
    expect(modifyItem(materials, 1, { tag: "B" })[0]).toEqual({ tag: "B", text: "a.md" });
    expect(modifyItem(materials, 3, { tag: "C" })[2]).toEqual({ tag: "C", text: "c.md" });
  });

  it("an empty tag stores a plain string", () => {
    expect(modifyItem(materials, 1, { tag: "" })[0]).toBe("a.md");
  });

  it("replaces both and leaves the other items alone", () => {
    expect(modifyItem(materials, 2, { text: "b.md", tag: "B" })).toEqual([
      materials[0],
      { tag: "B", text: "b.md" },
      materials[2],
    ]);
  });

  it("moveItem puts the item at to and keeps the others in order", () => {
    expect(moveItem(materials, 3, 1)).toEqual([materials[2], materials[0], materials[1]]);
    expect(moveItem(materials, 1, 3)).toEqual([materials[1], materials[2], materials[0]]);
    expect(materials).toHaveLength(3);
  });

  it("removes by number and shifts the rest", () => {
    expect(removeItem(materials, 1)).toEqual([materials[1], materials[2]]);
    expect(removeItem(materials, 3)).toEqual([materials[0], materials[1]]);
  });
});

describe("applyItemChange", () => {
  const materials = [{ tag: "A", text: "a.md" }, "https://b"];

  it("add appends a plain string without a tag, { tag, text } with one", () => {
    expect(applyItemChange(materials, { kind: "add", text: "c.md" })).toEqual([
      ...materials,
      "c.md",
    ]);
    expect(applyItemChange(materials, { kind: "add", text: "c.md", tag: "C" })).toEqual([
      ...materials,
      { tag: "C", text: "c.md" },
    ]);
    expect(applyItemChange([], { kind: "add", text: "c.md", tag: "" })).toEqual(["c.md"]);
    expect(materials).toHaveLength(2);
  });

  it("modify with only the content keeps the tag; with only the tag keeps the content", () => {
    expect(applyItemChange(materials, { kind: "modify", no: "1", text: "x.md" })).toEqual([
      { tag: "A", text: "x.md" },
      "https://b",
    ]);
    expect(applyItemChange(materials, { kind: "modify", no: "2", tag: "B" })).toEqual([
      materials[0],
      { tag: "B", text: "https://b" },
    ]);
  });

  it("modify with an empty tag stores a plain string again", () => {
    expect(applyItemChange(materials, { kind: "modify", no: "1", tag: "" })).toEqual([
      "a.md",
      "https://b",
    ]);
  });

  it("rm removes by number and shifts the rest", () => {
    expect(applyItemChange(materials, { kind: "rm", no: "1" })).toEqual(["https://b"]);
    expect(applyItemChange(["a"], { kind: "rm", no: "1" })).toEqual([]);
  });

  it("mv moves forward and backward, keeping the others in order and not touching the input", () => {
    const items = ["a", { tag: "t", text: "b" }, "c", "d"];
    expect(applyItemChange(items, { kind: "mv", no: "4", to: 2 })).toEqual([
      "a",
      "d",
      { tag: "t", text: "b" },
      "c",
    ]);
    expect(applyItemChange(items, { kind: "mv", no: "1", to: 3 })).toEqual([
      { tag: "t", text: "b" },
      "c",
      "a",
      "d",
    ]);
    expect(items).toEqual(["a", { tag: "t", text: "b" }, "c", "d"]);
  });

  it("mv to its own position changes nothing", () => {
    expect(applyItemChange(["a", "b", "c"], { kind: "mv", no: "2", to: 2 })).toEqual([
      "a",
      "b",
      "c",
    ]);
  });

  it("mv refuses a number that does not exist, before looking at the position", () => {
    expect(() => applyItemChange(["a", "b"], { kind: "mv", no: "3", to: 1 })).toThrow(
      notFound("3", "1-2", 2),
    );
    expect(() => applyItemChange(["a", "b"], { kind: "mv", no: "3", to: 9 })).toThrow(
      notFound("3", "1-2", 2),
    );
    expect(() => applyItemChange([], { kind: "mv", no: "1", to: 1 })).toThrow(
      notFound("1", t("common.items.none"), 0),
    );
  });

  it("mv refuses a position out of range", () => {
    expect(() => applyItemChange(["a", "b"], { kind: "mv", no: "1", to: 3 })).toThrow(
      outOfRange(3, "1-2"),
    );
    expect(() => applyItemChange(["a", "b"], { kind: "mv", no: "1", to: 0 })).toThrow(
      outOfRange(0, "1-2"),
    );
  });

  it("modify and rm refuse a number out of range", () => {
    expect(() => applyItemChange(materials, { kind: "modify", no: "3", text: "x" })).toThrow(
      notFound("3", "1-2", 2),
    );
    expect(() => applyItemChange(materials, { kind: "rm", no: "0" })).toThrow(
      notFound("0", "1-2", 2),
    );
    expect(() => applyItemChange([], { kind: "rm", no: "1" })).toThrow(
      notFound("1", t("common.items.none"), 0),
    );
  });
});
