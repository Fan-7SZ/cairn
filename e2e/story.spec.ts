import { t } from "../src/utils/i18n.ts";
import { button, dialog, property, section, state } from "./utils/page.ts";
import { expect, open, test } from "./utils/test.ts";

// 一张 Story 从收件箱走到完成

test("takes a story from the inbox to done", async ({ page, web, cairn }) => {
  /** 比对命令行里这张卡的状态和最近一次状态变化 */
  const expectCard = async (name: string, change: string) => {
    const shown = await cairn.show("card", "C1");
    expect(shown[0]).toBe(`C1 Login page ${name}`);
    expect(shown.filter((line) => line.includes("→")).at(-1)).toBe(`│ ${change}`);
  };
  /** 比对命令行里这个 Task 的状态 */
  const expectTask = async (name: string) =>
    expect((await cairn.show("task", "T1"))[0]).toBe(`T1 Build the form ${name}`);
  const { pool, refining, ready, discussing, developing, validating, done } = {
    pool: t("card.state.pool"),
    refining: t("card.state.refining"),
    ready: t("card.state.ready"),
    discussing: t("card.state.discussing"),
    developing: t("card.state.developing"),
    validating: t("card.state.validating"),
    done: t("card.state.done"),
  };

  await cairn.run(["box", "add", "Login page"]);
  await open(page, web.url);

  await test.step("accept it from the inbox", async () => {
    await page
      .getByRole("navigation")
      .getByRole("link", { name: t("web.page.inbox") })
      .click();
    await expect(button(page, t("web.inbox.accept"))).toBeDisabled();
    await page.getByRole("combobox", { name: t("web.property.type"), exact: true }).click();
    await page.getByRole("option", { name: t("card.type.story") }).click();
    await button(page, t("web.inbox.accept")).click();
    await expect(page.getByText(t("web.toast.accepted", { id: "C1" }))).toBeVisible();
    await expectCard(pool, `${t("card.state.inbox")} → ${pool}`);
    expect((await cairn.show("card", "C1"))[1]).toBe(
      `${t("card.show.fact.type")}: ${t("card.type.story")}`,
    );
    await button(page, t("web.toast.view")).click();
    await expect(state(page)).toHaveText(pool);
  });

  await test.step("refine it", async () => {
    await button(page, t("web.step.refine")).click();
    await expect(state(page)).toHaveText(refining);
    await expect(
      page.getByText(t("web.toast.moved", { id: "C1", from: pool, to: refining })),
    ).toBeVisible();
    await expect(page.getByText("/cairn-refine C1")).toBeVisible();
    await expectCard(refining, `${pool} → ${refining}`);
    await button(page, t("web.step.ready")).click();
    await expect(state(page)).toHaveText(ready);
    await expectCard(ready, `${refining} → ${ready}`);
  });

  await test.step("pick it into a new version", async () => {
    await button(page, t("web.step.pickIntoVersion")).click();
    await button(
      dialog(page, t("web.dialog.pick.title")),
      t("web.dialog.newVersion.title"),
    ).click();
    const version = dialog(page, t("web.dialog.newVersion.title"));
    await version.getByRole("radio", { name: t("version.type.y") }).click();
    await version.getByLabel(t("web.dialog.newVersion.goal")).fill("People can sign in");
    await button(version, t("web.dialog.newVersion.submitAndPick")).click();
    await expect(state(page)).toHaveText(discussing);
    await expect(property(page, t("web.property.version"))).toHaveText("V1");
    await expectCard(discussing, `${ready} → ${discussing}`);
    expect(await cairn.show("version", "V1")).toEqual(
      expect.arrayContaining([
        `V1 ${t("version.type.y")}`,
        "People can sign in",
        `│ C1 Login page (${discussing})`,
      ]),
    );
  });

  await test.step("add a task and start developing", async () => {
    await expect(button(page, t("web.step.dev"))).toBeDisabled();
    await button(section(page, t("web.tree.tasks")), t("web.dialog.add")).click();
    const task = dialog(page, t("web.dialog.task.add"));
    await task.getByLabel(t("web.text.title")).fill("Build the form");
    await button(task, t("web.dialog.add")).click();
    await expect(section(page, t("web.tree.tasks")).getByRole("listitem")).toHaveText(
      `T1Build the form${t("task.state.todo")}`,
    );
    await expectTask(t("task.state.todo"));
    await button(page, t("web.step.dev")).click();
    await expect(state(page)).toHaveText(developing);
    await expectCard(developing, `${discussing} → ${developing}`);
  });

  await test.step("start, verify and finish the task", async () => {
    await section(page, t("web.tree.tasks")).getByRole("link", { name: "T1" }).click();
    await button(page, t("web.step.start")).click();
    await expect(state(page)).toHaveText(t("task.state.doing"));
    await expectTask(t("task.state.doing"));
    // 实施文档由 agent 写
    await cairn.run(["task", "impl", "T1", "-"], "# Implementation\n");
    await button(page, t("web.step.verify")).click();
    await expect(state(page)).toHaveText(t("task.state.verifying"));
    await expectTask(t("task.state.verifying"));
    await button(page, t("web.step.finish")).click();
    const finish = dialog(page, t("web.dialog.finish.title", { id: "T1" }));
    await expect(finish.getByText(t("web.dialog.finish.taskUnchecked"))).toBeVisible();
    await finish.getByLabel(t("web.dialog.conclusion")).fill("The form works");
    await button(finish, t("web.dialog.finish.submit")).click();
    await expect(state(page)).toHaveText(t("task.state.done"));
    await expectTask(t("task.state.done"));
    expect(await cairn.show("task", "T1")).toContain(
      `│ ${t("task.state.verifying")} → ${t("task.state.done")} The form works`,
    );
    await expect(
      page.getByText(t("web.toast.lastTaskFinished", { id: "T1", card: "C1" })),
    ).toBeVisible();
    await button(page, t("web.toast.view")).click();
  });

  await test.step("validate and finish the card", async () => {
    await button(page, t("web.step.validate")).click();
    await expect(state(page)).toHaveText(validating);
    await expectCard(validating, `${developing} → ${validating}`);
    await button(page, t("web.step.finish")).click();
    const finish = dialog(page, t("web.dialog.finish.title", { id: "C1" }));
    await finish.getByLabel(t("web.dialog.conclusion")).fill("People can sign in now");
    await button(finish, t("web.dialog.finish.submit")).click();
    await expect(state(page)).toHaveText(done);
    await expect(section(page, t("web.section.conclusion"))).toContainText(
      "People can sign in now",
    );
    await expectCard(done, `${validating} → ${done} People can sign in now`);
  });
});
