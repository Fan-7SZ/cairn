import { describe, expect, it, vi } from "vitest";
import type { BlockKey } from "../src/cli/render/views/edit/block.ts";
import {
  descriptionOf,
  hints,
  indexIn,
  type ListState,
  newEntry,
  press,
  tagOf,
  textOf,
  withTag,
  withText,
} from "../src/cli/render/views/edit/list-block.tsx";
import type { Item } from "../src/domain/items.ts";
import type { Material } from "../src/domain/materials.ts";
import { t } from "../src/utils/i18n.ts";

// 列表块的按键: 在块里走行、到边上离开, 只在列表项上删、排序、打 tag, 改、加写回前校验整个列表

const FIGMA = "https://www.figma.com/file/login";
/** 位置: null 标题行, 0 讨论.md (带 tag), 1 figma 链接, 2 + add */
const items: Item[] = [{ tag: "讨论", text: "讨论.md" }, FIGMA];
const at = (index: number | null): ListState => ({ index, input: null });
const typing = (
  index: number | null,
  value: string,
  target: "value" | "description" | "tag" = "value",
  error = false,
): ListState => ({ index, input: { target, value, error } });
const pass = () => true;

describe("moving", () => {
  it("moves one row with ↑ ↓ inside the block", () => {
    expect(press(at(0), "down", "list", items, pass)).toEqual({ state: at(1), handled: true });
    expect(press(at(1), "down", "list", items, pass)).toEqual({ state: at(2), handled: true });
    expect(press(at(2), "up", "list", items, pass)).toEqual({ state: at(1), handled: true });
    expect(press(at(0), "up", "list", items, pass)).toEqual({ state: at(null), handled: true });
  });

  it("leaves upward on ↑ at the head and downward on ↓ at + add", () => {
    expect(press(at(null), "up", "list", items, pass)).toEqual({
      state: at(null),
      leave: "up",
      handled: true,
    });
    expect(press(at(2), "down", "list", items, pass)).toEqual({
      state: at(2),
      leave: "down",
      handled: true,
    });
    // 空列表: 标题行下面就是 + add
    expect(press(at(null), "down", "list", [], pass)).toEqual({ state: at(0), handled: true });
    expect(press(at(0), "down", "list", [], pass)).toEqual({
      state: at(0),
      leave: "down",
      handled: true,
    });
  });

  it("works from the row clamped to the block when the list got shorter, and keeps the stored row as it is", () => {
    // 记着 4, 列表只剩 2 项: 用的时候是 + add (2)
    expect(indexIn(4, items)).toBe(2);
    expect(indexIn(4, [])).toBe(0);
    expect(press(at(4), "up", "list", items, pass)).toEqual({ state: at(1), handled: true });
    expect(press(at(4), "down", "list", items, pass)).toEqual({
      state: at(2),
      leave: "down",
      handled: true,
    });
    expect(hints(at(4), items)).toEqual(hints(at(2), items));
  });
});

