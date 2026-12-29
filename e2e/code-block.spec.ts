import { writeFileSync } from "node:fs";
import { join } from "node:path";
import type { Page } from "@playwright/test";
import { t } from "../src/utils/i18n.ts";
import type { Cairn, Web } from "./utils/cairn.ts";
import { button } from "./utils/page.ts";
import { expect, open, test } from "./utils/test.ts";

// 代码块: 复制按钮什么时候出来, 复制和拖选得到什么, 长行怎么滚, 颜色跟着外观和内容换

const SCRIPT = `#!/usr/bin/env bash
set -e

for name in a b; do
  echo "$name"
done
`;

const LONG = `const text = "${"long ".repeat(60).trim()}";`;
const DOCUMENT = `# Notes\n\n\`\`\`ts\n${LONG}\n\n\tlet a;\n\`\`\`\n`;

/** 在项目里写一份文件, 打开它, 返回它的路径 */
async function openFile(
  page: Page,
  { cairn, web }: { cairn: Cairn; web: Web },
  name: string,
  text: string,
): Promise<string> {
  const path = join(cairn.root, name);
  writeFileSync(path, text);
  await open(page, `${web.url}/project/doc?${new URLSearchParams({ path })}`);
  return path;
}

const code = (page: Page) => page.locator("main pre");
const lines = (page: Page) => code(page).locator("[data-slot=code-block-line]");

/** 找放复制按钮的那一层, 藏起来时它是透明的 */
const actions = (page: Page) => page.locator("main [data-slot=code-block-actions]");

const copyButton = (page: Page) => button(page, t("web.codeBlock.copy"));

/** 列出代码用到的颜色, 去掉重复的 */
const colors = (page: Page) =>
  code(page)
    .locator("[style*=--shiki]")
    .evaluateAll((words) => [...new Set(words.map((word) => getComputedStyle(word).color))]);

/** 算出每一行画的行号, 没有画的是 undefined */
const numbers = (page: Page) =>
  lines(page).evaluateAll((all) => {
    const amount = (counter: string) => Number(/^line (-?\d+)$/.exec(counter)?.[1]);
    const box = all[0]?.closest("pre");
    let number = box ? amount(getComputedStyle(box).counterReset) : Number.NaN;
    return all.map((line) => {
      number += amount(getComputedStyle(line).counterIncrement);
      const drawn = getComputedStyle(line, "::before").content.startsWith("counter(line)");
      return drawn ? number : undefined;
    });
  });

/** 读剪贴板; 无界面的 Chrome 有自己的一份, 不碰系统的 */
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

/** 量一个东西的四边 */
async function box(page: Page, line: "first" | "last") {
  const found = await lines(page)[line]().boundingBox();
  if (!found) throw new Error(`the ${line} line is not drawn`);
  return { ...found, right: found.x + found.width, middle: found.y + found.height / 2 };
}

test("shows the copy button only while the block is pointed at or focused", async ({
  page,
  web,
  cairn,
}) => {
  await openFile(page, { cairn, web }, "notes.md", DOCUMENT);
  await expect(actions(page)).toHaveCSS("opacity", "0");
  await code(page).hover();
  await expect(actions(page)).toHaveCSS("opacity", "1");
  await page.getByRole("heading", { name: "Notes" }).hover();
  await expect(actions(page)).toHaveCSS("opacity", "0");

  // 从它前面的一个按钮按 Tab 移进去
  await button(page, t("web.file.openInEditor")).focus();
  await page.keyboard.press("Tab");
  await expect(copyButton(page)).toBeFocused();
  await expect(actions(page)).toHaveCSS("opacity", "1");
  // 再按一次停在代码上, 能用方向键滚
  await page.keyboard.press("Tab");
  await expect(code(page)).toBeFocused();
  await expect(actions(page)).toHaveCSS("opacity", "1");
  await page.keyboard.press("Tab");
  await expect(actions(page)).toHaveCSS("opacity", "0");
});

