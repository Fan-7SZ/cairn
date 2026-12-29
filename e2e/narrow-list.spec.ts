import type { Locator, Page } from "@playwright/test";
import { cardStateName } from "../src/domain/card.ts";
import { taskFlagName } from "../src/domain/task.ts";
import { t } from "../src/utils/i18n.ts";
import { button, listScroller, section } from "./utils/page.ts";
import { addStory, startVerifying } from "./utils/story.ts";
import { expect, open, test } from "./utils/test.ts";

// 窗口变窄时的卡片列表、卡片页的 Task、页头和设置页

const LONG = "Migrate the settings of old projects ".repeat(8).trim();

/** 量一个东西的四边 */
const box = async (each: Locator) => {
  const found = await each.boundingBox();
  if (!found) throw new Error("the page header is not drawn");
  return { ...found, right: found.x + found.width, bottom: found.y + found.height };
};

/** 量表格、它的外框和整页: 分组那一行两边差多少, 它的标题比整行窄多少, 最后一格离右边多少, 列表和整页能左右滚多远, 表头离表格的顶边多远 */
const measure = (page: Page) =>
  page.getByRole("table").evaluate((table) => {
    const box = table.parentElement as HTMLElement;
    const shown = (row: Element | null) =>
      [...(row?.children ?? [])].filter((cell) => cell.getClientRects().length > 0);
    const { left, right, top, width } = table.getBoundingClientRect();
    const group = shown(table.querySelector("tbody tr"));
    const ends = [...table.querySelectorAll("tr:has([scope=col], [data-slot=table-row-link])")].map(
      (row) => shown(row).at(-1) as Element,
    );
    const root = document.documentElement;
    return {
      group: [
        (group.at(0)?.getBoundingClientRect().left ?? 0) - left,
        (group.at(-1)?.getBoundingClientRect().right ?? 0) - right,
        width - (group.at(0)?.firstElementChild?.getBoundingClientRect().width ?? 0),
      ],
      ends: ends.map((cell) => [
        cell.getBoundingClientRect().right - right,
        getComputedStyle(cell).paddingRight,
      ]),
      width: box.clientWidth,
      list: box.scrollWidth - box.clientWidth,
      page: root.scrollWidth - root.clientWidth,
      head: (table.querySelector("thead th")?.getBoundingClientRect().top ?? 0) - top,
    };
  });

/** 改窗口的宽度, 让列表正好这么宽 */
const setListWidth = async (page: Page, width: number) => {
  // 列表左右留白 80, 侧栏 256; 窗口窄于 768 时侧栏收着
  const beside = width + 336 >= 768 ? 336 : 80;
  await page.setViewportSize({ width: width + beside, height: 250 });
  // 侧栏收起、展开有动画
  await expect.poll(async () => (await measure(page)).width).toBe(width);
};

const [id, title, type] = [t("web.lists.id"), t("web.text.title"), t("web.property.type")];
const [state, version] = [t("web.property.state"), t("web.property.version")];
const [blockedBy, links] = [t("web.lists.blockedBy"), t("web.property.links")];
const [card, assignee] = [t("web.property.card"), t("web.lists.assignee")];

/** 列出三种列表: 网址, 那一行的标题, 全部的列, 一档一档收起哪几列, 每一档最窄多宽, 收完以后最窄多宽 */
const lists: {
  name: string;
  path: string;
  row: string;
  columns: string[];
  hidden: string[][];
  widths: Record<"en" | "zh-CN", number[]>;
}[] = [
  {
    name: "cards",
    path: "/pool",
    row: LONG,
    columns: [id, title, type, state, version, blockedBy, links],
    hidden: [[blockedBy, links], [type], [version]],
    widths: { en: [896, 680, 580, 480], "zh-CN": [780, 564, 496, 428] },
  },
  {
    name: "tasks by state",
    path: "/tasks",
    row: `${LONG} task`,
    columns: [id, title, card, blockedBy, assignee],
    hidden: [[blockedBy], [card]],
    widths: { en: [794, 606, 404], "zh-CN": [706, 570, 368] },
  },
  {
    name: "tasks by card",
    path: "/tasks?by=card",
    row: `${LONG} task`,
    columns: [id, title, state, blockedBy, assignee],
    hidden: [[blockedBy]],
    widths: { en: [694, 506], "zh-CN": [606, 470] },
  },
];

