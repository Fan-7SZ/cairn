import type { Locator, Page } from "@playwright/test";
import { t } from "../src/utils/i18n.ts";
import { expect, open, test } from "./utils/test.ts";

// 使用文档: 从侧栏打开, 图片都在、跟着深浅色换, 目录跳得到

/** 找看得见的目录, 宽窗口是左边一列, 窄窗口在正文上面 */
const outline = (page: Page) =>
  page.getByRole("navigation", { name: t("web.guide.contents") }).filter({ visible: true });

/** 找目录里标着的一条 */
const current = (page: Page) => outline(page).locator("[aria-current]");

/** 量一个标题离窗口顶上多远 */
const topOf = async (heading: Locator) => (await heading.boundingBox())?.y;

/** 列出看得见的图用的文件, 等它们都加载好; 没加载出来的宽是 0 */
const shownImages = async (page: Page) => {
  const images = await page.getByRole("img").all();
  return Promise.all(
    images.map((image) =>
      image.evaluate(async (element: HTMLImageElement) => {
        await element.decode().catch(() => undefined);
        return { src: element.src, loaded: element.naturalWidth > 0 };
      }),
    ),
  );
};

test("opens from the sidebar in a new tab, with every image in light and dark", async ({
  page,
  web,
}) => {
  await page.emulateMedia({ colorScheme: "light" });
  await open(page, web.url);
  const opened = page.waitForEvent("popup");
  await page.getByRole("link", { name: t("web.page.guide"), exact: true }).click();
  const guide = await opened;
  await expect(guide).toHaveURL(new URL("/guide", web.url).href);
  await expect(guide).toHaveTitle(t("web.page.guide"));
  // 原来的标签页还在项目里
  await expect(page).toHaveURL(web.url);

  await expect(guide.getByRole("img")).toHaveCount(16);
  const light = await shownImages(guide);
  expect(light.filter(({ loaded }) => !loaded)).toEqual([]);

  // 设置里选的是跟着系统
  await guide.emulateMedia({ colorScheme: "dark" });
  await expect(guide.locator("html")).toHaveClass(/dark/);
  await expect(guide.getByRole("img")).toHaveCount(16);
  const dark = await shownImages(guide);
  expect(dark.filter(({ loaded }) => !loaded)).toEqual([]);
  const same = dark.filter(({ src }) => light.some((image) => image.src === src));
  expect(same).toEqual([]);
});

test("jumps to a section from the outline and marks it", async ({ page, web }) => {
  await open(page, new URL("/guide", web.url).href);
  await expect(current(page)).toHaveCount(0);
  const chapter = "Working with agents";
  await outline(page).getByRole("link", { name: chapter, exact: true }).click();
  await expect(current(page)).toHaveText(chapter);
  const heading = page.getByRole("heading", { name: chapter, exact: true });
  await expect.poll(() => topOf(heading)).toBeLessThan(40);
  expect(await topOf(heading)).toBeGreaterThanOrEqual(0);

  // 最后一节滚不到顶上, 跳过去也标它
  await outline(page).getByRole("link", { name: "Languages", exact: true }).click();
  await expect(current(page)).toHaveText("Languages");
  await expect(page.getByRole("heading", { name: "Languages", exact: true })).toBeInViewport();
});

test("keeps the outline above the text in a narrow window", async ({ page, web }) => {
  await page.setViewportSize({ width: 700, height: 900 });
  await open(page, new URL("/guide", web.url).href);
  await expect(outline(page)).toHaveCount(0);
  const summary = page
    .getByText(t("web.guide.contents"), { exact: true })
    .filter({ visible: true });
  await summary.click();
  const link = outline(page).getByRole("link", { name: "Reference", exact: true });
  await link.click();
  const heading = page.getByRole("heading", { name: "Reference", exact: true });
  await expect.poll(() => topOf(heading)).toBeLessThan(40);
  // 往下滚、标到别的一节, 页面都留在原处
  await expect(current(page)).toHaveText("Reference");
  expect(await topOf(heading)).toBeGreaterThanOrEqual(0);
  // 点了以后目录框还开着
  await expect(link).toBeVisible();
  const overflow = await page.evaluate(() => {
    const root = document.documentElement;
    return root.scrollWidth - root.clientWidth;
  });
  expect(overflow).toBe(0);
});
