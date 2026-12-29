import type { Page } from "@playwright/test";
import { cardStateName } from "../src/domain/card.ts";
import { t } from "../src/utils/i18n.ts";
import type { Cairn } from "./utils/cairn.ts";
import { button, listScroller } from "./utils/page.ts";
import { addStory } from "./utils/story.ts";
import { expect, open, test } from "./utils/test.ts";

// 「卡片」和 Task 两页右边的预览

const detail = (page: Page) => page.locator("#page-detail");
const close = (page: Page) => button(detail(page), t("web.preview.close"));
const openPage = (page: Page) =>
  detail(page).getByRole("link", { name: t("web.preview.open"), exact: true });
const row = (page: Page, title: string) =>
  page.locator("#page-list").getByRole("link", { name: title, exact: true });
const width = (page: Page, selector: string) =>
  page.locator(selector).evaluate((each) => each.getBoundingClientRect().width);
/** 整页能左右滚多远 */
const overflow = (page: Page) =>
  page.locator("html").evaluate((each) => each.scrollWidth - each.clientWidth);

/** 造一张有 count 个 Task 的卡片 C1, 和 count 张待办池里的 */
async function addRows(cairn: Cairn, count: number) {
  cairn.addVersion({ type: "y", goal: "People can sign in" });
  await addStory(cairn, { title: "Sign in", state: "developing", version: "V1" });
  const cards: string[] = [];
  for (let at = 2; at <= count; at++) {
    await cairn.run(["box", "add", `Card ${at}`, "-t", "bug"]);
    cards.push(`C${at}`);
    await cairn.run(["task", "add", "C1", `Task ${at}`]);
  }
  await cairn.run(["box", "accept", ...cards]);
}

for (const { name, path, page: owner, title, id, next, entry } of [
  {
    name: "cards",
    path: "/pool",
    page: "/cards",
    title: "Card 9",
    id: "C9",
    next: "Card 8",
    entry: t("web.page.pool"),
  },
  {
    name: "tasks",
    path: "/tasks",
    page: "/tasks",
    title: "Task 9",
    id: "T9",
    next: "Task 8",
    entry: t("web.page.tasks"),
  },
]) {
  test(`keeps the list where it is scrolled to, with the focus on the row: ${name}`, async ({
    page,
    web,
    cairn,
  }) => {
    await addRows(cairn, 14);
    await page.setViewportSize({ width: 1440, height: 420 });
    await open(page, `${web.url}${path}`);
    const scrolled = () => listScroller(page).evaluate((list) => list.scrollTop);
    await page.mouse.move(700, 300);
    await page.mouse.wheel(0, 240);
    await expect.poll(scrolled).toBe(240);

    await row(page, title).click();
    await expect(detail(page)).toBeVisible();
    expect(await scrolled()).toBe(240);
    await row(page, next).click();
    await expect(row(page, next)).toHaveAttribute("aria-current", "true");
    expect(await scrolled()).toBe(240);
    await close(page).click();
    await expect(detail(page)).toHaveCount(0);
    expect(await scrolled()).toBe(240);
    await expect(row(page, next)).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(detail(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(detail(page)).toHaveCount(0);
    await expect(row(page, next)).toBeFocused();

    // 自动换成最新的
    await cairn.run([name === "cards" ? "card" : "task", "set", id, "-n", "Renamed"]);
    await expect(row(page, "Renamed")).toBeVisible();
    expect(await scrolled()).toBe(240);
    await page.reload();
    await expect.poll(scrolled).toBe(240);

    await open(page, `${web.url}${path}`);
    await row(page, "Renamed").click();
    await openPage(page).click();
    await expect(page).toHaveURL(`${web.url}${owner}/${id}`);
    await page.goBack();
    await expect(page).toHaveURL(`${web.url}${path}?preview=${id}`);
    await expect.poll(scrolled).toBe(240);

    const sidebar = page.getByRole("complementary");
    await sidebar.getByRole("link", { name: t("web.page.overview") }).click();
    await expect(page).toHaveURL(web.url);
    await sidebar.getByRole("link", { name: new RegExp(`^${entry}`) }).click();
    await expect(detail(page)).toBeVisible();
    await expect.poll(scrolled).toBe(240);
  });
}

test("opens the page in a new tab with the modifier key, and leaves this one alone", async ({
  page,
  context,
  web,
  cairn,
}) => {
  await addRows(cairn, 2);
  await open(page, `${web.url}/pool`);
  const opened = context.waitForEvent("page");
  await row(page, "Card 2").click({ modifiers: ["ControlOrMeta"] });
  const tab = await opened;
  await expect(tab).toHaveURL(`${web.url}/cards/C2`);
  await expect(page).toHaveURL(`${web.url}/pool`);
  await expect(detail(page)).toHaveCount(0);
});

test("hides the preview where both columns do not fit, and opens the page instead", async ({
  page,
  web,
  cairn,
}) => {
  await addRows(cairn, 2);
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, `${web.url}/pool?preview=C2`);
  // 侧栏 256, 列表最窄 544, 线 1, 预览最窄 400
  await page.setViewportSize({ width: 1201, height: 900 });
  await expect.poll(() => width(page, "main")).toBe(945);
  await expect(detail(page)).toBeVisible();
  expect(await width(page, "#page-list")).toBe(544);
  expect(await width(page, "#page-detail")).toBe(400);

  await page.setViewportSize({ width: 1200, height: 900 });
  await expect(detail(page)).toBeHidden();
  await expect(page.locator("[data-separator]")).toBeHidden();
  expect(await width(page, "#page-list")).toBe(944);
  // 右边的留白和没有预览时一样
  expect(await width(page, "table")).toBe(864);
  await expect(page).toHaveURL(`${web.url}/pool?preview=C2`);
  // 看不见的不用 Esc 关
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(detail(page).getByText("C2", { exact: true })).toBeVisible();

  await page.setViewportSize({ width: 1200, height: 900 });
  await row(page, "Sign in").click();
  await expect(page).toHaveURL(`${web.url}/cards/C1`);
  await open(page, `${web.url}/pool`);
  await page.keyboard.press("ControlOrMeta+b");
  await expect.poll(() => width(page, "main")).toBe(1200);
  await row(page, "Sign in").click();
  await expect(page).toHaveURL(`${web.url}/pool?preview=C1`);
  await expect(detail(page)).toBeVisible();
});

test("draws the columns right in the first paint", async ({ browser, web, cairn }) => {
  await addRows(cairn, 2);
  // 没有脚本, 只看服务端画的
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 1440, height: 900 },
  });
  const page = await context.newPage();
  await page.goto(`${web.url}/pool`);
  expect(await width(page, "#page-list")).toBe(1184);
  await page.goto(`${web.url}/pool?preview=C2`);
  expect(await width(page, "#page-detail")).toBe(591.5);
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto(`${web.url}/pool?preview=C2`);
  await expect(detail(page)).toBeHidden();
  expect(await width(page, "#page-list")).toBe(944);
  await context.close();
});

