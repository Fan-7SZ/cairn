import { once } from "node:events";
import { createServer } from "node:net";
import { t } from "../src/utils/i18n.ts";
import type { Cairn, Web } from "./utils/cairn.ts";
import { button, chooseMore, dialog, section, state } from "./utils/page.ts";
import { addStory } from "./utils/story.ts";
import { expect, open, test } from "./utils/test.ts";

// 停掉 cairn web 再重开

/** cairn web 从这个端口开始找 */
const FIRST_PORT = 7200;

// 一条一条跑, 同时跑会互相占掉停掉的端口
test.describe.configure({ mode: "default" });

/** 占住一个端口, 已经有人在用就算了; 返回放开它的函数 */
async function occupy(port: number): Promise<() => void> {
  const server = createServer().listen(port, "127.0.0.1");
  // 被占了会走 error, 一样是占着的
  await once(server, "listening").catch(() => undefined);
  return () => server.close();
}

/** 重开 cairn web, 端口和原来的一样, 打开的页面才连得上 */
async function restart(cairn: Cairn, { url }: Web): Promise<void> {
  // 它从 7200 开始找第一个空的, 更小的端口这时可能已经被别人放开, 先占住
  const lower = Array.from({ length: Number(new URL(url).port) - FIRST_PORT }, (_, i) =>
    occupy(FIRST_PORT + i),
  );
  const releases = await Promise.all(lower);
  try {
    const restarted = await cairn.startWeb();
    expect(restarted.url, "another process took the port in the meantime").toBe(url);
  } finally {
    for (const release of releases) release();
  }
}

test("says it is disconnected and recovers by itself", async ({ page, web, cairn }) => {
  await addStory(cairn, { title: "Login page", state: "pool" });
  await open(page, `${web.url}/cards/C1`);
  const notice = page.getByText(t("web.error.disconnected"));
  await expect(notice).toBeHidden();

  await web.stop();
  await expect(notice).toBeVisible();
  await expect(state(page)).toHaveText(t("card.state.pool"));

  await cairn.run(["card", "refine", "C1"]);
  await restart(cairn, web);
  await expect(notice).toBeHidden();
  await expect(state(page)).toHaveText(t("card.state.refining"));
});

test("keeps what was filled in and submits it after reconnecting", async ({ page, web, cairn }) => {
  const version = cairn.addVersion({ type: "y" });
  await addStory(cairn, { title: "Login page", state: "discussing", version });
  await open(page, `${web.url}/cards/C1`);
  const tasks = section(page, t("web.tree.tasks"));
  await button(tasks, t("web.dialog.add")).click();
  const task = dialog(page, t("web.dialog.task.add"));
  const title = task.getByLabel(t("web.text.title"));
  await title.fill("Build the form");

  await web.stop();
  const notice = page.getByText(t("web.error.disconnected"));
  await button(task, t("web.dialog.add")).click();
  await expect(notice).toBeVisible();
  await expect(title).toHaveValue("Build the form");
  expect(await cairn.show("card", "C1")).not.toContain(
    `│ T2 Build the form (${t("task.state.todo")})`,
  );

  await restart(cairn, web);
  await button(task, t("web.dialog.add")).click();
  await expect(task).toBeHidden();
  await expect(notice).toBeHidden();
  await expect(tasks.getByRole("link", { name: "T2 Build the form" })).toBeVisible();
  expect(await cairn.show("card", "C1")).toContain(`│ T2 Build the form (${t("task.state.todo")})`);
});

test("says so and recovers while a dialog is open, without submitting", async ({
  page,
  web,
  cairn,
}) => {
  const version = cairn.addVersion({ type: "y" });
  await addStory(cairn, { title: "Login page", state: "discussing", version });
  await open(page, `${web.url}/cards/C1`);
  const tasks = section(page, t("web.tree.tasks"));
  await button(tasks, t("web.dialog.add")).click();
  const task = dialog(page, t("web.dialog.task.add"));
  const title = task.getByLabel(t("web.text.title"));
  await title.fill("Build the form");
  const notice = page.getByText(t("web.error.disconnected"));

  await web.stop();
  await expect(notice).toBeVisible();
  await expect(title).toHaveValue("Build the form");
  // 点了提交也只有一条
  await button(task, t("web.dialog.add")).click();
  await expect(notice).toHaveCount(1);

  await restart(cairn, web);
  await expect(notice).toBeHidden();
  await expect(title).toHaveValue("Build the form");
  await button(task, t("web.dialog.add")).click();
  await expect(tasks.getByRole("link", { name: "T2 Build the form" })).toBeVisible();
});

test("closes the message without closing the dialog under it", async ({ page, web, cairn }) => {
  await addStory(cairn, { title: "Login page", state: "refining" });
  await open(page, `${web.url}/cards/C1`);
  await chooseMore(page, t("web.step.back"));
  const back = dialog(page, t("web.dialog.back.title", { id: "C1" }));
  const reason = back.getByLabel(t("web.dialog.reason"));
  await reason.fill("Needs more thought");
  const notice = page.getByText(t("web.error.disconnected"));

  await web.stop();
  await expect(notice).toBeVisible();
  const message = page.getByRole("listitem").filter({ has: notice });
  await button(message, t("web.sonner.close")).click();
  await expect(notice).toBeHidden();
  await expect(reason).toHaveValue("Needs more thought");
});

test("says so and recovers while the title is being edited", async ({ page, web, cairn }) => {
  await addStory(cairn, { title: "Login page", state: "pool" });
  await open(page, `${web.url}/cards/C1`);
  await button(page, "Login page").click();
  const title = page.getByRole("textbox", { name: t("web.text.title") });
  await title.fill("Sign-in page");
  const notice = page.getByText(t("web.error.disconnected"));

  await web.stop();
  await expect(notice).toBeVisible();
  await expect(title).toHaveValue("Sign-in page");

  await restart(cairn, web);
  await expect(notice).toBeHidden();
  await expect(title).toHaveValue("Sign-in page");
  await title.press("Enter");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Sign-in page");
  expect(await cairn.show("card", "C1")).toContain(`C1 Sign-in page ${t("card.state.pool")}`);
});

test("says so and recovers while a menu is open", async ({ page, web, cairn }) => {
  await addStory(cairn, { title: "Login page", state: "refining" });
  await open(page, `${web.url}/cards/C1`);
  await button(page, t("web.list.more")).click();
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  const notice = page.getByText(t("web.error.disconnected"));

  await web.stop();
  await expect(notice).toBeVisible();
  await expect(menu).toBeVisible();

  await restart(cairn, web);
  await expect(notice).toBeHidden();
  await expect(menu).toBeVisible();
});
