import { t } from "../src/utils/i18n.ts";
import { button, chooseMore, dialog, property, section, state } from "./utils/page.ts";
import { addStory } from "./utils/story.ts";
import { expect, open, test } from "./utils/test.ts";

// 发一个版本

const Y = t("version.type.y");

test("checks, verifies and releases a version", async ({ page, web, cairn }) => {
  const version = cairn.addVersion({ type: "y", gates: ["Manual regression"] });
  await addStory(cairn, { title: "Login page", state: "done", version });
  await open(page, `${web.url}/versions/V1`);

  await test.step("set the goal", async () => {
    await button(page, t("web.text.noGoal")).click();
    await page.getByRole("textbox", { name: t("web.text.goal") }).fill("People can sign in");
    await button(page, t("web.dialog.save")).click();
    await expect(button(page, "People can sign in")).toBeVisible();
    expect((await cairn.show("version", "V1")).slice(0, 2)).toEqual([
      `V1 ${Y}`,
      "People can sign in",
    ]);
  });

  await test.step("hand it over to an agent, then submit the result", async () => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await button(page, t("web.step.startCheck")).click();
    const start = dialog(page, t("web.dialog.startCheck.title", { id: "V1" }));
    await expect(start.getByText("/cairn-version-check V1")).toBeVisible();
    await button(start, t("web.dialog.startCheck.copy")).click();
    await expect(page.getByText(t("web.toast.commandCopied"))).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(
      "/cairn-version-check V1",
    );
    // 只复制命令, 谁在核由 agent 自己标
    expect((await cairn.show("version", "V1"))[0]).toBe(`V1 ${Y}`);
    await button(start, t("web.dialog.close")).click();
    await expect(start).toBeHidden();
    await expect(property(page, t("web.property.check"))).toHaveCount(0);

    await cairn.run(["version", "reviewer", "V1", "agent"]);
    await expect(property(page, t("web.property.check"))).toHaveText(t("common.assignee.agent"));
    await expect(button(page, t("web.step.startCheck"))).toHaveCount(0);
    await button(page, t("web.step.submitCheck")).click();
    await page.getByRole("menuitemradio", { name: t("common.assignee.passed") }).click();
    await expect(property(page, t("web.property.check"))).toHaveText(t("common.assignee.passed"));
    await expect(button(page, t("web.step.startCheck"))).toBeVisible();
  });

  await test.step("verify it", async () => {
    await button(page, t("web.step.verifyVersion")).click();
    await expect(state(page)).toHaveText(t("web.badge.verified"));
    expect((await cairn.show("version", "V1"))[0]).toBe(
      `V1 ${Y} ${t("version.badge.verified")} ${t("common.assignee.passed")}`,
    );
  });

  await test.step("tick the checkpoint", async () => {
    expect(await cairn.show("version", "V1")).toContain("│ 1. ○ Manual regression");
    const gate = page.getByRole("checkbox", { name: "Manual regression" });
    await gate.click();
    await expect(gate).toBeChecked();
    await expect.poll(() => cairn.show("version", "V1")).toContain("│ 1. ✓ Manual regression");
  });

  await test.step("release it", async () => {
    await button(page, t("web.step.release")).click();
    const start = dialog(page, t("web.dialog.startNumber.title"));
    const number = start.getByRole("textbox", { name: t("web.property.versionNumber") });
    await expect(number).toHaveValue("0.1.0");
    await number.fill("1.2");
    await expect(start.getByText(t("web.dialog.startNumber.format"))).toBeVisible();
    await expect(button(start, t("web.dialog.startNumber.submit"))).toBeDisabled();
    await number.fill(" 1.2.0 ");
    await button(start, t("web.dialog.startNumber.submit")).click();
    const release = dialog(page, t("web.dialog.release.title", { id: "V1" }));
    await expect(release.getByRole("definition").first()).toHaveText("1.2.0");
    await expect(button(release, t("web.step.release"))).toBeDisabled();
    const notes = "People can sign in\n\nKnown issue: no sign out";
    await release.getByRole("textbox", { name: t("web.section.releaseNotes") }).fill(notes);
    await release.getByLabel(t("web.property.build")).fill("128");
    await button(release, t("web.step.release")).click();
    await expect(
      page.getByText(t("web.toast.released", { id: "V1", number: "1.2.0" })),
    ).toBeVisible();
    await expect(state(page)).toHaveText(t("web.badge.released"));
    await expect(button(page, t("web.step.release"))).toBeHidden();
    const written = section(page, t("web.section.releaseNotes")).locator("p");
    expect(await written.innerText()).toBe(notes);
    await expect(section(page, t("web.section.changelog"))).toContainText("release.md");
    const shown = await cairn.show("version", "V1");
    expect(shown[0]).toBe(`1.2.0 V1 ${t("version.badge.released")}`);
    expect(shown).toContain("build: 128");
    expect((await cairn.show("card", "C1"))[0]).toBe(
      `C1 Login page ${t("card.state.done")} ${t("card.show.locked")}`,
    );
  });
});

