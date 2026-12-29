import { describe, expect, it, vi } from "vitest";
import type { BlockKey } from "../src/cli/render/views/edit/block.ts";
import { hints, press, type TextState } from "../src/cli/render/views/edit/text-block.tsx";
import { t } from "../src/utils/i18n.ts";

// 文本块的按键: 浏览时 Enter 开输入框、↑ ↓ 离开这一块, 别的键交给看板; 输入框里回车校验写回、Esc 取消

const browsing: TextState = { input: null };
const typing = (value: string, error = false): TextState => ({ input: { value, error } });
const pass = () => true;

describe("browsing", () => {
  it("opens an input prefilled with the value on Enter, an empty one when there is no value", () => {
    expect(press(browsing, "enter", "登录页改版", pass)).toEqual({
      state: typing("登录页改版"),
      handled: true,
    });
    expect(press(browsing, "enter", undefined, pass)).toEqual({ state: typing(""), handled: true });
  });

  it("leaves the block upward on ↑ and downward on ↓", () => {
    expect(press(browsing, "up", "x", pass)).toEqual({
      state: browsing,
      leave: "up",
      handled: true,
    });
    expect(press(browsing, "down", "x", pass)).toEqual({
      state: browsing,
      leave: "down",
      handled: true,
    });
  });

  it("leaves Esc, r, R, s and every key a list uses unhandled, for the board to take", () => {
    const keys: BlockKey[] = [
      "esc",
      "r",
      "R",
      "s",
      "d",
      "e",
      "t",
      "shift-up",
      "shift-down",
      "left",
      "right",
    ];
    for (const key of keys) {
      expect(press(browsing, key, "x", pass)).toEqual({ state: browsing, handled: false });
    }
  });
});

describe("in the input", () => {
  it("checks the typed value on Enter, writes it back and closes the input", () => {
    const check = vi.fn(pass);
    expect(press(typing("新标题"), "enter", "登录页改版", check)).toEqual({
      state: browsing,
      write: { value: "新标题" },
      handled: true,
    });
    expect(check.mock.calls).toEqual([["新标题"]]);
  });

  it("writes undefined for an empty or whitespace-only value, and keeps any other value as typed", () => {
    for (const blank of ["", "   ", " \n  \n\t"]) {
      const check = vi.fn(pass);
      expect(press(typing(blank), "enter", "支持", check).write).toEqual({ value: undefined });
      expect(check.mock.calls).toEqual([[undefined]]);
    }
    expect(press(typing("  新描述 \n"), "enter", "支持", pass).write).toEqual({
      value: "  新描述 \n",
    });
  });

  it("keeps the input open with the error when the check fails, writing nothing", () => {
    expect(press(typing(""), "enter", "登录页改版", () => false)).toEqual({
      state: typing("", true),
      handled: true,
    });
  });

  it("takes typed text into the input and clears the error", () => {
    expect(press(typing("", true), { input: "x" }, "登录页改版", pass)).toEqual({
      state: typing("x"),
      handled: true,
    });
    // 没开输入框时不收字
    expect(press(browsing, { input: "x" }, "登录页改版", pass)).toEqual({
      state: browsing,
      handled: false,
    });
  });

  it("closes the input on Esc without writing, the error too", () => {
    expect(press(typing("x", true), "esc", "登录页改版", pass)).toEqual({
      state: browsing,
      handled: true,
    });
  });

  it("takes every other key without doing anything: no leaving, no handing r, R, s to the board", () => {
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
      expect(press(typing("x"), key, "登录页改版", pass)).toEqual({
        state: typing("x"),
        handled: true,
      });
    }
  });
});

describe("hints", () => {
  it("lists ↑ ↓, Tab, Enter edit and r reset field while browsing, Enter done and Esc cancel in the input", () => {
    expect(hints(browsing)).toEqual([
      t("common.edit.hint.select"),
      t("common.edit.hint.nextField"),
      t("common.edit.hint.edit"),
      t("common.edit.hint.resetField"),
    ]);
    expect(hints(typing("x"))).toEqual([t("common.edit.hint.done"), t("common.edit.hint.cancel")]);
  });
});