test.describe("the clipboard", () => {
  test.use({ permissions: ["clipboard-read", "clipboard-write"] });

  test("gets the code to the letter from the copy button", async ({ page, web, cairn }) => {
    await openFile(page, { cairn, web }, "notes.md", DOCUMENT);
    await code(page).hover();
    await copyButton(page).click();
    await expect(button(page, t("web.codeBlock.copied"))).toBeVisible();
    expect(await clipboard(page)).toBe(`${LONG}\n\n\tlet a;`);
    await expect(copyButton(page)).toBeVisible();
    await expect(page.locator("[data-sonner-toast]")).toHaveCount(0);

    await openFile(page, { cairn, web }, "run.sh", SCRIPT);
    await code(page).hover();
    await copyButton(page).click();
    await expect.poll(() => clipboard(page)).toBe(SCRIPT);
  });

  test("gets no line numbers from a selection, and keeps the empty lines", async ({
    page,
    web,
    cairn,
  }) => {
    await openFile(page, { cairn, web }, "run.sh", SCRIPT);
    await expect.poll(async () => (await colors(page)).length).toBeGreaterThan(1);
    expect(await numbers(page)).toEqual([1, 2, 3, 4, 5, 6]);
    const [first, last] = [await box(page, "first"), await box(page, "last")];
    // 从第一行的行号上开始拖
    await page.mouse.move(first.x + 2, first.middle);
    await page.mouse.down();
    await page.mouse.move(last.right - 2, last.middle, { steps: 5 });
    await page.mouse.up();
    await page.keyboard.press("ControlOrMeta+c");
    await expect.poll(() => clipboard(page)).toBe(SCRIPT.trimEnd());
  });
});

test("scrolls a long line inside the block, not the page", async ({ page, web, cairn }) => {
  await openFile(page, { cairn, web }, "notes.md", DOCUMENT);
  const overflow = (selector: string) =>
    page
      .locator(selector)
      .evaluate(({ scrollWidth, clientWidth, scrollLeft }) => [
        scrollWidth - clientWidth,
        scrollLeft,
      ]);
  const [hidden, before] = await overflow("main pre");
  expect(hidden).toBeGreaterThan(500);
  expect(before).toBe(0);
  // 没有折行: 和只有几个字的那一行一样高
  expect((await box(page, "first")).height).toBe((await box(page, "last")).height);
  await code(page).hover();
  await page.mouse.wheel(300, 0);
  await expect.poll(async () => (await overflow("main pre"))[1]).toBe(300);
  expect(await overflow("html")).toEqual([0, 0]);
});

test("changes its colors with the appearance, without a reload", async ({ page, web, cairn }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await openFile(page, { cairn, web }, "run.sh", SCRIPT);
  await expect.poll(async () => (await colors(page)).length).toBeGreaterThan(1);
  const light = await colors(page);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator("html")).toHaveClass(/dark/);
  const dark = await colors(page);
  expect(dark.length).toBeGreaterThan(1);
  // GitHub 的两套里只有注释的颜色一样
  expect(dark.filter((color) => light.includes(color))).toEqual(["rgb(106, 115, 125)"]);
});

test("keeps the colors and numbers right when the file changes", async ({ page, web, cairn }) => {
  const path = await openFile(page, { cairn, web }, "run.sh", SCRIPT);
  await expect.poll(async () => (await colors(page)).length).toBeGreaterThan(1);
  const before = await code(page).innerHTML();

  // 前面多一行, 后面的每一行都换了号
  writeFileSync(path, SCRIPT.replace("set -e\n", '# "a" and "b"\nset -eu\n'));
  await expect(lines(page).nth(2)).toHaveText("set -eu");
  expect(await numbers(page)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  const updated = await code(page).innerHTML();
  expect(updated).not.toBe(before);

  // 和重新打开的一样
  await page.reload();
  await expect.poll(() => code(page).innerHTML()).toBe(updated);
  expect((await colors(page)).length).toBeGreaterThan(1);
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true });

  test("always shows the copy button", async ({ page, web, cairn }) => {
    await openFile(page, { cairn, web }, "notes.md", DOCUMENT);
    await expect(copyButton(page)).toBeInViewport();
    await expect(actions(page)).toHaveCSS("opacity", "1");
  });
});
