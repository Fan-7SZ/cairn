import { createElement, useState } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, RouterProvider } from "react-router";
import { describe, expect, it } from "vitest";
import { t } from "../src/utils/i18n.ts";
import { type MarkdownSource, useMarkdown } from "../src/web/app/components/markdown.tsx";
import { docTarget } from "../src/web/app/doc-links.ts";
import { docUrl, imageUrl } from "../src/web/app/files.ts";
import type { Heading } from "../src/web/app/markdown-plugins.ts";

// 排版显示 md: 链接指向哪里, 各种写法画成什么, 目录里有哪几条

const FILE = "/docs/产品 #1/100%/a.md";
const OWNER = "/12345678/cards/C1";

/** 排好一份 md, 返回 HTML 和目录; files 是真有的文件 */
function render(text: string, files: string[] = []) {
  let headings: Heading[] = [];
  function Page(source: MarkdownSource) {
    const markdown = useMarkdown(source);
    headings = markdown.headings;
    return markdown.content;
  }
  const element = createElement(Page, { text, path: FILE, owner: OWNER, files });
  const router = createMemoryRouter([{ path: "*", element }], {
    initialEntries: [docUrl(OWNER, FILE)],
  });
  const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
  return { html, headings };
}

/** 去掉标签和排样式的属性, 只看标签名和字 */
const plain = (text: string, files?: string[]) =>
  render(text, files)
    .html.replace(/^<div[^>]*>|<\/div>$/g, "")
    .replace(/ (class|data-[a-z-]+)="[^"]*"/g, "");

/** 取出每个链接的地址, 换回没转义的样子 */
const hrefs = (text: string, files?: string[]) =>
  [...render(text, files).html.matchAll(/href="([^"]*)"/g)].map(([, href = ""]) =>
    href.replaceAll("&amp;", "&"),
  );

describe("where an address in a document points", () => {
  const file = (path: string, hash = "") => ({ kind: "file", path, hash });

  it.each([
    ["b.md", file("/docs/产品 #1/100%/b.md")],
    ["./b.md#%E5%AE%89%E8%A3%85", file("/docs/产品 #1/100%/b.md", "#%E5%AE%89%E8%A3%85")],
    ["../b.md", file("/docs/产品 #1/b.md")],
    ["../../../../b.md", file("/b.md")],
    ["sub/%E5%9B%BE%20%231/50%25.png", file("/docs/产品 #1/100%/sub/图 #1/50%.png")],
    ["图 1.png", file("/docs/产品 #1/100%/图 1.png")],
    ["what?.md", file("/docs/产品 #1/100%/what?.md")],
    ["/tmp/a%20b.md", file("/tmp/a b.md")],
    // 没编码的 % 照原样
    ["/tmp/100%.md", file("/tmp/100%.md")],
  ])("finds the local file: %s", (href, target) => {
    expect(docTarget(href, FILE)).toEqual(target);
  });

  it("keeps web addresses and headings on this page", () => {
    for (const url of ["https://a.com/b?c#d", "mailto:a@b.com", "//a.com/b"]) {
      expect(docTarget(url, FILE)).toEqual({ kind: "url", url });
    }
    expect(docTarget("#a", FILE)).toEqual({ kind: "heading", hash: "#a" });
  });

  it("works out paths on Windows", () => {
    const from = "C:\\docs\\产品 #1\\a.md";
    expect(docTarget("../b%20c.md#d", from)).toEqual(file("C:/docs/b c.md", "#d"));
    expect(docTarget("D:/b.md", from)).toEqual(file("D:/b.md"));
  });
});

