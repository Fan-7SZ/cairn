import { describe, expect, it } from "vitest";
import { padDisplay } from "../src/cli/render/shared/text.ts";

describe("padDisplay", () => {
  it("pads to the display width, not the character count", () => {
    expect(padDisplay("ab", 6)).toBe("ab    ");
    expect(padDisplay("调研", 6)).toBe("调研  ");
    expect(padDisplay("a.md（不存在）", 16)).toBe("a.md（不存在）  ");
    expect(padDisplay("调研调研", 6)).toBe("调研调研");
  });
});