test("hides the columns of the list one step at a time while the line is dragged", async ({
  page,
  web,
  cairn,
}) => {
  await addRows(cairn, 2);
  // 再宽的话, 预览占到 60% 时列表还放得下「类型」「版本」
  await page.setViewportSize({ width: 1700, height: 900 });
  await open(page, `${web.url}/pool?preview=C2`);
  const line = page.getByRole("separator", { name: t("web.columns.resize"), exact: true });
  await expect(line).toHaveAttribute("aria-valuenow", /\d/);
  const heads = page.getByRole("columnheader");
  const dragTo = async (from: number, to: number) => {
    await page.mouse.move(from, 400);
    await page.mouse.down();
    await page.mouse.move(to, 400, { steps: 4 });
  };
  const all = [
    t("web.lists.id"),
    t("web.text.title"),
    t("web.property.type"),
    t("web.property.state"),
    t("web.property.version"),
    t("web.lists.blockedBy"),
    t("web.property.links"),
  ];
  const [id, title, type, state, version] = all as [string, string, string, string, string];
  const { x } = (await line.boundingBox()) as { x: number };
  await dragTo(x, 1690);
  await expect(heads.filter({ visible: true })).toHaveText(all);
  // 列表的宽是线的位置减去侧栏 256、左边 40、右边 24
  for (const [at, left] of [
    [1100, [id, title, type, state, version]],
    [980, [id, title, state, version]],
    [860, [id, title, state]],
    [980, [id, title, state, version]],
    [1100, [id, title, type, state, version]],
    [1250, all],
  ] as const) {
    await page.mouse.move(at, 400, { steps: 4 });
    await expect(heads.filter({ visible: true })).toHaveText([...left]);
    expect(await overflow(page)).toBe(0);
  }
  const saved = page.waitForResponse((response) => response.url().endsWith("/save-layout"));
  await page.mouse.up();
  await saved;
});

test("marks the row of the preview like nothing else in the list", async ({ page, web, cairn }) => {
  await addRows(cairn, 3);
  await open(page, `${web.url}/pool?preview=C2`);
  await page.mouse.move(0, 0);
  const colour = (title: string) =>
    page
      .locator("#page-list tr")
      .filter({ has: page.getByRole("link", { name: title, exact: true }) })
      .evaluate((each) => getComputedStyle(each).backgroundColor);
  const [current, other] = [await colour("Card 2"), await colour("Card 3")];
  expect(current).not.toBe(other);
  // 停在选中的一行上, 不变浅
  await row(page, "Card 2").hover();
  expect(await colour("Card 2")).toBe(current);
  await expect(detail(page).getByText(cardStateName("pool"), { exact: true })).toBeVisible();
});
