import type { Key } from "ink";
import { describe, expect, expectTypeOf, it } from "vitest";
import { readKey } from "../src/cli/render/views/edit/block.ts";
import { readBoardKey } from "../src/cli/render/views/shared/board.tsx";

// 看板翻键: readBoardKey 翻方向、回车、Esc 和名单里的字键, edit 的 readKey 另认 Shift+↑ ↓

/** 一个什么都没按的 Ink 键 */
const NO_KEY: Key = {
  upArrow: false,
  downArrow: false,
  leftArrow: false,
  rightArrow: false,
  pageDown: false,
  pageUp: false,
  home: false,
  end: false,
  return: false,
  escape: false,
  ctrl: false,
  shift: false,
  tab: false,
  backspace: false,
  delete: false,
  meta: false,
  super: false,
  hyper: false,
  capsLock: false,
  numLock: false,
};

describe("readBoardKey", () => {
  it("maps the arrows and enter whatever the letters are", () => {
    expect(readBoardKey("", { ...NO_KEY, leftArrow: true }, [])).toBe("left");
    expect(readBoardKey("", { ...NO_KEY, rightArrow: true }, [])).toBe("right");
    expect(readBoardKey("", { ...NO_KEY, upArrow: true }, [])).toBe("up");
    expect(readBoardKey("", { ...NO_KEY, downArrow: true }, [])).toBe("down");
    expect(readBoardKey("\r", { ...NO_KEY, return: true }, [])).toBe("enter");
  });

  it("keeps the arrows with Shift, Ctrl or Meta held", () => {
    expect(readBoardKey("", { ...NO_KEY, upArrow: true, shift: true }, [])).toBe("up");
    expect(readBoardKey("", { ...NO_KEY, downArrow: true, shift: true }, [])).toBe("down");
    expect(readBoardKey("", { ...NO_KEY, upArrow: true, ctrl: true }, [])).toBe("up");
    expect(readBoardKey("", { ...NO_KEY, leftArrow: true, meta: true }, [])).toBe("left");
  });

  it("treats Ctrl+C like Esc", () => {
    expect(readBoardKey("", { ...NO_KEY, escape: true }, [])).toBe("esc");
    expect(readBoardKey("c", { ...NO_KEY, ctrl: true }, [])).toBe("esc");
    expect(readBoardKey("c", NO_KEY, [])).toBeNull();
  });

  it("names the space key space and other letters by themselves, only when listed", () => {
    const letters = ["space", "r", "R"] as const;
    expect(readBoardKey(" ", NO_KEY, letters)).toBe("space");
    expect(readBoardKey("r", NO_KEY, letters)).toBe("r");
    expect(readBoardKey("R", { ...NO_KEY, shift: true }, letters)).toBe("R");
    for (const input of ["d", "c", "h", "space", " r", ""]) {
      expect(readBoardKey(input, NO_KEY, letters)).toBeNull();
    }
    expect(readBoardKey(" ", NO_KEY, ["r"])).toBeNull();
  });

  it("ignores listed letters with Ctrl or Meta held", () => {
    expect(readBoardKey("r", { ...NO_KEY, ctrl: true }, ["space", "r"])).toBeNull();
    expect(readBoardKey(" ", { ...NO_KEY, ctrl: true }, ["space", "r"])).toBeNull();
    expect(readBoardKey("r", { ...NO_KEY, meta: true }, ["space", "r"])).toBeNull();
    expect(readBoardKey(" ", { ...NO_KEY, meta: true }, ["space", "r"])).toBeNull();
  });

  it("returns only the keys the letters allow", () => {
    const read = readBoardKey(" ", NO_KEY, ["space"]);
    expectTypeOf(read).toEqualTypeOf<
      "left" | "right" | "up" | "down" | "enter" | "esc" | "space" | null
    >();
  });
});

describe("edit readKey", () => {
  it("maps Shift+↑ ↓ to shift-up and shift-down, also with Ctrl held", () => {
    expect(readKey("", { ...NO_KEY, upArrow: true, shift: true })).toBe("shift-up");
    expect(readKey("", { ...NO_KEY, downArrow: true, shift: true })).toBe("shift-down");
    expect(readKey("", { ...NO_KEY, upArrow: true, shift: true, ctrl: true })).toBe("shift-up");
  });

  it("maps the arrows, enter, Esc and Ctrl+C", () => {
    expect(readKey("", { ...NO_KEY, upArrow: true })).toBe("up");
    expect(readKey("", { ...NO_KEY, downArrow: true })).toBe("down");
    expect(readKey("", { ...NO_KEY, leftArrow: true })).toBe("left");
    expect(readKey("", { ...NO_KEY, rightArrow: true })).toBe("right");
    expect(readKey("\r", { ...NO_KEY, return: true })).toBe("enter");
    expect(readKey("", { ...NO_KEY, escape: true })).toBe("esc");
    expect(readKey("c", { ...NO_KEY, ctrl: true })).toBe("esc");
  });

  it("maps d, e, t, r, R and s, nothing else", () => {
    for (const input of ["d", "e", "t", "r", "R", "s"]) {
      expect(readKey(input, NO_KEY)).toBe(input);
    }
    for (const input of [" ", "D", "E", "S", "c", "space"]) {
      expect(readKey(input, NO_KEY)).toBeNull();
    }
    expect(readKey("r", { ...NO_KEY, ctrl: true })).toBeNull();
  });
});