describe("a formatted document", () => {
  it("opens web addresses in a new tab, and the rest inside the app", () => {
    const { html } = render("[网](https://a.com)");
    expect(html).toMatch(/<a [^>]*href="https:\/\/a\.com"/);
    expect(html).toMatch(/<a [^>]*target="_blank"/);
    expect(render("[文](b.md) [题](#a)").html).not.toContain("target=");
  });

  it("ends a web address in a sentence before Chinese punctuation", () => {
    expect(hrefs("见 https://a.com/b，和https://c.com/d。后面")).toEqual([
      "https://a.com/b",
      "https://c.com/d",
    ]);
    expect(render("见 https://a.com/b，后面").html).toContain("，后面");
    expect(hrefs("https://a.com/b（见第 2 节）、https://c.com/d、https://e.com/f…")).toEqual([
      "https://a.com/b",
      "https://c.com/d",
      "https://e.com/f",
    ]);
    // 特意写成链接的照原样
    const written = "https://a.com/%E4%B8%80%EF%BC%8C%E4%BA%8C";
    expect(hrefs("[https://a.com/一，二](https://a.com/一，二)")).toEqual([written]);
  });

  it("links to headings on this page and to local files with their heading", () => {
    const here = docUrl(OWNER, FILE);
    const other = docUrl(OWNER, "/docs/产品 #1/b c.md");
    expect(hrefs("[a](#x) [b](<../b c.md#安装>) [c](../b%20c.md)")).toEqual([
      `${here}#x`,
      `${other}#%E5%AE%89%E8%A3%85`,
      other,
    ]);
  });

  it("links to a path with a drive letter", () => {
    expect(hrefs("[a](D:/b.md)")).toEqual([docUrl(OWNER, "D:/b.md")]);
  });

  it("does not link an address that runs a script", () => {
    expect(plain("[a](javascript:alert(1))")).toBe("<p>a</p>");
  });

  it("links code that is one file that exists, not a path inside a command or a link", () => {
    const files = ["/tmp/a", "/tmp/a.txt"];
    expect(hrefs("`/tmp/a b.txt`、`cat /tmp/a.txt`、`a.txt`", files)).toEqual([]);
    expect(hrefs("`/tmp/a.txt`", files)).toEqual([docUrl(OWNER, "/tmp/a.txt")]);
    expect(plain("`/tmp/a.txt`", files)).toContain("<code><span>/tmp/a.txt</span></code>");
    expect(hrefs("[`/tmp/a.txt`](b.md)", files)).toEqual([
      docUrl(OWNER, "/docs/产品 #1/100%/b.md"),
    ]);
  });

  it("shows code that is a path without a file as ordinary code", () => {
    expect(hrefs("`/posts/1`、`/tmp/b.txt`", ["/tmp/a.txt"])).toEqual([]);
    expect(plain("`/posts/1`")).toBe(
      "<p><span><span></span><code><span>/posts/1</span></code></span></p>",
    );
  });

  it("is laid out once while only the files change", () => {
    const seen: ReturnType<typeof useMarkdown>[] = [];
    function Page({ files }: Pick<MarkdownSource, "files">) {
      const [again, setAgain] = useState(false);
      seen.push(
        useMarkdown({
          text: "## 一\n`/tmp/a.txt`",
          path: FILE,
          owner: OWNER,
          files: again ? [] : files,
        }),
      );
      if (!again) setAgain(true);
      return null;
    }
    renderToStaticMarkup(createElement(Page, { files: ["/tmp/a.txt"] }));
    expect(seen).toHaveLength(2);
    expect(seen[1]?.headings).toBe(seen[0]?.headings);
  });

  it("keeps the text of inline code as it is written", () => {
    const text = "git commit --no-verify -m a-b src/a-b.ts -- - ";
    expect(render(`见 \`${text}\``).html.replace(/<[^>]*>/g, "")).toBe(`见 ${text}`);
  });

  it("takes local images from /image, and keeps web and inline ones", () => {
    const sources = (text: string) =>
      [...render(text).html.matchAll(/<img [^>]*src="([^"]*)"/g)].map((match) => match[1]);
    const inline = "data:image/gif;base64,R0lGODlhAQABAAAAACw=";
    expect(sources(`![a](../b.png) ![b](https://a.com/b.png) ![c](${inline})`)).toEqual([
      imageUrl("/docs/产品 #1/b.png"),
      "https://a.com/b.png",
      inline,
    ]);
  });

  it("breaks the line at <br>, and shows other tags as they are written", () => {
    expect(plain("一<br>二<br/>三")).toBe("<p>一<br/>\n二<br/>\n三</p>");
    expect(plain("升到 <version> 以后")).toBe("<p>升到 &lt;version&gt; 以后</p>");
    expect(plain("<script>alert(1)</script>")).toBe("<p>&lt;script&gt;alert(1)&lt;/script&gt;</p>");
    expect(plain("<div>\n一<br>二\n</div>")).toBe(
      "<p>&lt;div&gt;<br/>\n一<br/>\n二<br/>\n&lt;/div&gt;</p>",
    );
    expect(plain("`<br>`")).toContain("<code>&lt;br&gt;</code>");
  });

  it("keeps spaces and line breaks in a code block, without the last one", () => {
    const lines = ["if (a) {", "  b--;", "}"].map((line) => `<span><span>${line}</span></span>`);
    const html = plain("```ts\nif (a) {\n  b--;\n}\n```");
    expect(html.slice(html.indexOf("<code>"))).toBe(`<code>${lines.join("")}</code></pre></div>`);
  });

  it("shows tables, struck text and task lists", () => {
    const table = plain("| a | b |\n| - | -: |\n| 1 | `2` |");
    expect(table.match(/<(table|thead|tbody|tr|th|td)\b/g)).toHaveLength(9);
    expect(render("| a |\n| -: |\n| 1 |").html.match(/text-right/g)).toHaveLength(2);
    expect(plain("~~a~~")).toBe("<p><del>a</del></p>");
    const { html } = render("- [x] a\n- [ ] b");
    const labels = [...html.matchAll(/aria-label="([^"]*)"/g)].map((match) => match[1]);
    expect(labels).toEqual([t("web.doc.checked"), t("web.doc.unchecked")]);
  });

  it("makes text bold when it ends in punctuation right before Chinese", () => {
    const strong = (text: string) => `<strong>${text}</strong>`;
    expect(plain("**1. 先留底。**动手")).toBe(`<p>${strong("1. 先留底。")}动手</p>`);
    expect(plain("**“加粗”**后面")).toBe(`<p>${strong("“加粗”")}后面</p>`);
    expect(plain("见**（一）**说明")).toBe(`<p>见${strong("（一）")}说明</p>`);
    expect(plain("**a (b)**说明")).toBe(`<p>${strong("a (b)")}说明</p>`);
    expect(plain("| **甲。**乙 |\n| - |")).toContain(`${strong("甲。")}乙`);
  });

  it("keeps asterisks that do not mark bold text", () => {
    expect(plain("2 ** 3 ** 4，a ** b")).toBe("<p>2 ** 3 ** 4，a ** b</p>");
    expect(plain("\\*\\*甲。\\*\\*乙")).toBe("<p>**甲。**乙</p>");
    expect(plain("`**甲。**乙`")).toContain("<code>**甲。**乙</code>");
    expect(plain("```\n**甲。**乙\n```")).toContain(
      "<code><span><span>**甲。**乙</span></span></code>",
    );
  });

  it("starts a numbered list at its own number", () => {
    expect(plain("3. a\n4. b")).toMatch(/^<ol start="3">/);
  });
});

describe("headings for the outline", () => {
  it("are the second and third levels, with the same ids as on the page", () => {
    const { html, headings } = render(
      "# 一\n## 安装\n### `cairn init` 和 <version>\n#### 四\n## 安装",
    );
    expect(headings).toEqual([
      { id: "安装", text: "安装", level: 2 },
      { id: "cairn-init-和-", text: "cairn init 和 <version>", level: 3 },
      { id: "安装-1", text: "安装", level: 2 },
    ]);
    const ids = [...html.matchAll(/<h[23][^>]* id="([^"]*)"/g)].map((match) => match[1]);
    expect(ids).toEqual(headings.map(({ id }) => id));
  });

  it("are empty without any", () => {
    expect(render("# 一\n\n字").headings).toEqual([]);
  });
});
