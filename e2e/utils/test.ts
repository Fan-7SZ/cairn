import { test as base, type Page } from "@playwright/test";
import { initI18n } from "../../src/utils/i18n.ts";
import { type Cairn, createCairn, type Web } from "./cairn.ts";

// 测试用的 test: 每条测试自己一套环境, 用到 web 的先建好项目、起好网页

// 断言里的 t 和临时 HOME 里的 cairn 用同一种语言
initI18n("en");

/** 打开一个网址, 等到按钮点了有反应 */
export async function open(page: Page, url: string): Promise<void> {
  await page.goto(url);
  // 服务端画好的页面先出来, React 接上之前点按钮没有用
  await page.waitForFunction(() =>
    Object.keys(document).some((key) => key.startsWith("__reactContainer$")),
  );
}

export const test = base.extend<{ cairn: Cairn; web: Web }>({
  // biome-ignore lint/correctness/noEmptyPattern: Playwright 规定第一个参数写成解构
  cairn: async ({}, use) => {
    const cairn = createCairn();
    try {
      await use(cairn);
    } finally {
      await cairn.cleanup();
    }
  },
  web: async ({ cairn }, use) => {
    cairn.init();
    await use(await cairn.startWeb());
  },
});

export { expect } from "@playwright/test";