for (const { name, path, row, columns, hidden, widths } of lists) {
  for (const [language, steps] of Object.entries(widths)) {
    test(`hides the columns one step at a time: ${name}, ${language}`, async ({
      page,
      web,
      cairn,
    }) => {
      cairn.addVersion({ type: "y", goal: "People can sign in" });
      await addStory(cairn, { title: LONG, state: "developing", version: "V1" });
      const link = page.getByRole("table").getByRole("link", { name: row, exact: true });
      const heads = page.getByRole("columnheader");
      await page.setViewportSize({ width: 1600, height: 250 });
      await open(page, `${web.url}${path}`);
      // 列宽只看网页标的语言, 文字还是英文
      await page.evaluate((lang) => {
        document.documentElement.lang = lang;
      }, language);

      /** 看这个宽度下有哪几列, 标题、分组那一行和右边的留白对不对 */
      const check = async (width: number, step: number) => {
        await setListWidth(page, width);
        const gone = hidden.slice(0, step).flat();
        const shown = columns.filter((column) => !gone.includes(column));
        await expect(heads, `columns at ${width}`).toHaveText(shown);
        const { group, ends, page: scroll, list } = await measure(page);
        expect({ group, ends, scroll }, `edges at ${width}`).toEqual({
          group: [0, 0, 0],
          ends: [
            [0, "12px"],
            [0, "12px"],
          ],
          scroll: 0,
        });
        // 12 个 14px 的字, 两行各 20px
        const { width: titleWidth = 0, height = 0 } = (await link.boundingBox()) ?? {};
        expect(titleWidth, `title at ${width}`).toBeGreaterThanOrEqual(168);
        expect(height).toBe(40);
        return list;
      };

      for (const [step, width] of steps.entries()) {
        expect(await check(width, step), `scrolls at ${width}`).toBe(0);
        const last = step === hidden.length;
        // 再窄 1px 收下一档; 收完了就左右滚动, 标题不再变窄
        expect(await check(width - 1, last ? step : step + 1)).toBe(last ? 1 : 0);
        expect(await check(width, step)).toBe(0);
      }

      // 往下滚 30: 不用左右滚动时表头固定, 表格从它下面过去; 要左右滚动时表头跟着表格走
      const headAfterScroll = async (width: number) => {
        await setListWidth(page, width);
        await listScroller(page).evaluate((list) => list.scrollTo(0, 30));
        return (await measure(page)).head;
      };
      const narrowest = steps.at(-1) ?? 0;
      expect(await headAfterScroll(narrowest)).toBe(30);
      expect(await headAfterScroll(narrowest - 1)).toBe(0);
    });
  }
}

test("shows both badges of a card being checked in full", async ({ page, web, cairn }) => {
  cairn.addVersion({ type: "y", goal: "People can sign in" });
  const { card } = await addStory(cairn, { title: LONG, state: "validating", version: "V1" });
  await cairn.run(["card", "assign", card, "user"]);
  await page.setViewportSize({ width: 1600, height: 250 });
  await open(page, `${web.url}/pool`);
  const cell = page.getByRole("cell").filter({ hasText: t("common.assignee.user") });
  await expect(cell).toHaveText(`${cardStateName("validating")}${t("common.assignee.user")}`);
  for (const width of [1104, 896, 680, 580, 480, 440]) {
    await setListWidth(page, width);
    // 格子里的内容放不下时会被截掉
    const cut = await cell.locator("> *").evaluate((each) => each.scrollWidth - each.clientWidth);
    expect(cut, `cut off at ${width}`).toBe(0);
  }
});

