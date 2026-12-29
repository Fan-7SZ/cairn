import { renderToString } from "ink";
import { createElement as h } from "react";
import { describe, expect, it, vi } from "vitest";
import { Fact, Tag } from "../src/cli/render/views/shared/units.tsx";

// views/shared/units.tsx 新加的外观单元: Tag、Fact
// Ink 的颜色由 chalk 按 FORCE_COLOR 判断, 要在 import ink 之前设 (照 shared-parts.test.ts)
vi.hoisted(() => {
  process.env.FORCE_COLOR = "1";
});

const dim = (s: string) => `\u001b[2m${s}\u001b[22m`;
const underline = (s: string) => `\u001b[4m${s}\u001b[24m`;

describe("Tag", () => {
  it("draws the tag dim in square brackets", () => {
    expect(renderToString(h(Tag, null, "讨论"))).toBe(dim("[讨论]"));
  });
});

describe("Fact", () => {
  it("draws a dim name and colon, a space, and the value underlined", () => {
    expect(renderToString(h(Fact, { name: "type", value: "Story" }))).toBe(
      `${dim("type:")} ${underline("Story")}`,
    );
  });
});
