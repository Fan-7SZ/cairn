import type { MouseEvent } from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTextClick } from "../src/web/app/ui/text-click.ts";

// 点一段还能选中的字: 哪些算点了一下, 哪些只是在选中

type Point = { x: number; y: number };

/** 在 from 按下、在 to 松开, 返回算不算点了一下 */
function clicks({ from, to, detail = 1 }: { from: Point; to: Point; detail?: number }): boolean {
  const onClick = vi.fn();
  function Probe() {
    const handlers = useTextClick(onClick);
    const event = ({ x, y }: Point) => ({ clientX: x, clientY: y, detail }) as MouseEvent;
    handlers.onMouseDown(event(from));
    handlers.onClick(event(to));
    return null;
  }
  renderToStaticMarkup(createElement(Probe));
  return onClick.mock.calls.length === 1;
}

const selected = (yes: boolean) => vi.stubGlobal("getSelection", () => ({ isCollapsed: !yes }));

describe("useTextClick", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });
  const here = { x: 10, y: 10 };
  const there = { x: 60, y: 10 };

  it("takes a press that stays or that selects nothing as a click", () => {
    selected(true);
    expect(clicks({ from: here, to: here })).toBe(true);
    selected(false);
    expect(clicks({ from: here, to: there })).toBe(true);
  });

  it("leaves dragging over the text to select it", () => {
    selected(true);
    expect(clicks({ from: here, to: there })).toBe(false);
  });

  it("takes the keyboard as a click even with text selected", () => {
    selected(true);
    expect(clicks({ from: here, to: { x: 0, y: 0 }, detail: 0 })).toBe(true);
  });
});