describe("keys on the items", () => {
  it("moves the item with shift+↑ ↓ and the cursor with it, and stops at the ends", () => {
    const swapped = [FIGMA, { tag: "讨论", text: "讨论.md" }];
    expect(press(at(1), "shift-up", "list", items, pass)).toEqual({
      state: at(0),
      write: { value: swapped },
      handled: true,
    });
    expect(press(at(0), "shift-down", "list", items, pass)).toEqual({
      state: at(1),
      write: { value: swapped },
      handled: true,
    });
    expect(press(at(0), "shift-up", "list", items, pass)).toEqual({ state: at(0), handled: false });
    expect(press(at(1), "shift-down", "list", items, pass)).toEqual({
      state: at(1),
      handled: false,
    });
  });

  it("deletes the item under the cursor with d and keeps the row; deleting the last item leaves the cursor on + add", () => {
    expect(press(at(0), "d", "list", items, pass)).toEqual({
      state: at(0),
      write: { value: [FIGMA] },
      handled: true,
    });
    const last = press(at(1), "d", "list", items, pass);
    expect(last.write).toEqual({ value: [{ tag: "讨论", text: "讨论.md" }] });
    expect(indexIn(last.state.index, [{ tag: "讨论", text: "讨论.md" }])).toBe(1);
    expect(hints(last.state, [{ tag: "讨论", text: "讨论.md" }])).toContain(
      t("common.edit.hint.add"),
    );
  });

  it("does nothing with shift+↑ ↓, d, e or t on the head or + add", () => {
    for (const index of [null, 2]) {
      for (const key of ["shift-up", "shift-down", "d", "e", "t"] as BlockKey[]) {
        expect(press(at(index), key, "list", items, pass)).toEqual({
          state: at(index),
          handled: false,
        });
      }
    }
  });

  it("opens an input on Enter: the item's text (its tag kept aside) on an item, empty on + add, none on the head", () => {
    expect(press(at(0), "enter", "list", items, pass)).toEqual({
      state: typing(0, "讨论.md"),
      handled: true,
    });
    expect(press(at(1), "enter", "list", items, pass)).toEqual({
      state: typing(1, FIGMA),
      handled: true,
    });
    expect(press(at(2), "enter", "list", items, pass)).toEqual({
      state: typing(2, ""),
      handled: true,
    });
    expect(press(at(null), "enter", "list", items, pass)).toEqual({
      state: at(null),
      handled: false,
    });
  });

  it("opens the tag input on t, prefilled with the tag, empty for an item without one", () => {
    expect(press(at(0), "t", "list", items, pass)).toEqual({
      state: typing(0, "讨论", "tag"),
      handled: true,
    });
    expect(press(at(1), "t", "list", items, pass)).toEqual({
      state: typing(1, "", "tag"),
      handled: true,
    });
  });

  it("leaves Esc, e, r, R, s, ← and → unhandled on every row, for the board to take", () => {
    for (const index of [null, 0, 1, 2]) {
      for (const key of ["esc", "e", "r", "R", "s", "left", "right"] as BlockKey[]) {
        expect(press(at(index), key, "list", items, pass)).toEqual({
          state: at(index),
          handled: false,
        });
      }
    }
  });
});

describe("writing back", () => {
  it("changes the item's text on Enter and keeps its tag; an untagged item stays a string; the whole list is checked", () => {
    const check = vi.fn(pass);
    expect(press(typing(0, "新.md"), "enter", "list", items, check)).toEqual({
      state: at(0),
      write: { value: [{ tag: "讨论", text: "新.md" }, FIGMA] },
      handled: true,
    });
    expect(check.mock.calls).toEqual([[[{ tag: "讨论", text: "新.md" }, FIGMA]]]);
    expect(press(typing(1, "https://x"), "enter", "list", items, pass).write).toEqual({
      value: [{ tag: "讨论", text: "讨论.md" }, "https://x"],
    });
  });

  it("appends the typed text on + add as a string, to an empty list too, the cursor on the new item", () => {
    const added = press(typing(2, "a.md"), "enter", "list", items, pass);
    expect(added).toEqual({ state: at(2), write: { value: [...items, "a.md"] }, handled: true });
    expect(indexIn(added.state.index, [...items, "a.md"])).toBe(2);
    expect(press(typing(0, "能登录"), "enter", "list", [], pass).write).toEqual({
      value: ["能登录"],
    });
  });

  it("keeps the input open with the error when the check fails, on an item and on + add", () => {
    expect(press(typing(0, ""), "enter", "list", items, () => false)).toEqual({
      state: typing(0, "", "value", true),
      handled: true,
    });
    expect(press(typing(2, " "), "enter", "list", items, () => false)).toEqual({
      state: typing(2, " ", "value", true),
      handled: true,
    });
  });

  it("sets the tag on Enter without a check; an empty or blank tag stores the item back as a string", () => {
    const check = vi.fn(pass);
    expect(press(typing(1, "原型", "tag"), "enter", "list", items, check)).toEqual({
      state: at(1),
      write: {
        value: [
          { tag: "讨论", text: "讨论.md" },
          { tag: "原型", text: FIGMA },
        ],
      },
      handled: true,
    });
    for (const cleared of ["", "  "]) {
      expect(press(typing(0, cleared, "tag"), "enter", "list", items, check).write).toEqual({
        value: ["讨论.md", FIGMA],
      });
    }
    expect(check).not.toHaveBeenCalled();
  });

  it("closes the input on Esc without writing", () => {
    for (const state of [typing(0, "x"), typing(0, "设计", "tag"), typing(2, "", "value", true)]) {
      expect(press(state, "esc", "list", items, pass)).toEqual({
        state: at(state.index),
        handled: true,
      });
    }
  });

  it("takes typed text into the input and clears the error, and takes every other key without doing anything", () => {
    expect(press(typing(2, "", "value", true), { input: "a" }, "list", items, pass)).toEqual({
      state: typing(2, "a"),
      handled: true,
    });
    const keys: BlockKey[] = [
      "up",
      "down",
      "shift-up",
      "shift-down",
      "left",
      "right",
      "d",
      "e",
      "t",
      "r",
      "R",
      "s",
    ];
    for (const key of keys) {
      expect(press(typing(0, "x"), key, "list", items, pass)).toEqual({
        state: typing(0, "x"),
        handled: true,
      });
    }
  });
});

