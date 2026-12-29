import { t } from "../src/utils/i18n.ts";
import { button, chooseMore, dialog, property, section, state } from "./utils/page.ts";
import { addStory } from "./utils/story.ts";
import { expect, open, test } from "./utils/test.ts";

// 推迟再挑回来, 退回开发中

test("delays a card and picks it again", async ({ page, web, cairn }) => {
  cairn.addVersion({ type: "y", goal: "People can sign in" });
  cairn.addVersion({ type: "y", goal: "People can pay" });
  await addStory(cairn, { title: "Login page", state: "developing", version: "V1" });
  await open(page, `${web.url}/cards/C1`);
  const { developing, ready, discussing } = {
    developing: t("card.state.developing"),
    ready: t("card.state.ready"),
    discussing: t("card.state.discussing"),
  };
  const story = `${t("card.show.fact.type")}: ${t("card.type.story")}`;

  await chooseMore(page, t("web.step.delay"));
  const delay = dialog(page, t("web.dialog.delay.title", { id: "C1" }));
  await delay.getByLabel(t("web.dialog.reason")).fill("Payments come first");
  await button(delay, t("web.dialog.delay.submit")).click();
  await expect(state(page)).toHaveText(`${ready}${t("web.badge.delayed")}`);
  await expect(property(page, t("web.property.version"))).toHaveText(t("web.property.none"));
  // Task 照原样留着
  const task = section(page, t("web.tree.tasks")).getByRole("listitem");
  await expect(task).toHaveText(
    `T1Login page task${t("task.flag.delayed")}${t("task.state.todo")}`,
  );
  const delayed = await cairn.show("card", "C1");
  expect(delayed.slice(0, 2)).toEqual([`C1 Login page ${ready}`, story]);
  expect(delayed).toContain(`│ ${developing} → ${ready} Payments come first`);
  expect((await cairn.show("task", "T1"))[0]).toBe(
    `T1 Login page task ${t("task.state.todo")} ${t("task.flag.delayed")}`,
  );

  await button(page, t("web.step.pickIntoVersion")).click();
  const pick = dialog(page, t("web.dialog.pick.title"));
  await pick.getByRole("radio", { name: /^V2/ }).click();
  await button(pick, t("web.dialog.pick.submit")).click();
  await expect(state(page)).toHaveText(discussing);
  await expect(task).toHaveText(`T1Login page task${t("task.flag.review")}${t("task.state.todo")}`);
  await expect(property(page, t("web.property.version"))).toHaveText("V2");
  const picked = await cairn.show("card", "C1");
  expect(picked.slice(0, 2)).toEqual([
    `C1 Login page ${discussing}`,
    `${story} | ${t("card.show.fact.version")}: V2`,
  ]);
  expect(picked).toContain(`│ ${ready} → ${discussing}`);
  expect((await cairn.show("task", "T1"))[0]).toBe(
    `T1 Login page task ${t("task.state.todo")} ${t("task.flag.review")}`,
  );
});

test("moves a card back to developing and validates it again", async ({ page, web, cairn }) => {
  const version = cairn.addVersion({ type: "y" });
  await addStory(cairn, { title: "Login page", state: "validating", version });
  await open(page, `${web.url}/cards/C1`);
  const { developing, validating } = {
    developing: t("card.state.developing"),
    validating: t("card.state.validating"),
  };

  await button(page, t("web.step.back")).click();
  const back = dialog(page, t("web.dialog.back.title", { id: "C1" }));
  await expect(back.getByRole("radio", { name: developing })).toBeChecked();
  await back.getByLabel(t("web.dialog.reason")).fill("The error message is missing");
  await button(back, t("web.dialog.back.submit")).click();
  await expect(state(page)).toHaveText(developing);
  await expect(page.getByText("/cairn-plan C1")).toBeVisible();
  const moved = await cairn.show("card", "C1");
  expect(moved[0]).toBe(`C1 Login page ${developing}`);
  expect(moved).toContain(`│ ${validating} → ${developing} The error message is missing`);

  await button(page, t("web.step.validate")).click();
  await expect(state(page)).toHaveText(validating);
  expect((await cairn.show("card", "C1"))[0]).toBe(`C1 Login page ${validating}`);
});
