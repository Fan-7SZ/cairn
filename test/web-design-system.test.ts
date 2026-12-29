import { readFileSync } from "node:fs";
import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { initI18n as initFromCore } from "#core/utils/i18n.ts";
import { initI18n } from "../src/utils/i18n.ts";
import { Logo, LogoWithName, logoIconUrl } from "../src/web/app/components/logo.tsx";
import { Body, Caption, Code, Display, Title } from "../src/web/app/ui/text.tsx";

// 网页的设计系统: #core/ 别名读到哪份代码, 颜色变量齐不齐, 文字组件画成什么标签

const css = readFileSync(new URL("../src/web/app/app.css", import.meta.url), "utf8");

/** 取一个选择器的大括号里的内容 */
function ruleBody(selector: string): string {
  return css.split(`\n${selector} {\n`)[1]?.split("\n}")[0] ?? "";
}

/** 取一个选择器的大括号里声明的颜色变量名 */
function colorNames(selector: string): string[] {
  const names = [...ruleBody(selector).matchAll(/^ {2}--([a-z-]+):/gm)].map(
    (match) => match[1] ?? "",
  );
  return names.filter((name) => name !== "radius");
}

/** 取一个选择器里品牌色的值 */
function primaryColor(selector: string): string | undefined {
  return ruleBody(selector).match(/^ {2}--primary: (#[0-9a-f]{6});$/m)?.[1];
}

/** 画成 HTML */
function html(element: ReactElement): string {
  return renderToStaticMarkup(element);
}

describe("#core/ alias", () => {
  it("loads the same module as src/, not the compiled dist/", () => {
    expect(initFromCore).toBe(initI18n);
  });
});

describe("colors in app.css", () => {
  it("has the same 43 names in light and dark, each one registered for Tailwind", () => {
    const light = colorNames(":root");
    const registered = [...css.matchAll(/--color-([a-z-]+): var\(--([a-z-]+)\);/g)];
    expect(light).toHaveLength(43);
    expect(colorNames(".dark")).toEqual(light);
    expect(registered.map((match) => match[1])).toEqual(light);
    expect(registered.map((match) => match[2])).toEqual(light);
  });
});

/** 取一个组件里每段图形的形状 */
function shapes(element: ReactElement): (string | undefined)[] {
  return [...html(element).matchAll(/<path d="([^"]+)"/g)].map((match) => match[1]);
}

describe("logo", () => {
  it("has the same icon with and without the name", () => {
    const [icon, ...others] = shapes(Logo());
    expect(icon).toMatch(/^M.+Z$/);
    expect(others).toEqual([]);
    expect(shapes(LogoWithName())).toEqual([icon, expect.stringMatching(/^M.+Z$/)]);
  });

  it("reads as cairn when it shows the name", () => {
    expect(html(LogoWithName())).toMatch(/^<svg [^>]*role="img" aria-label="cairn">/);
  });

  it("is the tab icon too, in the brand colors of app.css", () => {
    const [type, data = ""] = logoIconUrl().split(",");
    const light = primaryColor(":root");
    const dark = primaryColor(".dark");
    expect(type).toBe("data:image/svg+xml");
    expect(decodeURIComponent(data)).toBe(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256"><style>path{fill:${light}}@media(prefers-color-scheme:dark){path{fill:${dark}}}</style><path d="${shapes(Logo())[0]}"/></svg>`,
    );
  });
});

describe("text components", () => {
  it("use p, h1 to h3 and code unless another tag is asked for", () => {
    const tagOf = (element: ReactElement) => html(element).match(/^<(\w+)/)?.[1];
    expect(tagOf(Display({ children: "x" }))).toBe("p");
    expect(tagOf(Title({ size: "large", children: "x" }))).toBe("h1");
    expect(tagOf(Title({ size: "medium", children: "x" }))).toBe("h2");
    expect(tagOf(Title({ size: "small", children: "x" }))).toBe("h3");
    expect(tagOf(Body({ children: "x" }))).toBe("p");
    expect(tagOf(Caption({ children: "x" }))).toBe("p");
    expect(tagOf(Code({ children: "x" }))).toBe("code");
    expect(tagOf(Title({ as: "h2", size: "large", children: "x" }))).toBe("h2");
  });

  it("passes on the attributes of the tag, and keeps its own font size next to a tone", () => {
    expect(html(Body({ as: "label", htmlFor: "title", strong: true, children: "x" }))).toBe(
      '<label for="title" class="text-sm font-medium">x</label>',
    );
    expect(html(Title({ size: "small", strong: true, children: "x" }))).toBe(
      '<h3 class="text-base leading-snug font-semibold">x</h3>',
    );
    expect(html(Code({ tone: "muted", children: "x" }))).toBe(
      '<code class="font-mono [font-variant-ligatures:none] text-code-medium leading-5 font-normal text-muted-foreground">x</code>',
    );
  });

  it("does not compile a combination that has no text style (checked by npx tsc -p test only)", () => {
    // @ts-expect-error body-small 没有加粗的一条
    Body({ size: "small", strong: true });
    // @ts-expect-error title-large 没有加粗的一条
    Title({ size: "large", strong: true });
    // @ts-expect-error title-medium 没有加粗的一条
    Title({ size: "medium", strong: true });
    // @ts-expect-error 页面上不写 className
    Body({ className: "text-lg" });
  });
});
