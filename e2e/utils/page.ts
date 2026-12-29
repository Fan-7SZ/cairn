import type { Locator, Page } from "@playwright/test";
import { t } from "../../src/utils/i18n.ts";

// 几条测试都要找的东西, 照用户看得到的文字找

/** 找一个按钮, 文字要完全一样 */
export function button(scope: Page | Locator, name: string): Locator {
  return scope.getByRole("button", { name, exact: true });
}

/** 找标着这个标题的弹框 */
export function dialog(page: Page, title: string): Locator {
  return page.getByRole("dialog", { name: title, exact: true });
}

/** 找右侧一条属性的值 */
export function property(page: Page, name: string): Locator {
  const term = page.getByRole("term").filter({ hasText: new RegExp(`^${name}$`) });
  return term.locator("xpath=following-sibling::dd[1]");
}

/** 找右侧的状态 */
export function state(page: Page): Locator {
  return property(page, t("web.property.state"));
}

/** 找左边一栏里会滚动的那一层, 列表在里面 */
export function listScroller(page: Page): Locator {
  return page.locator("#page-list > div > div");
}

/** 找正文里的一节 */
export function section(page: Page, title: string): Locator {
  return page
    .locator("section")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

/** 从 ⋯ 菜单里点一项 */
export async function chooseMore(page: Page, name: string): Promise<void> {
  await button(page, t("web.list.more")).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
}