describe("hints", () => {
  it("lists only the keys of the row kind, and Enter done and Esc cancel in the input", () => {
    expect(hints(at(null), items)).toEqual([
      t("common.edit.hint.select"),
      t("common.edit.hint.nextField"),
      t("common.edit.hint.resetList"),
    ]);
    expect(hints(at(0), items)).toEqual([
      t("common.edit.hint.select"),
      t("common.edit.hint.nextField"),
      t("common.edit.hint.edit"),
      t("common.edit.hint.tag"),
      t("common.edit.hint.delete"),
      t("common.edit.hint.move"),
      t("common.edit.hint.resetList"),
    ]);
    expect(hints(at(2), items)).toEqual([
      t("common.edit.hint.select"),
      t("common.edit.hint.nextField"),
      t("common.edit.hint.add"),
      t("common.edit.hint.resetList"),
    ]);
    const input = [t("common.edit.hint.done"), t("common.edit.hint.cancel")];
    expect(hints(typing(0, "x"), items)).toEqual(input);
    expect(hints(typing(1, "", "tag"), items)).toEqual(input);
  });
});

describe("items with a tag", () => {
  const tagged = { tag: "讨论", text: "讨论.md" };

  it("reads the text and the tag of an item; a string has no tag", () => {
    expect(textOf("https://x")).toBe("https://x");
    expect(textOf(tagged)).toBe("讨论.md");
    expect(tagOf("https://x")).toBe(undefined);
    expect(tagOf(tagged)).toBe("讨论");
  });

  it("changes the text and keeps the tag", () => {
    expect(withText(tagged, "新.md")).toEqual({ tag: "讨论", text: "新.md" });
    expect(withText("旧", "新")).toBe("新");
  });

  it("sets a tag, and an empty tag turns the item back into a string", () => {
    expect(withTag("讨论.md", "设计")).toEqual({ tag: "设计", text: "讨论.md" });
    expect(withTag(tagged, "设计")).toEqual({ tag: "设计", text: "讨论.md" });
    expect(withTag(tagged, "")).toBe("讨论.md");
    expect(withTag(tagged, "  ")).toBe("讨论.md");
    expect(withTag("讨论.md", "")).toBe("讨论.md");
  });
});

