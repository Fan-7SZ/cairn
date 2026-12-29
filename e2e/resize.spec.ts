import { readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";
import { globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { Cairn } from "./utils/cairn.ts";
import { expect, open, test } from "./utils/test.ts";

// 拖两栏中间的线

const line = (page: Page) =>
  page.getByRole("separator", { name: t("web.columns.resize"), exact: true });
/** 右边一栏开头的编号 */
const shownId = (page: Page, id: string) =>
  page.locator("#page-detail").getByText(id, { exact: true });

const across = async (each: Locator) => {
  const box = await each.boundingBox();
  if (!box) throw new Error("it is not drawn");
  return { x: box.x, width: box.width, right: box.x + box.width };
};

/** 打开收件箱, 等到线能拖 */
async function openInbox(page: Page, url: string) {
  await open(page, `${url}/inbox`);
  // 按钮点得动以后, 线还要再等一下
  await expect(line(page)).toHaveAttribute("aria-valuenow", /\d/);
}

/** 右边占两栏的百分之几, 取整 */
const share = async (page: Page) => {
  const [list, detail] = [
    await across(page.locator("#page-list")),
    await across(page.locator("#page-detail")),
  ];
  return Math.round((100 * detail.width) / (list.width + detail.width));
};

/** 按住线, 拖到窗口里横着的这个位置, 不松开 */
async function dragTo(page: Page, x: number) {
  const { x: from } = await across(line(page));
  await page.mouse.move(from, 400);
  await page.mouse.down();
  await page.mouse.move((from + x) / 2, 420, { steps: 3 });
  await page.mouse.move(x, 440, { steps: 3 });
}

/** 做一件会存下宽度的事, 等它存好 */
async function saving(page: Page, run: () => Promise<void>) {
  const saved = page.waitForResponse((response) => response.url().endsWith("/save-layout"));
  await run();
  expect((await saved).ok()).toBe(true);
}

/** 拖到这个位置松开, 等它存好 */
const drag = (page: Page, x: number) =>
  saving(page, async () => {
    await dragTo(page, x);
    await page.mouse.up();
  });

const addCards = async (cairn: Cairn, count: number) => {
  for (let at = 1; at <= count; at++) await cairn.run(["box", "add", `Card ${at}`, "-t", "bug"]);
};

test("remembers where the line was dragged to, not what a smaller window made of it", async ({
  page,
  web,
  cairn,
}) => {
  await addCards(cairn, 2);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInbox(page, web.url);
  expect(await share(page)).toBe(50);

  // 正文从 256 到 1440, 右边留 40%
  await drag(page, 256 + 1184 * 0.6);
  expect(await share(page)).toBe(40);
  await page.reload();
  // 服务端画的第一眼就是这么宽
  expect(await share(page)).toBe(40);

  // 放不下时两栏一起变窄, 都还在, 整页不左右滚
  await openInbox(page, web.url);
  await page.setViewportSize({ width: 900, height: 900 });
  await expect.poll(() => share(page)).not.toBe(40);
  expect((await across(page.locator("#page-detail"))).right).toBe(900);
  await page.getByRole("link", { name: "Card 2" }).click();
  await expect(shownId(page, "C2")).toBeInViewport();
  expect(await page.locator("html").evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(
    0,
  );
  // 窄的时候重新打开, 用的还是拖出来的那个数
  await openInbox(page, web.url);
  await page.keyboard.press("ControlOrMeta+b");
  await expect.poll(async () => (await across(page.locator("#page-list"))).x).toBe(0);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect.poll(() => share(page)).toBe(40);
  await openInbox(page, web.url);
  expect(await share(page)).toBe(40);

  await saving(page, () => line(page).dblclick({ position: { x: 0, y: 400 } }));
  await expect.poll(() => share(page)).toBe(50);
  await page.reload();
  expect(await share(page)).toBe(50);
});

test("stops where both columns can still be read", async ({ page, web, cairn }) => {
  await addCards(cairn, 1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInbox(page, web.url);
  await drag(page, 300);
  expect((await across(page.locator("#page-list"))).width).toBe(544);
  await drag(page, 1430);
  expect((await across(page.locator("#page-detail"))).width).toBe(400);
  await page.setViewportSize({ width: 1920, height: 900 });
  await expect.poll(async () => (await across(page.locator("main"))).width).toBe(1664);
  await drag(page, 300);
  expect(await share(page)).toBe(60);
});

for (const { name, path, field } of [
  { name: "the inbox", path: "/inbox/C1", field: "inboxWidth" },
  { name: "a preview", path: "/pool?preview=C2", field: "previewWidth" },
]) {
  test(`forgets the width on a double click where half does not fit: ${name}`, async ({
    page,
    web,
    cairn,
  }) => {
    await addCards(cairn, 2);
    await cairn.run(["box", "accept", "C2"]);
    const saved = () => JSON.parse(readFileSync(globalDataPaths(cairn.home).web, "utf8"))[field];
    const openLine = async () => {
      await open(page, `${web.url}${path}`);
      await expect(line(page)).toHaveAttribute("aria-valuenow", /\d/);
    };
    const listWidth = async () => (await across(page.locator("#page-list"))).width;
    await page.setViewportSize({ width: 1440, height: 900 });
    await openLine();
    await drag(page, 256 + 1184 * 0.55);
    expect(Math.round(saved())).toBe(45);

    // 正文 1024, 左边最窄 544, 停在一半的右边
    await page.setViewportSize({ width: 1280, height: 900 });
    await saving(page, () => line(page).dblclick({ position: { x: 0, y: 400 } }));
    await expect.poll(listWidth).toBe(544);
    expect(saved()).toBeUndefined();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => share(page)).toBe(50);
    await openLine();
    expect(await share(page)).toBe(50);

    // 线已经停在那里, 再双击也去掉存着的
    await drag(page, 256 + 1184 * 0.55);
    await page.setViewportSize({ width: 1201, height: 900 });
    await expect.poll(listWidth).toBe(544);
    await saving(page, () => line(page).dblclick({ position: { x: 0, y: 400 } }));
    expect(saved()).toBeUndefined();
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect.poll(() => share(page)).toBe(50);
  });
}

test("darkens and widens the line without moving the columns", async ({ page, web, cairn }) => {
  await addCards(cairn, 1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInbox(page, web.url);
  /** 盖在细线上的粗线: 多宽, 看不看得到 */
  const thick = () =>
    line(page).evaluate((each) => {
      const { width, backgroundColor } = getComputedStyle(each, "::after");
      return [width, backgroundColor !== "rgba(0, 0, 0, 0)"];
    });
  const detail = await across(page.locator("#page-detail"));
  const { x, width } = await across(line(page));
  expect([width, await thick()]).toEqual([1, ["2px", false]]);

  // 离线 4px 就抓得到
  await page.mouse.move(x - 4, 400);
  await expect.poll(thick).toEqual(["2px", true]);
  await page.mouse.move(x - 40, 400);
  await expect.poll(thick).toEqual(["2px", false]);

  // 从列表最后一张往下一个就是它
  await page.getByRole("link", { name: "Card 1" }).focus();
  await page.keyboard.press("Tab");
  await expect(line(page)).toBeFocused();
  await expect.poll(thick).toEqual(["2px", true]);
  expect(await across(page.locator("#page-detail"))).toEqual(detail);
  await saving(page, () => page.keyboard.press("ArrowRight"));
  expect(await share(page)).toBe(45);

  // 拖到头以后鼠标离开了线, 还按着就一直深
  await dragTo(page, 300);
  expect(await thick()).toEqual(["2px", true]);
  // 等存好再结束: 正在写文件时停不掉 cairn web
  await saving(page, () => page.mouse.up());
});

test("stays under the pointer while the page gets the latest, and in the other tab", async ({
  page,
  context,
  web,
  cairn,
}) => {
  await addCards(cairn, 1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await openInbox(page, web.url);
  const other = await context.newPage();
  await other.setViewportSize({ width: 1440, height: 900 });
  await openInbox(other, web.url);

  await page.bringToFront();
  await dragTo(page, 900);
  const held = await across(line(page));
  await cairn.run(["box", "add", "Added while dragging"]);
  await expect(page.getByRole("link", { name: "Added while dragging" })).toBeVisible();
  expect(await across(line(page))).toEqual(held);
  // 拖着经过的文字没被选中
  expect(await page.evaluate(() => getSelection()?.toString())).toBe("");
  await saving(page, () => page.mouse.up());
  expect(await across(line(page))).toEqual(held);

  await expect(other.getByRole("link", { name: "Added while dragging" })).toBeVisible();
  expect(await share(other)).toBe(50);
  await other.reload();
  expect(await across(line(other))).toEqual(held);
});

test("scrolls each column on its own", async ({ page, web, cairn }) => {
  await addCards(cairn, 12);
  await page.setViewportSize({ width: 1440, height: 320 });
  await openInbox(page, web.url);
  /** 每一栏里能上下滚的那几层滚了多远, 应该只有一层 */
  const scrolled = () =>
    page
      .locator("#page-list, #page-detail")
      .evaluateAll((columns) =>
        columns.map((column) =>
          [column, ...column.querySelectorAll("*")]
            .filter((each) => getComputedStyle(each).overflowY === "auto")
            .map((each) => each.scrollTop),
        ),
      );
  expect(await scrolled()).toEqual([[0], [0]]);
  await page.mouse.move(500, 200);
  await page.mouse.wheel(0, 60);
  await expect.poll(scrolled).toEqual([[60], [0]]);
  await page.mouse.move(1200, 200);
  await page.mouse.wheel(0, 40);
  await expect.poll(scrolled).toEqual([[60], [40]]);
  expect(await page.locator("html").evaluate((each) => each.scrollHeight - each.clientHeight)).toBe(
    0,
  );

  // 换一张, 左边不动, 右边从头看
  await page.getByRole("link", { name: "Card 4" }).click();
  await expect(shownId(page, "C4")).toBeInViewport();
  expect(await scrolled()).toEqual([[60], [0]]);
});
