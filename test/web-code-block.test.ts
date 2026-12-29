import "./utils/dom.ts";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initI18n, t } from "../src/utils/i18n.ts";
import { samples } from "../src/web/app/ui/code-block.stories.tsx";
import { CodeBlock, CodeBlockActions, CodeBlockCopyButton } from "../src/web/app/ui/code-block.tsx";
import { HighlightedCode } from "../src/web/app/ui/highlighted-code.tsx";

// 代码块: 哪些上色、带行号, 字和原文一不一样, 复制按钮

type Options = { language?: string; lineNumbers?: boolean };

const block = (code: string, options: Options = {}) =>
  createElement(CodeBlock, null, createElement(HighlightedCode, { ...options, code }));

afterEach(cleanup);

const linesOf = (root: ParentNode) => [
  ...root.querySelectorAll("[data-slot=code-block-line-content]"),
];
/** 读出画出来的字; 空行里放着一个换行, 选中复制时才不会丢 */
const textOf = (root: ParentNode) =>
  linesOf(root)
    .map(({ textContent }) => (textContent === "\n" ? "" : textContent))
    .join("\n");
/** 列出用到的颜色, 去掉重复的 */
const colorsOf = (root: ParentNode, theme: "light" | "dark" = "light") => [
  ...new Set(
    [...root.querySelectorAll<HTMLElement>("[style*=--shiki]")].map(({ style }) =>
      style.getPropertyValue(`--shiki-${theme}`),
    ),
  ),
];
const isNumbered = (root: ParentNode) =>
  root.querySelector("[data-slot=code-block-content]")?.hasAttribute("data-numbered");

/** 画一个代码块, 等旁边一定会上色的那块上好色, 这时它该有的颜色也有了 */
async function renderSettled(code: string, options?: Options) {
  const { container } = render(block(code, options));
  const other = render(block("const a = 1;", { language: "typescript" })).container;
  await waitFor(() => expect(colorsOf(other).length).toBeGreaterThan(1));
  return container;
}

/** 画一个代码块, 等它上好色 */
async function renderColored(code: string, options: Options) {
  const { container } = render(block(code, options));
  await waitFor(() => expect(colorsOf(container)).not.toEqual([]));
  return container;
}

describe("the colors of code", () => {
  it("has a sample for each of the 26 languages", () => {
    expect(Object.keys(samples).sort()).toEqual(
      [
        ..."bash css diff html javascript json jsx markdown python sql tsx typescript yaml".split(
          " ",
        ),
        ..."go rust java kotlin swift c csharp php ruby toml powershell docker vue".split(" "),
      ].sort(),
    );
  });

  it.each(Object.entries(samples))("shows %s in two colors or more", async (language, code) => {
    const container = await renderColored(code, { language });
    expect(textOf(container)).toBe(code);
    expect(colorsOf(container).length).toBeGreaterThan(1);
    expect(colorsOf(container, "dark").length).toBeGreaterThan(1);
  });

  it.each([
    ["ts", "typescript"],
    ["TS", "typescript"],
    ["yml", "yaml"],
    ["sh", "bash"],
    ["ps1", "powershell"],
    ["dockerfile", "docker"],
    ["c#", "csharp"],
  ] as const)("takes %s for %s", async (name, language) => {
    const code = samples[language];
    const expected = await renderColored(code, { language });
    const container = await renderColored(code, { language: name });
    expect(container.innerHTML).toBe(expected.innerHTML);
  });

  it.each(["cobol", "constructor", "", undefined])(
    "shows the code as it is when the language is %j",
    async (language) => {
      const container = await renderSettled(
        samples.bash,
        language === undefined ? {} : { language },
      );
      expect(textOf(container)).toBe(samples.bash);
      expect(colorsOf(container)).toEqual([]);
    },
  );

  it("has the text and the line numbers before the colors, also from the server", () => {
    const page = document.createElement("div");
    page.innerHTML = renderToStaticMarkup(
      block(samples.bash, { language: "bash", lineNumbers: true }),
    );
    expect(textOf(page)).toBe(samples.bash);
    expect(isNumbered(page)).toBe(true);
    expect(colorsOf(page)).toEqual([]);
  });

  it("follows the code when it changes", async () => {
    const { container, rerender } = render(block("const a = 1;\nlet b;", { language: "ts" }));
    await waitFor(() => expect(colorsOf(container)).not.toEqual([]));
    const next = '// "x"\n\nlet b = 2;';
    rerender(block(next, { language: "ts" }));
    expect(textOf(container)).toBe(next);
    const fresh = await renderColored(next, { language: "ts" });
    expect(container.innerHTML).toBe(fresh.innerHTML);
  });

  it("does not count the last line break as a line", async () => {
    const container = await renderColored("a: 1\n\n", { language: "yaml", lineNumbers: true });
    expect(linesOf(container)).toHaveLength(2);
  });
});

describe("the size limit", () => {
  const codeOf = (length: number) =>
    `const a = 1;\n${`// ${"x".repeat(96)}\n`.repeat(1000)}`.slice(0, length);

  it("colors and numbers 100,000 characters", async () => {
    const code = codeOf(100_000);
    expect(code).toHaveLength(100_000);
    const container = await renderColored(code, { language: "ts", lineNumbers: true });
    expect(textOf(container)).toBe(code);
    expect(colorsOf(container).length).toBeGreaterThan(1);
    expect(isNumbered(container)).toBe(true);
  });

  it("does neither for 100,001 characters", async () => {
    const code = codeOf(100_001);
    expect(code).toHaveLength(100_001);
    const container = await renderSettled(code, { language: "ts", lineNumbers: true });
    expect(container.textContent).toBe(code);
    expect(colorsOf(container)).toEqual([]);
    expect(isNumbered(container)).toBe(false);
    expect(linesOf(container)).toEqual([]);
  });
});

describe.each(["en", "zh-CN"] as const)("the copy button in %s", (language) => {
  let clipboard = "";

  beforeEach(() => {
    clipboard = "";
    initI18n(language);
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: {
        writeText: async (text: string) => {
          clipboard = text;
        },
      },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(navigator, "clipboard");
    initI18n("en");
  });

  it("copies the code to the letter, and says so for 2 seconds", async () => {
    const code = '\tif (a < b) {\r\n\n  "中文 && `x`"\n}\n\n';
    render(
      createElement(
        CodeBlock,
        null,
        createElement(CodeBlockActions, null, createElement(CodeBlockCopyButton, { value: code })),
        createElement(HighlightedCode, { language: "ts", code }),
      ),
    );
    const names = { en: ["Copy", "Copied"], "zh-CN": ["复制", "已复制"] }[language];
    expect([t("web.codeBlock.copy"), t("web.codeBlock.copied")]).toEqual(names);
    const button = screen.getByRole("button");
    const status = button.parentElement?.querySelector("[aria-live=polite]");
    const seen = () => [button.getAttribute("aria-label"), status?.textContent];
    expect(seen()).toEqual([names[0], ""]);
    await act(async () => button.click());
    expect(clipboard).toBe(code);
    expect(seen()).toEqual([names[1], names[1]]);
    act(() => void vi.advanceTimersByTime(1999));
    expect(seen()).toEqual([names[1], names[1]]);
    act(() => void vi.advanceTimersByTime(1));
    expect(seen()).toEqual([names[0], ""]);
  });
});