// 资料项: 改来源、改 tag 时别的字段留着, + add 只填来源
describe("materials", () => {
  const full: Material = { source: "讨论.md", description: "第 2 节", tag: "讨论" };
  const plain: Material = { source: FIGMA };
  const materials = [full, plain];
  /** 按一个键, 列表是资料 */
  const pressed = (state: ListState, key: BlockKey, check = pass) =>
    press(state, key, "materials", materials, check);

  it("reads the source, the description and the tag; only materials have a description", () => {
    expect([textOf(full), descriptionOf(full), tagOf(full)]).toEqual([
      "讨论.md",
      "第 2 节",
      "讨论",
    ]);
    expect([textOf(plain), descriptionOf(plain), tagOf(plain)]).toEqual([
      FIGMA,
      undefined,
      undefined,
    ]);
    expect(descriptionOf("讨论.md")).toBe(undefined);
    expect(descriptionOf({ tag: "讨论", text: "讨论.md" })).toBe(undefined);
  });

  it("makes a new entry of the kind of the list", () => {
    expect(newEntry("list", "a.md")).toBe("a.md");
    expect(newEntry("materials", "a.md")).toEqual({ source: "a.md" });
  });

  it("opens the source on Enter and writes it back with the description and the tag kept", () => {
    expect(pressed(at(0), "enter").state).toEqual(typing(0, "讨论.md"));
    const check = vi.fn(pass);
    const next = [{ source: "新.md", description: "第 2 节", tag: "讨论" }, plain];
    expect(pressed(typing(0, "新.md"), "enter", check)).toEqual({
      state: at(0),
      write: { value: next },
      handled: true,
    });
    expect(check.mock.calls).toEqual([[next]]);
    expect(pressed(typing(1, "https://x"), "enter").write).toEqual({
      value: [full, { source: "https://x" }],
    });
  });

  it("keeps the input open with the error when an emptied source fails the check", () => {
    expect(pressed(typing(0, ""), "enter", () => false)).toEqual({
      state: typing(0, "", "value", true),
      handled: true,
    });
  });

  it("opens the description on e, prefilled with it, empty for a material without one", () => {
    expect(pressed(at(0), "e")).toEqual({
      state: typing(0, "第 2 节", "description"),
      handled: true,
    });
    expect(pressed(at(1), "e")).toEqual({ state: typing(1, "", "description"), handled: true });
  });

  it("does nothing with e on the head or + add", () => {
    for (const index of [null, 2]) {
      expect(pressed(at(index), "e")).toEqual({ state: at(index), handled: false });
    }
  });

  it("writes the description on Enter without a check and keeps the source and the tag; an empty or blank one drops the key", () => {
    const check = vi.fn(pass);
    expect(pressed(typing(0, "第 3 节", "description"), "enter", check)).toEqual({
      state: at(0),
      write: { value: [{ source: "讨论.md", description: "第 3 节", tag: "讨论" }, plain] },
      handled: true,
    });
    expect(pressed(typing(1, "登录页", "description"), "enter", check).write).toEqual({
      value: [full, { source: FIGMA, description: "登录页" }],
    });
    for (const cleared of ["", "  "]) {
      const value = pressed(typing(0, cleared, "description"), "enter", check).write?.value;
      expect(JSON.stringify(value)).toBe(
        JSON.stringify([{ source: "讨论.md", tag: "讨论" }, plain]),
      );
    }
    expect(check).not.toHaveBeenCalled();
  });

  it("takes typed text into the description input, and Esc closes it without writing", () => {
    const typed = press(
      typing(0, "第", "description"),
      { input: "第 3" },
      "materials",
      materials,
      pass,
    );
    expect(typed).toEqual({ state: typing(0, "第 3", "description"), handled: true });
    expect(pressed(typing(0, "x", "description"), "esc")).toEqual({ state: at(0), handled: true });
  });

  it("lists e description after Enter edit on an item only", () => {
    expect(hints(at(0), materials)).toEqual([
      t("common.edit.hint.select"),
      t("common.edit.hint.nextField"),
      t("common.edit.hint.edit"),
      t("common.edit.hint.description"),
      t("common.edit.hint.tag"),
      t("common.edit.hint.delete"),
      t("common.edit.hint.move"),
      t("common.edit.hint.resetList"),
    ]);
    for (const index of [null, 2]) {
      expect(hints(at(index), materials)).toEqual(hints(at(index), items));
    }
    expect(hints(typing(0, "x", "description"), materials)).toEqual([
      t("common.edit.hint.done"),
      t("common.edit.hint.cancel"),
    ]);
  });

  it("sets the tag on t and keeps the rest, the keys in the order of the file; an empty or blank tag drops the key", () => {
    expect(pressed(at(0), "t").state).toEqual(typing(0, "讨论", "tag"));
    expect(pressed(typing(1, "原型", "tag"), "enter").write).toEqual({
      value: [full, { source: FIGMA, tag: "原型" }],
    });
    expect(Object.keys(withTag({ source: "a", description: "b" }, "c"))).toEqual([
      "source",
      "description",
      "tag",
    ]);
    for (const cleared of ["", "  "]) {
      const value = pressed(typing(0, cleared, "tag"), "enter").write?.value;
      // toEqual 不区分没有键和值是 undefined, 按写出的 JSON 比
      expect(JSON.stringify(value)).toBe(
        JSON.stringify([{ source: "讨论.md", description: "第 2 节" }, plain]),
      );
    }
  });

  it("appends only a source on + add", () => {
    expect(pressed(typing(2, "a.md"), "enter").write).toEqual({
      value: [full, plain, { source: "a.md" }],
    });
  });

  it("moves and deletes the whole item", () => {
    expect(pressed(at(0), "shift-down").write).toEqual({ value: [plain, full] });
    expect(pressed(at(1), "d").write).toEqual({ value: [full] });
  });
});
