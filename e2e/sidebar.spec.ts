import type { Locator, Page } from "@playwright/test";
import { t } from "../src/utils/i18n.ts";
import { button } from "./utils/page.ts";
import { addStory } from "./utils/story.ts";
import { expect, open, test } from "./utils/test.ts";

// 收起、展开侧栏, 窗口窄时浮在页面上面

const collapse = (page: Page) => button(page, t("web.sidebar.collapse"));
const expand = (page: Page) => button(page, t("web.sidebar.expand"));
/** 侧栏里的一个入口, 收起以后在窗口外面 */
const entry = (page: Page) => page.getByRole("link", { name: t("web.page.inbox"), exact: true });
/** 正文, 浮层开着时读屏读不到它, 按标签找 */
const main = (page: Page) => page.locator("main");
const overlay = (page: Page) =>
  page.getByRole("dialog", { name: t("web.sidebar.name"), exact: true });

/** 量一个东西左边在哪、多宽 */
const across = async (each: Locator) => {
  const box = await each.boundingBox();
  if (!box) throw new Error("it is not drawn");
  return [box.x, box.width];
};

/** 整页能左右滚多远 */
const scrolls = (page: Page) =>
  page.locator("html").evaluate((each) => each.scrollWidth - each.clientWidth);

test("stays collapsed after a reload, and Tab skips what is in it", async ({
  page,
  context,
  web,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, web.url);
  await expect(expand(page)).toBeHidden();
  expect(await across(main(page))).toEqual([256, 1184]);

  await collapse(page).click();
  await expect.poll(() => across(main(page))).toEqual([0, 1440]);
  await expect(entry(page)).not.toBeInViewport();

  await page.reload();
  // 服务端画的第一眼就是收着的
  expect(await across(main(page))).toEqual([0, 1440]);
  await open(page, web.url);
  await page.keyboard.press("Tab");
  // 侧栏在页面里排在前面, 先到按钮就是跳过了它
  await expect(expand(page)).toBeFocused();
  expect((await context.cookies()).map(({ name }) => name)).toEqual([]);

  await page.keyboard.press("Enter");
  await expect.poll(() => across(main(page))).toEqual([256, 1184]);
  await open(page, web.url);
  for (let step = 0; step < 6; step++) await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: t("web.page.overview"), exact: true })).toBeFocused();
});

test("leaves the other tab alone until it is reloaded", async ({ page, context, web }) => {
  await open(page, web.url);
  const other = await context.newPage();
  await open(other, web.url);
  const saved = page.waitForResponse((response) => response.url().endsWith("/save-layout"));
  await page.keyboard.press("ControlOrMeta+b");
  await expect(expand(page)).toBeVisible();
  expect((await saved).ok()).toBe(true);
  // 等它自己取过一次最新的
  await other.waitForResponse((response) => new URL(response.url()).pathname.endsWith(".data"));
  await expect(entry(other)).toBeInViewport();
  await expect(expand(other)).toBeHidden();
  await other.reload();
  await expect(expand(other)).toBeVisible();
  await expect(entry(other)).not.toBeInViewport();
});

test("does not cover what is next to the button that expands it", async ({ page, web, cairn }) => {
  cairn.addVersion({ type: "y", goal: "People can sign in" });
  const { card, task } = await addStory(cairn, {
    title: "Sign in",
    state: "developing",
    version: "V1",
  });
  await cairn.run(["box", "add", "Login page"]);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, web.url);
  await collapse(page).click();
  await expect(expand(page)).toBeVisible();

  const first: [string, (scope: Locator) => Locator][] = [
    ["", (scope) => scope.getByRole("heading", { level: 1 })],
    ["/inbox", (scope) => scope.getByRole("heading", { level: 1 })],
    ["/pool", (scope) => scope.getByRole("heading", { level: 1 })],
    ["/tasks", (scope) => scope.getByRole("heading", { level: 1 })],
    ["/settings", (scope) => scope.getByRole("heading", { level: 1 })],
    [`/cards/${card}`, (scope) => scope.locator("header").getByText(card, { exact: true })],
    [`/tasks/${task}`, (scope) => scope.locator("header").getByRole("link", { name: card })],
    ["/versions/V1", (scope) => scope.locator("header").getByRole("link").first()],
  ];
  for (const width of [1440, 700]) {
    await page.setViewportSize({ width, height: 900 });
    for (const [path, find] of first) {
      await open(page, `${web.url}${path}`);
      const [x = 0, size = 0] = await across(expand(page));
      const [text = 0] = await across(find(main(page)));
      // 按钮 28 宽, 离文字 8
      expect([size, text - x - size], `${path} at ${width}`).toEqual([28, 8]);
      expect(await scrolls(page)).toBe(0);
    }
  }
});

test("opens above the page in a narrow window", async ({ page, web }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await open(page, web.url);
  await expect(collapse(page)).toBeHidden();
  expect(await across(main(page))).toEqual([0, 700]);

  await expand(page).click();
  await expect.poll(() => across(overlay(page))).toEqual([0, 256]);
  expect(await across(main(page))).toEqual([0, 700]);
  expect(await scrolls(page)).toBe(0);
  await page.mouse.click(600, 400);
  await expect(overlay(page)).toBeHidden();

  await expand(page).click();
  await expect(overlay(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(overlay(page)).toBeHidden();

  await expand(page).click();
  await overlay(page)
    .getByRole("link", { name: t("web.page.pool"), exact: true })
    .click();
  await expect(page).toHaveURL(`${web.url}/pool`);
  await expect(overlay(page)).toBeHidden();

  // 浮着的时候变宽: 浮层关掉, 照记着的样子展开
  await expand(page).click();
  await expect(overlay(page)).toBeVisible();
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(overlay(page)).toBeHidden();
  await expect.poll(() => across(main(page))).toEqual([256, 1184]);
  await page.setViewportSize({ width: 700, height: 900 });
  await expect(overlay(page)).toBeHidden();
  await expect(expand(page)).toBeVisible();
});