test("moves the badges of a task under its title", async ({ page, web, cairn }) => {
  cairn.addVersion({ type: "y", goal: "People can sign in" });
  const { card, task } = await addStory(cairn, {
    title: LONG,
    state: "developing",
    version: "V1",
  });
  await startVerifying(cairn, task);
  await cairn.run(["task", "assign", task, "user"]);
  const row = section(page, t("web.tree.tasks")).getByRole("listitem");
  const title = row.getByText(`${LONG} task`);
  const root = page.locator("html");

  /** 看一个标签在宽窗口、窄窗口里各在哪 */
  const checkBadge = async (name: string) => {
    const badge = row.getByText(name);
    const below = async () =>
      ((await badge.boundingBox())?.y ?? 0) > ((await title.boundingBox())?.y ?? 0) + 20;
    await page.setViewportSize({ width: 1280, height: 800 });
    await open(page, `${web.url}/cards/${card}`);
    await expect(badge).toBeVisible();
    expect(await below()).toBe(false);

    await page.setViewportSize({ width: 900, height: 800 });
    expect(await below()).toBe(true);
    expect((await title.boundingBox())?.width).toBeGreaterThanOrEqual(168);
    expect(await root.evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(0);
  };

  await checkBadge(t("common.assignee.user"));
  await cairn.run(["card", "delay", card, "-m", "Later"]);
  await checkBadge(taskFlagName("delayed"));
});

test("moves the reason of a disabled button under the buttons", async ({ page, web, cairn }) => {
  cairn.addVersion({ type: "y", goal: "People can sign in" });
  const { card, task } = await addStory(cairn, {
    title: LONG,
    state: "developing",
    version: "V1",
  });
  const reason = page.getByText(t("web.gap.open", { id: task }), { exact: true });
  const step = button(page, t("web.step.validate"));
  const boxes = async () => {
    const [text, last] = [await reason.boundingBox(), await step.boundingBox()];
    if (!text || !last) throw new Error("the page header is not drawn");
    return { text, step: last };
  };

  await page.setViewportSize({ width: 1440, height: 800 });
  await open(page, `${web.url}/cards/${card}`);
  const wide = await boxes();
  expect(wide.text.x + wide.text.width).toBeLessThan(wide.step.x);
  expect(wide.text.y).toBeLessThan(wide.step.y + wide.step.height);

  await page.setViewportSize({ width: 900, height: 800 });
  const narrow = await boxes();
  expect(narrow.text.y).toBeGreaterThanOrEqual(narrow.step.y + narrow.step.height);
  // 一行, 右边和最后一个按钮对齐
  expect(narrow.text.height).toBe(20);
  const more = await button(page, t("web.list.more")).boundingBox();
  expect(narrow.text.x + narrow.text.width).toBeCloseTo((more?.x ?? 0) + (more?.width ?? 0), 0);
});

test("moves the buttons under the ID when they do not fit beside it", async ({
  page,
  web,
  cairn,
}) => {
  cairn.addVersion({ type: "y", goal: "People can sign in" });
  const { card, task } = await addStory(cairn, {
    title: LONG,
    state: "developing",
    version: "V1",
  });
  await startVerifying(cairn, task);
  await cairn.run(["task", "assign", task, "user"]);
  const header = page.locator("main header");
  const names = [
    t("web.step.back"),
    t("web.step.submitCheck"),
    t("web.step.finish"),
    t("web.list.more"),
  ];
  const measureHeader = async () => ({
    column: await box(header),
    id: await box(header.getByText(task, { exact: true })),
    parent: await box(header.getByRole("link", { name: card, exact: true })),
    buttons: await Promise.all(names.map((name) => box(button(header, name)))),
  });

  await page.setViewportSize({ width: 1440, height: 800 });
  await open(page, `${web.url}/tasks/${task}`);
  const wide = await measureHeader();
  for (const each of wide.buttons) {
    expect(each.x).toBeGreaterThan(wide.id.right);
    expect(each.y).toBeLessThan(wide.id.bottom);
  }

  await page.setViewportSize({ width: 900, height: 800 });
  const narrow = await measureHeader();
  for (const each of narrow.buttons) {
    expect(each.y).toBeGreaterThanOrEqual(narrow.id.bottom);
    expect(each.x).toBeGreaterThanOrEqual(narrow.column.x);
    expect(each.right).toBeLessThanOrEqual(narrow.column.right + 0.5);
  }
  // 最后一个按钮靠右
  expect(narrow.buttons.at(-1)?.right).toBeCloseTo(narrow.column.right, 0);
});

test("moves the buttons under the path of a check record when they do not fit beside it", async ({
  page,
  web,
  cairn,
}) => {
  cairn.addVersion({ type: "y", goal: "People can sign in" });
  const { task } = await addStory(cairn, { title: "Sign in", state: "developing", version: "V1" });
  await startVerifying(cairn, task);
  await cairn.run(["task", "check", task, "-"], "# Check\n");
  const header = page.locator("main header");
  const parent = header.getByRole("link", { name: task, exact: true });
  const measureHeader = async () => ({
    column: await box(header),
    path: await box(header.getByRole("navigation", { name: t("web.pageHeader.path") })),
    line: (await box(parent)).height,
    buttons: [
      await box(button(header, t("web.file.openInEditor"))),
      await box(header.getByRole("link", { name: t("web.list.edit"), exact: true })),
    ],
  });

  await page.setViewportSize({ width: 1440, height: 800 });
  await open(page, `${web.url}/tasks/${task}`);
  await page.getByRole("link", { name: t("web.list.round", { round: 1 }), exact: true }).click();
  await expect(header.getByText(t("web.page.check"), { exact: true })).toBeVisible();
  const wide = await measureHeader();
  for (const each of wide.buttons) {
    expect(each.x).toBeGreaterThanOrEqual(wide.path.right);
    expect(each.y).toBeLessThan(wide.path.bottom);
  }

  await page.setViewportSize({ width: 900, height: 800 });
  const narrow = await measureHeader();
  // 路径占满一行, 最多折成两行
  expect(narrow.path.right).toBeCloseTo(narrow.column.right, 0);
  expect(narrow.path.height).toBeLessThanOrEqual(narrow.line * 2);
  for (const each of narrow.buttons) {
    expect(each.y).toBeGreaterThanOrEqual(narrow.path.bottom);
    expect(each.x).toBeGreaterThanOrEqual(narrow.column.x);
    expect(each.right).toBeLessThanOrEqual(narrow.column.right + 0.5);
  }
  // 最后一个按钮靠右
  expect(narrow.buttons.at(-1)?.right).toBeCloseTo(narrow.column.right, 0);
});

test("moves the choices of a setting under its description", async ({ page, web }) => {
  const row = page
    .getByRole("listitem")
    .filter({ has: page.getByRole("radiogroup", { name: t("web.settings.platform") }) });
  const measureRow = async () => ({
    name: await box(row.getByText(t("web.settings.platform"), { exact: true })),
    hint: await box(row.getByText(t("web.settings.platformHint"))),
    choices: await box(row.getByRole("radiogroup")),
    row: await box(row),
  });

  await page.setViewportSize({ width: 1440, height: 800 });
  await open(page, `${web.url}/settings`);
  // 1320 时说明折成两行, 但还够 20 个 14px 的字
  for (const width of [1440, 1320]) {
    await page.setViewportSize({ width, height: 800 });
    const wide = await measureRow();
    expect(wide.choices.x).toBeGreaterThan(wide.hint.right);
    expect(wide.choices.y).toBeLessThan(wide.hint.bottom);
    expect(wide.hint.width).toBeGreaterThanOrEqual(280);
  }

  await page.setViewportSize({ width: 1024, height: 800 });
  const narrow = await measureRow();
  expect(narrow.choices.y).toBeGreaterThan(narrow.hint.bottom);
  expect(narrow.choices.x).toBeCloseTo(narrow.name.x, 0);
  // 说明还在名字右边, 占满这一行剩下的宽度
  expect(narrow.hint.x).toBeGreaterThan(narrow.name.right);
  expect(narrow.row.right - narrow.hint.right).toBeCloseTo(narrow.name.x - narrow.row.x, 0);
  const root = page.locator("html");
  expect(await root.evaluate((each) => each.scrollWidth - each.clientWidth)).toBe(0);
});