test("merges a version into another and releases them together", async ({ page, web, cairn }) => {
  const from = cairn.addVersion({ type: "y", goal: "People can sign in" });
  const into = cairn.addVersion({ type: "y", goal: "People can pay" });
  await addStory(cairn, { title: "Login page", state: "done", version: from });
  await addStory(cairn, { title: "Checkout", state: "done", version: into });
  await open(page, `${web.url}/versions/V1`);

  await chooseMore(page, t("web.step.merge"));
  const merge = dialog(page, t("web.dialog.merge.title", { id: "V1" }));
  await expect(button(merge, t("web.dialog.merge.submit"))).toBeDisabled();
  await merge.getByRole("radio", { name: /^V2/ }).click();
  await expect(merge.getByText(t("web.dialog.merge.hint", { id: "V1", into: "V2" }))).toBeVisible();
  await button(merge, t("web.dialog.merge.submit")).click();
  await expect(page).toHaveURL(`${web.url}/versions/V2`);
  await expect(page.getByText(t("web.toast.merged", { id: "V1", into: "V2" }))).toBeVisible();
  const cards = section(page, t("web.section.cards"));
  await button(cards, t("web.version.endedCards")).click();
  await expect(cards.getByRole("link")).toHaveText([/^C1/, /^C2/]);
  const done = t("card.state.done");
  expect(await cairn.show("version", "V2")).toEqual(
    expect.arrayContaining([`│ C1 Login page (${done})`, `│ C2 Checkout (${done})`]),
  );
  await expect(cairn.show("version", "V1")).rejects.toThrow(
    t("version.notFound", { number: "V1" }),
  );

  await button(page, t("web.step.verifyVersion")).click();
  await button(page, t("web.step.release")).click();
  const start = dialog(page, t("web.dialog.startNumber.title"));
  await button(start, t("web.dialog.startNumber.submit")).click();
  const release = dialog(page, t("web.dialog.release.title", { id: "V2" }));
  await expect(release).toContainText(
    t("web.dialog.release.cards", { total: 2, done: 2, dropped: 0 }),
  );
  await release
    .getByRole("textbox", { name: t("web.section.releaseNotes") })
    .fill("People can sign in and pay");
  await button(release, t("web.step.release")).click();
  await expect(state(page)).toHaveText(t("web.badge.released"));
  expect((await cairn.show("version", "V2"))[0]).toBe(`0.1.0 V2 ${t("version.badge.released")}`);
  for (const [id, title] of [
    ["C1", "Login page"],
    ["C2", "Checkout"],
  ] as const) {
    const [head, facts] = await cairn.show("card", id);
    expect(head).toBe(`${id} ${title} ${done} ${t("card.show.locked")}`);
    expect(facts).toContain(`${t("card.show.fact.version")}: 0.1.0`);
  }
});
