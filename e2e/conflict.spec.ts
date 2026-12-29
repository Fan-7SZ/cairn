import { t } from "../src/utils/i18n.ts";
import { button, chooseMore, dialog, section, state } from "./utils/page.ts";
import { addStory, startVerifying } from "./utils/story.ts";
import { expect, open, test } from "./utils/test.ts";

// 网页和命令行同时改

test("asks again when the card moved on but the step still works", async ({ page, web, cairn }) => {
  const version = cairn.addVersion({ type: "y" });
  await addStory(cairn, { title: "Login page", state: "discussing", version });
  await open(page, `${web.url}/cards/C1`);
  await chooseMore(page, t("web.step.delay"));
  const delay = dialog(page, t("web.dialog.delay.title", { id: "C1" }));
  const reason = delay.getByLabel(t("web.dialog.reason"));
  await reason.fill("Payments come first");

  await cairn.run(["card", "dev", "C1"]);
  await button(delay, t("web.dialog.delay.submit")).click();
  await expect(delay.getByText(t("web.dialog.stateChanged"))).toBeVisible();
  await expect(reason).toHaveValue("Payments come first");
  expect((await cairn.show("card", "C1"))[0]).toBe(`C1 Login page ${t("card.state.developing")}`);

  await button(delay, t("web.dialog.delay.submit")).click();
  await expect(delay).toBeHidden();
  await expect(state(page)).toHaveText(`${t("card.state.ready")}${t("web.badge.delayed")}`);
  expect(await cairn.show("card", "C1")).toContain(
    `│ ${t("card.state.developing")} → ${t("card.state.ready")} Payments come first`,
  );
});

test("closes the dialog when the step is no longer possible", async ({ page, web, cairn }) => {
  const version = cairn.addVersion({ type: "y" });
  const { task } = await addStory(cairn, { title: "Login page", state: "developing", version });
  await startVerifying(cairn, task);
  await open(page, `${web.url}/tasks/T1`);
  await button(page, t("web.step.finish")).click();
  const finish = dialog(page, t("web.dialog.finish.title", { id: "T1" }));
  await finish.getByLabel(t("web.dialog.conclusion")).fill("Looks good to me");

  await cairn.run(["task", "done", "T1", "-m", "Verified by the agent"]);
  await button(finish, t("web.dialog.finish.submit")).click();
  await expect(finish).toBeHidden();
  await expect(page.getByText(t("web.toast.notDone"))).toBeVisible();
  const done = t("task.state.done");
  await expect(page.getByText(t("web.toast.now", { id: "T1", state: done }))).toBeVisible();
  await expect(state(page)).toHaveText(done);
  const ended = (await cairn.show("task", "T1")).filter((line) => line.includes(`→ ${done}`));
  expect(ended).toEqual([`│ ${t("task.state.verifying")} → ${done} Verified by the agent`]);
});

test("does not overwrite content the agent changed", async ({ page, web, cairn }) => {
  await addStory(cairn, { title: "Login page", state: "pool" });
  await cairn.run(["card", "set", "C1", "-d", "Sign in with email"]);
  await open(page, `${web.url}/cards/C1`);
  await button(page, "Sign in with email").click();
  const description = page.getByRole("textbox", { name: t("web.text.description") });
  await description.fill("Sign in with email or phone");

  await cairn.run(["card", "set", "C1", "-d", "Sign in with a passkey"]);
  await button(page, t("web.dialog.save")).click();
  await expect(page.getByText(t("web.text.overwrite"))).toBeVisible();
  await expect(description).toHaveValue("Sign in with email or phone");
  expect(await cairn.show("card", "C1")).toContain("Sign in with a passkey");

  await button(page, t("web.dialog.save")).click();
  await expect(description).toBeHidden();
  await expect(button(page, "Sign in with email or phone")).toBeVisible();
  expect(await cairn.show("card", "C1")).toContain("Sign in with email or phone");
});

test("adds one after what the agent added meanwhile", async ({ page, web, cairn }) => {
  await addStory(cairn, { title: "Login page", state: "pool" });
  await open(page, `${web.url}/cards/C1`);
  await button(section(page, t("web.section.acceptance")), t("web.dialog.add")).click();
  const add = dialog(page, t("web.dialog.item.addAcceptance"));
  await add.getByLabel(t("web.dialog.item.text")).fill("Signs in with email");

  await cairn.run(["card", "acceptance", "add", "C1", "Signs in with a passkey"]);
  await button(add, t("web.dialog.add")).click();
  await expect(add).toBeHidden();
  await expect(page.getByText("Signs in with email")).toBeVisible();
  const shown = await cairn.show("card", "C1");
  expect(shown.filter((line) => line.includes("Signs in"))).toEqual([
    "│ 1. Signs in with a passkey",
    "│ 2. Signs in with email",
  ]);
});
