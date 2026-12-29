import type { Page } from "@playwright/test";
import { t } from "../src/utils/i18n.ts";
import { button, chooseMore, dialog, state } from "./utils/page.ts";
import { addStory } from "./utils/story.ts";
import { expect, open, test } from "./utils/test.ts";

// 命令行改了, 打开的页面自己换成最新的

/** 页面隔多久取一次, 停没停要等过好几次才看得出 */
const INTERVAL_MS = 2000;

/** 把页面的时钟拨到几次取数据以后停住, 返回这期间页面查了几次连接、取了几次数据 */
async function skipSeveralIntervals(page: Page): Promise<{ pings: number; reads: number }> {
  let pings = 0;
  let reads = 0;
  const count = (request: { url: () => string }) => {
    const { pathname } = new URL(request.url());
    if (pathname === "/ping") pings += 1;
    if (pathname.endsWith(".data")) reads += 1;
  };
  page.on("request", count);
  const now = await page.evaluate(() => Date.now());
  await page.clock.pauseAt(now + 5 * INTERVAL_MS);
  // 再走一个来回, 前面发出的请求都已经数到
  await page.evaluate(() => fetch("/").then(({ status }) => status));
  page.off("request", count);
  return { pings, reads };
}

/** 让页面以为标签页看得见、看不见: 无界面的 Chrome 里标签页一直算看得见 */
async function setVisibility(page: Page, visibility: DocumentVisibilityState): Promise<void> {
  await page.evaluate((value) => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value });
    document.dispatchEvent(new Event("visibilitychange"));
  }, visibility);
}

test("shows what the command line changed", async ({ page, web, cairn }) => {
  await addStory(cairn, { title: "Login page", state: "pool" });
  await open(page, `${web.url}/cards/C1`);
  await expect(state(page)).toHaveText(t("card.state.pool"));

  await cairn.run(["card", "set", "C1", "-n", "Sign-in page"]);
  await cairn.run(["card", "refine", "C1"]);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign-in page");
  await expect(state(page)).toHaveText(t("card.state.refining"));
  await expect(button(page, t("web.step.ready"))).toBeEnabled();
});

test("waits while a dialog is open and catches up once it closes", async ({ page, web, cairn }) => {
  await addStory(cairn, { title: "Login page", state: "refining" });
  await page.clock.install();
  await open(page, `${web.url}/cards/C1`);
  const title = page.getByRole("heading", { name: "Login page", includeHidden: true });
  await chooseMore(page, t("web.step.back"));
  const back = dialog(page, t("web.dialog.back.title", { id: "C1" }));
  await back.getByLabel(t("web.dialog.reason")).fill("Needs more thought");

  await cairn.run(["card", "set", "C1", "-n", "Sign-in page"]);
  // 照样查连接, 只是不取数据; 时钟一次拨过去, 到时间的只跑一次
  expect(await skipSeveralIntervals(page)).toEqual({ pings: 1, reads: 0 });
  await expect(title).toBeAttached();

  // 时钟停着, 一点点往前拨: 不用等满一个间隔就换
  await page.keyboard.press("Escape");
  let waited = 0;
  await expect
    .poll(async () => {
      await page.clock.runFor(100);
      waited += 100;
      return page.getByRole("heading", { level: 1, includeHidden: true }).textContent();
    })
    .toBe("Sign-in page");
  expect(waited).toBeLessThan(INTERVAL_MS);
  await expect(back).toBeHidden();
});

test("stops while the tab is hidden and catches up once it is back", async ({
  page,
  web,
  cairn,
}) => {
  await addStory(cairn, { title: "Login page", state: "pool" });
  await page.clock.install();
  await open(page, `${web.url}/cards/C1`);
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("Login page");

  await setVisibility(page, "hidden");
  await cairn.run(["card", "set", "C1", "-n", "Sign-in page"]);
  expect(await skipSeveralIntervals(page)).toEqual({ pings: 0, reads: 0 });
  await expect(title).toHaveText("Login page");

  // 时钟停着, 不等下一个间隔就换
  await setVisibility(page, "visible");
  await expect(title).toHaveText("Sign-in page");
});
