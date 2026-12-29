import { describe, expect, it } from "vitest";
import { fileName, isUrl, shortPath, splitLinks, urlHost } from "../src/domain/links.ts";

// 一句话里的网址和绝对路径: 哪些认, 到哪里结束, 显示什么名字

/** 只留认出来的网址和路径 */
function linksIn(text: string): string[] {
  return splitLinks(text)
    .filter((part) => part.kind !== "text")
    .map((part) => (part.kind === "url" ? part.url : part.path));
}

describe("isUrl and urlHost", () => {
  it("accept http and https only, and drop www.", () => {
    expect(["https://a.com/x", "HTTP://a.com", "/a/b.md", "a.com", "https://"].map(isUrl)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
    expect(urlHost("https://www.figma.com/design/x")).toBe("figma.com");
  });
});

describe("shortPath", () => {
  it("keeps the last two parts after an ellipsis", () => {
    expect(["/tmp/wt/t1", "/a/b/wt/t1/", "C:\\a\\wt\\t1"].map(shortPath)).toEqual([
      "…/wt/t1",
      "…/wt/t1",
      "…/wt/t1",
    ]);
  });
});

describe("fileName", () => {
  it("takes the last part of a path, with or without a trailing slash", () => {
    expect(["/a/讨论.md", "/a/docs/", "C:\\a\\b.md", "b.md"].map(fileName)).toEqual([
      "讨论.md",
      "docs",
      "b.md",
      "b.md",
    ]);
  });
});

describe("splitLinks", () => {
  it("keeps every character, in order", () => {
    expect(splitLinks("对照 /a/组件树.md 核对，见 https://a.com/x。")).toEqual([
      { kind: "text", text: "对照 " },
      { kind: "path", path: "/a/组件树.md" },
      { kind: "text", text: " 核对，见 " },
      { kind: "url", url: "https://a.com/x" },
      { kind: "text", text: "。" },
    ]);
    expect(splitLinks("没有链接")).toEqual([{ kind: "text", text: "没有链接" }]);
    expect(splitLinks("/a/b.md")).toEqual([{ kind: "path", path: "/a/b.md" }]);
  });

  it("stops a path at the words that follow it", () => {
    for (const text of [
      "/a/b.md（第 1 节）",
      "（见 /a/b.md）后",
      "(/a/b.md)和",
      "/a/b.md的第 3 节",
      "/a/b.md, 然后",
      "/a/b.md:12",
      "看 `/a/b.md` 就行",
    ]) {
      expect(linksIn(text), text).toEqual(["/a/b.md"]);
    }
  });

  it("stops at a closing bracket that was opened before the link", () => {
    expect(linksIn("（见 /a/docs）后")).toEqual(["/a/docs"]);
    expect(linksIn("(见 https://a.com/x)后")).toEqual(["https://a.com/x"]);
  });

  it("stops a URL at Chinese brackets, commas and ellipses right after it", () => {
    for (const text of [
      "https://a.com/x（见第 2 节）",
      "（https://a.com/x）后",
      "https://a.com/x、后面",
      "https://a.com/x…后面",
    ]) {
      expect(linksIn(text), text).toEqual(["https://a.com/x"]);
    }
    expect(linksIn("https://a.com/x、https://b.com/y")).toEqual([
      "https://a.com/x",
      "https://b.com/y",
    ]);
  });

  it("keeps punctuation that belongs to the file name or the URL", () => {
    expect(linksIn("/a/做什么、不做什么.md、/a/b/c.d.md")).toEqual([
      "/a/做什么、不做什么.md",
      "/a/b/c.d.md",
    ]);
    expect(linksIn("/a/设计（C68）.md。")).toEqual(["/a/设计（C68）.md"]);
    expect(linksIn("https://en.wikipedia.org/wiki/A_(b), 对")).toEqual([
      "https://en.wikipedia.org/wiki/A_(b)",
    ]);
  });

  it("pairs the backticks from the left", () => {
    expect(linksIn("`/a/b.md` 见 /c/d.md 和 `foo`")).toEqual(["/a/b.md", "/c/d.md"]);
    expect(linksIn("`foo` 见 /c/d.md, 跑 `cat /e/f.md`")).toEqual(["/c/d.md"]);
  });

  it("does not take commands, relative paths and slashes between words for paths", () => {
    for (const text of [
      "先跑 /help",
      "读/写/改",
      "src/web/app",
      "~/.cairn_data/x",
      "<HOME>/a/b",
      '`/usr/bin/grep -rn "x" src/a/b`',
      "https://",
    ]) {
      expect(linksIn(text), text).toEqual([]);
    }
  });
});
