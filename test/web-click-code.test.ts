import "./utils/dom.ts";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeSettings } from "../src/services/config.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { initI18n, t } from "../src/utils/i18n.ts";
import { docUrl } from "../src/web/app/files.ts";
import { FAKE_ID } from "./utils/fake-init.ts";
import { closeWeb, openWeb } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 显示代码的四处: md 里的代码块, 文字文件, 使用文档, 错误页; 有没有颜色、行号、文件名, 复制出来的是什么

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
  initI18n("en");
});

const blocks = () => [...document.querySelectorAll<HTMLElement>("[data-slot=code-block]")];
const contentOf = (block: HTMLElement) =>
  block.querySelector<HTMLElement>("[data-slot=code-block-content]");
const isColored = (block: HTMLElement) => block.querySelector("[style*=--shiki]") !== null;

/** 读出一个代码块: 一行行的字, 有没有颜色、行号、折行, 标题栏里写什么 */
const read = (block: HTMLElement) => ({
  lines: [...block.querySelectorAll("[data-slot=code-block-line-content]")].map(
    ({ textContent }) => (textContent === "\n" ? "" : textContent),
  ),
  colored: isColored(block),
  numbered: contentOf(block)?.hasAttribute("data-numbered"),
  wrap: contentOf(block)?.hasAttribute("data-wrap"),
  title: block.querySelector("[data-slot=code-block-title]")?.textContent,
});

/** 等第几块上好色, 这时其他该有颜色的也有了 */
const colored = (index: number) =>
  waitFor(() => expect(blocks()[index] && isColored(blocks()[index])).toBe(true));

/** 点一个代码块的复制按钮, 返回复制出来的 */
async function copy({ user }: Awaited<ReturnType<typeof openWeb>>, block?: HTMLElement) {
  if (!block) throw new Error("the code block is not there");
  await user.click(within(block).getByRole("button", { name: t("web.codeBlock.copy") }));
  await within(block).findByRole("button", { name: t("web.codeBlock.copied") });
  return navigator.clipboard.readText();
}

/** 在项目里写一份文件, 打开它 */
function openFile(name: string, text: string) {
  const path = join(project.root, name);
  writeFileSync(path, text);
  return openWeb(docUrl(webUrl("/project"), path));
}

const plain = { colored: false, numbered: false, wrap: false, title: undefined };

describe("a code block in a document", () => {
  it("takes its color from the language written on it, and is plain without a known one", async () => {
    await openFile(
      "a.md",
      [
        "```\nconst a = 1;\n```",
        "```cobol\nMOVE 1 TO A.\n```",
        "    const a = 1;",
        "```ts\n```",
        "行内的 `const a = 1;`",
        '```TS title="a.ts"\nconst a = 1;\n\n\tlet b;\n```',
        "```bash\necho 1\n```",
      ].join("\n\n"),
    );
    await colored(4);
    await colored(5);
    expect(blocks().map(read)).toEqual([
      { ...plain, lines: ["const a = 1;"] },
      { ...plain, lines: ["MOVE 1 TO A."] },
      { ...plain, lines: ["const a = 1;"] },
      { ...plain, lines: [""] },
      { ...plain, lines: ["const a = 1;", "", "\tlet b;"], colored: true },
      { ...plain, lines: ["echo 1"], colored: true },
    ]);
  });

  it("is copied to the letter, without the last line break", async () => {
    const code = "if (a < b) {\n\n\tb();  \n}\n";
    const app = await openFile("a.md", `\`\`\`ts\n${code}\n\`\`\`\n`);
    await colored(0);
    expect(blocks().map(read)[0]?.lines).toEqual(["if (a < b) {", "", "\tb();  ", "}", ""]);
    expect(await copy(app, blocks()[0])).toBe(code);
  });
});

describe("a text file", () => {
  const code = "# a\n\nif true; then\n\techo 1\nfi\n";
  const lines = ["# a", "", "if true; then", "\techo 1", "fi"];

  it.each(["run.sh", "RUN.SH"])("has line numbers and the colors of %s", async (name) => {
    const app = await openFile(name, code);
    await colored(0);
    expect(blocks().map(read)).toEqual([{ ...plain, lines, colored: true, numbered: true }]);
    expect(await copy(app, blocks()[0])).toBe(code);
  });

  it("has line numbers but no color without an extension", async () => {
    const app = await openFile("sh", code);
    expect(blocks().map(read)).toEqual([{ ...plain, lines, numbered: true }]);
    expect(await copy(app, blocks()[0])).toBe(code);
  });

  it("is shown as it is above 100,000 characters, and can be copied", async () => {
    const long = `${code}${"x".repeat(100_000)}\n`;
    const app = await openFile("run.sh", long);
    expect(blocks().map(read)).toEqual([{ ...plain, lines: [] }]);
    expect(blocks()[0]?.textContent).toBe(long);
    expect(await copy(app, blocks()[0])).toBe(long);
  });
});

it.each(["zh-CN", "en"] as const)(
  "shows release.md by name in the %s user guide",
  async (language) => {
    changeSettings(project.home, FAKE_ID, { levels: {}, languages: { output: language } });
    initI18n(language);
    const app = await openWeb("/guide");
    await colored(0);
    const lines = [
      "# 0.1.0",
      "",
      "Comfortable reading at night",
      "",
      "## Story",
      "",
      "- C1 Add dark mode",
      "  - T1 Dark palette and system-driven theme",
      "  - T2 Theme toggle button in the header",
      "  - T3 Style the theme toggle button to match header nav links",
    ];
    expect(blocks().map(read)).toEqual([{ ...plain, lines, colored: true, title: "release.md" }]);
    const header = blocks()[0]?.querySelector<HTMLElement>("[data-slot=code-block-header]");
    expect(header?.querySelector("svg")).not.toBeNull();
    expect(header && within(header).getAllByRole("button")).toHaveLength(1);
    expect(await copy(app, blocks()[0])).toBe(lines.join("\n"));
  },
);

it("wraps the message on the error page, without colors or numbers", async () => {
  project.db.close();
  writeFileSync(cairnPaths(project.root).db, "not a database\n".repeat(50));
  const app = await openWeb(webUrl("/pool"));
  const message = "file is not a database";
  expect(blocks().map(read)).toEqual([{ ...plain, lines: [], wrap: true }]);
  expect(blocks()[0]?.querySelector("code")?.textContent).toBe(message);
  expect(await copy(app, blocks()[0])).toBe(message);
});
