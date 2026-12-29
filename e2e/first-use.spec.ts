import { t } from "../src/utils/i18n.ts";
import { button, dialog } from "./utils/page.ts";
import { expect, open, test } from "./utils/test.ts";

// 第一次用

test("creates a project in a plain folder and adds the first card", async ({ page, cairn }) => {
  const { url } = await cairn.startWeb();
  await open(page, url);
  await expect(page.getByRole("heading", { name: t("web.page.openProject") })).toBeVisible();
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute("href", /^data:image\/svg\+xml,/);

  // 选文件夹的窗口弹不出来, 改填路径
  await button(page, t("web.openProject.openFolder")).click();
  const folder = dialog(page, t("web.page.openProject"));
  await folder.getByLabel(t("web.dialog.folderPath.label")).fill(cairn.root);
  await button(folder, t("web.dialog.folderPath.open")).click();

  const form = dialog(page, t("web.dialog.newProject.title"));
  await expect(form.getByLabel(t("web.dialog.newProject.name"))).toHaveValue("shop");
  await form.getByLabel(t("web.dialog.newProject.description")).fill("An online shop");
  await button(form, t("web.dialog.newProject.submit")).click();

  const created = dialog(page, t("web.dialog.newProject.created", { title: "shop" }));
  await expect(created.getByRole("listitem").filter({ hasText: ".cairn/" })).toContainText(
    t("web.dialog.newProject.placed.create"),
  );
  await button(created, t("web.dialog.newProject.enter")).click();
  await expect(page.getByRole("heading", { name: t("web.page.inbox"), level: 1 })).toBeVisible();
  await expect(page.getByRole("main")).toContainText(t("web.list.none"));
  expect((await cairn.run(["project", "show"])).split("\n")[0]).toContain("shop");

  await button(page.getByRole("main"), t("web.sidebar.newCard")).click();
  const card = dialog(page, t("web.dialog.newCard.title"));
  await card.getByLabel(t("web.dialog.newCard.cardTitle")).fill("Login page");
  await button(card, t("web.dialog.newCard.submit")).click();
  await expect(card).toBeHidden();
  await expect(page.getByRole("link", { name: "C1 Login page" })).toBeVisible();
  await expect(page).toHaveURL(/\/inbox\/C1$/);
  expect((await cairn.show("card", "C1"))[0]).toBe(`C1 Login page ${t("card.state.inbox")}`);
});
