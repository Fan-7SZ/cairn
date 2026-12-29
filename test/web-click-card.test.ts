import "./utils/dom.ts";
import { existsSync } from "node:fs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type CardState, type CardType, cardStateName } from "../src/domain/card.ts";
import { taskStateName } from "../src/domain/task.ts";
import { versionTypeName } from "../src/domain/version.ts";
import { blockCard } from "../src/services/cards.ts";
import { CAN_ADD_TASKS } from "../src/services/tasks.ts";
import { assignVersion } from "../src/services/versions.ts";
import { getRowById } from "../src/store/db/cards.ts";
import { getTaskById, listTasks } from "../src/store/db/tasks.ts";
import { taskPaths, versionPaths } from "../src/store/paths.ts";
import { readTask } from "../src/store/schemas/task.ts";
import { readVersion } from "../src/store/schemas/version.ts";
import { t } from "../src/utils/i18n.ts";
import type { CardStep } from "../src/web/app/components/card-actions.tsx";
import {
  banner,
  clickStep,
  closeWeb,
  disconnected,
  notDone,
  openWeb,
  type ShownToast,
  seeLatest,
  seeNoDialog,
  seeToasts,
  toasts,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 在卡片页点推进状态的按钮: 点了以后库里变成什么, 出什么提示, 别处改过、断线时弹框和填的字留不留

let project: WebProject;
let version: string;

beforeEach(() => {
  project = fakeWebProject();
  version = project.version("y", "登录好用");
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

/** 建一张停在这个状态的卡片, 走到版本里的状态时挂在 V1 上 */
function cardIn(state: CardState, type: CardType = "story"): string {
  const inVersion = ["exploring", "discussing", "developing", "validating"].includes(state);
  return project.card(state, { type, version: inVersion ? version : undefined });
}

const openCard = (id: string) => openWeb(webUrl(`/cards/${id}`));
const button = (name: string) => screen.getByRole("button", { name });
const dialog = () => screen.queryByRole("dialog");
const inDialog = () => within(screen.getByRole("dialog"));
const reason = () => inDialog().getByRole("textbox", { name: t("web.dialog.reason") });
const conclusion = () => inDialog().getByRole("textbox", { name: t("web.dialog.conclusion") });

/** 推进以后的横幅: 从什么状态到什么状态, 接着用哪个 skill */
const moved = (id: string, from: CardState, to: CardState, command: string) =>
  banner(id, cardStateName(from), cardStateName(to), command);

describe("steps that run at once", () => {
  it.each<{
    step: CardStep;
    name: () => string;
    from: CardState;
    to: CardState;
    type?: CardType;
    skill?: string;
    target?: string;
  }>([
    {
      step: "refine",
      name: () => t("web.step.refine"),
      from: "pool",
      to: "refining",
      skill: "cairn-refine",
    },
    { step: "ready", name: () => t("web.step.ready"), from: "refining", to: "ready" },
    {
      step: "dev",
      name: () => t("web.step.dev"),
      from: "discussing",
      to: "developing",
      skill: "cairn-implement",
      target: t("web.toast.anyTask"),
    },
  ])("$step: $from → $to", async ({ name, from, to, skill, target }) => {
    const id = cardIn(from);
    if (from !== "pool" && from !== "refining") project.task(id, "done");
    const app = await openCard(id);
    await app.user.click(button(name()));
    await seeToasts(
      skill
        ? moved(id, from, to, `/${skill} ${target ?? id}`)
        : { title: t("web.toast.ready", { id }) },
    );
    expect(project.stateOf(id)).toBe(to);
    expect(dialog()).toBeNull();
    // 页面也换成新的状态, 原来的按钮没了
    expect(screen.queryByRole("button", { name: name() })).toBeNull();
  });

  it("validate: developing → validating, without a banner", async () => {
    const id = cardIn("developing");
    project.task(id, "done");
    const app = await openCard(id);
    await clickStep(app, t("web.step.validate"));
    await screen.findByRole("button", { name: t("web.step.startCheck") });
    await seeLatest(app);
    expect(project.stateOf(id)).toBe("validating");
    expect(toasts()).toEqual([]);
    expect(dialog()).toBeNull();
  });

  it("keeps the banner until the state changes again", async () => {
    const id = cardIn("pool");
    const app = await openCard(id);
    await app.user.click(button(t("web.step.refine")));
    await screen.findByText(moved(id, "pool", "refining", "").title);
    project.setCard(id, "ready");
    app.show();
    await seeToasts();
  });

  it("keeps the banner until another page is opened", async () => {
    const id = cardIn("pool");
    const app = await openCard(id);
    await app.user.click(button(t("web.step.refine")));
    await screen.findByText(moved(id, "pool", "refining", "").title);
    await app.user.click(screen.getByRole("link", { name: t("web.page.settings") }));
    await waitFor(() => expect(app.url()).toBe(webUrl("/settings")));
    await seeToasts();
  });

  it("does nothing and says so when it can no longer connect", async () => {
    const id = cardIn("pool");
    const app = await openCard(id);
    app.disconnect();
    await app.user.click(button(t("web.step.refine")));
    await seeToasts(disconnected());
    expect(project.stateOf(id)).toBe("pool");
    app.connect();
    await app.user.click(button(t("web.step.refine")));
    await waitFor(() => expect(project.stateOf(id)).toBe("refining"));
  });

  it("counts two quick clicks as one", async () => {
    const id = cardIn("pool");
    const app = await openCard(id);
    await app.user.dblClick(button(t("web.step.refine")));
    await seeToasts(moved(id, "pool", "refining", `/cairn-refine ${id}`));
    expect(project.historyOf("card", id)).toEqual(["pool → refining: null"]);
  });

  it("asks to try again when something changed but the step still works", async () => {
    const id = cardIn("developing");
    const task = project.task(id, "done");
    const app = await openCard(id);
    project.setTask(task, "dropped");
    await app.user.click(button(t("web.step.validate")));
    await seeToasts(notDone(t("web.toast.stateChanged")));
    expect(project.stateOf(id)).toBe("developing");
    await app.user.click(button(t("web.step.validate")));
    await waitFor(() => expect(project.stateOf(id)).toBe("validating"));
  });

  it("says which state it is in now when the step no longer works", async () => {
    const id = cardIn("pool");
    const app = await openCard(id);
    project.setCard(id, "ready");
    await app.user.click(button(t("web.step.refine")));
    await seeToasts(notDone(t("web.toast.now", { id, state: cardStateName("ready") })));
    expect(project.stateOf(id)).toBe("ready");
    expect(screen.queryByRole("button", { name: t("web.step.pickIntoVersion") })).not.toBeNull();
  });

  it.each([
    { from: "refining", step: "ready", now: "pool" },
    { from: "discussing", step: "dev", now: "validating" },
  ] as const)("says the state for $step too", async ({ from, step, now }) => {
    const id = cardIn(from);
    project.task(id, "todo");
    const app = await openCard(id);
    project.setCard(id, now, now === "pool" ? null : version);
    await clickStep(app, t(`web.step.${step}`));
    await seeToasts(notDone(t("web.toast.now", { id, state: cardStateName(now) })));
    expect(project.stateOf(id)).toBe(now);
  });

  it("says the card is not found when it was removed", async () => {
    const id = cardIn("pool");
    const app = await openCard(id);
    project.db.prepare("DELETE FROM cards WHERE id = ?").run(id);
    await app.user.click(button(t("web.step.refine")));
    await seeToasts(notDone(t("web.error.notFound", { id })));
  });
});

type DialogStep = Exclude<CardStep, "refine" | "ready" | "dev" | "validate" | "pick">;

/** 每种要写话的弹框: 打开它的按钮, 填的那一栏, 提交的按钮, 写进历史的 */
const DIALOGS: {
  step: DialogStep;
  from: CardState;
  type?: CardType;
  open: () => string;
  title: (id: string) => string;
  field: () => HTMLElement;
  submit: () => string;
  to: CardState;
  toast: (id: string) => ShownToast;
}[] = [
  {
    step: "finish",
    from: "validating",
    open: () => t("web.step.finish"),
    title: (id) => t("web.dialog.finish.title", { id }),
    field: conclusion,
    submit: () => t("web.dialog.finish.submit"),
    to: "done",
    toast: (id) => ({ title: t("web.toast.finished", { id }) }),
  },
  {
    step: "finishDirectly",
    from: "developing",
    open: () => t("web.step.finishDirectly"),
    title: (id) => t("web.dialog.finish.direct", { id }),
    field: conclusion,
    submit: () => t("web.dialog.finish.submit"),
    to: "done",
    toast: (id) => ({ title: t("web.toast.finished", { id }) }),
  },
  {
    step: "back",
    from: "developing",
    open: () => t("web.step.back"),
    title: (id) => t("web.dialog.back.title", { id }),
    field: reason,
    submit: () => t("web.dialog.back.submit"),
    to: "discussing",
    toast: (id) => moved(id, "developing", "discussing", `/cairn-plan ${id}`),
  },
  {
    step: "delay",
    from: "discussing",
    open: () => t("web.step.delay"),
    title: (id) => t("web.dialog.delay.title", { id }),
    field: reason,
    submit: () => t("web.dialog.delay.submit"),
    to: "ready",
    toast: (id) => ({ title: t("web.toast.delayed", { id }) }),
  },
  {
    step: "drop",
    from: "pool",
    open: () => t("web.step.drop"),
    title: (id) => t("web.dialog.drop.title", { id }),
    field: reason,
    submit: () => t("web.dialog.drop.submit"),
    to: "dropped",
    toast: (id) => ({ title: t("web.toast.dropped", { id }) }),
  },
];

/** 打开一种弹框, 核对标题和还不能提交 */
async function openDialog({ from, type, open, title, submit }: (typeof DIALOGS)[number]) {
  const id = cardIn(from, type);
  if (from === "developing") project.task(id, "done");
  const app = await openCard(id);
  await clickStep(app, open());
  await screen.findByRole("dialog", { name: title(id) });
  expect(inDialog().getByRole("button", { name: submit() })).toHaveProperty("disabled", true);
  return { app, id };
}

describe("steps that ask for a few words first", () => {
  it.each(DIALOGS)("$step: saves what was written and closes", async (each) => {
    const { app, id } = await openDialog(each);
    await app.user.type(each.field(), "  写的话 ");
    await app.user.click(button(each.submit()));
    await seeToasts(each.toast(id));
    await seeNoDialog();
    expect(project.stateOf(id)).toBe(each.to);
    expect(project.historyOf("card", id)).toEqual([`${each.from} → ${each.to}: 写的话`]);
  });

  it.each(DIALOGS)("$step: spaces alone are not enough", async (each) => {
    const { app } = await openDialog(each);
    await app.user.type(each.field(), "   ");
    expect(button(each.submit())).toHaveProperty("disabled", true);
    await app.user.type(each.field(), "字");
    expect(button(each.submit())).toHaveProperty("disabled", false);
  });

  it.each(DIALOGS)("$step: keeps the words when it still works after a change", async (each) => {
    const { app, id } = await openDialog(each);
    await app.user.type(each.field(), "写的话");
    // agent 接过去标上自己, 状态没变
    project.assign(id, { assignee: "agent" });
    await app.user.click(button(each.submit()));
    await inDialog().findByText(t("web.dialog.stateChanged"));
    expect(each.field()).toHaveProperty("value", "写的话");
    expect(project.stateOf(id)).toBe(each.from);
    expect(toasts()).toEqual([]);
    // 再点一次按最新的样子执行
    const submits = inDialog().getAllByRole("button");
    await app.user.click(submits.at(-2) as HTMLElement);
    await waitFor(() => expect(project.stateOf(id)).toBe(each.to));
    await seeNoDialog();
  });

  it.each(DIALOGS)("$step: closes and says the state when it no longer works", async (each) => {
    const { app, id } = await openDialog(each);
    await app.user.type(each.field(), "写的话");
    project.setCard(id, "done");
    await app.user.click(button(each.submit()));
    await seeToasts(notDone(t("web.toast.now", { id, state: cardStateName("done") })));
    await seeNoDialog();
    expect(project.historyOf("card", id)).toEqual([]);
  });

  it.each(DIALOGS)("$step: keeps the words when it can no longer connect", async (each) => {
    const { app, id } = await openDialog(each);
    await app.user.type(each.field(), "写的话");
    app.disconnect();
    await app.user.click(button(each.submit()));
    await seeToasts(disconnected());
    expect(each.field()).toHaveProperty("value", "写的话");
    expect(project.stateOf(id)).toBe(each.from);
    app.connect();
    await app.user.click(button(each.submit()));
    await waitFor(() => expect(project.stateOf(id)).toBe(each.to));
  });

  it("only Cancel, the cross and Esc close it, and the words are gone next time", async () => {
    const drop = DIALOGS.find(({ step }) => step === "drop") as (typeof DIALOGS)[number];
    const { app, id } = await openDialog(drop);
    await app.user.type(reason(), "写的话");
    await app.user.click(document.body);
    expect(reason()).toHaveProperty("value", "写的话");
    for (const close of [
      () => app.user.click(button(t("web.dialog.cancel"))),
      () => app.user.click(button(t("web.dialog.close"))),
      () => app.user.keyboard("{Escape}"),
    ]) {
      await app.user.type(reason(), "写的话");
      await close();
      await seeNoDialog();
      expect(project.stateOf(id)).toBe("pool");
      await clickStep(app, t("web.step.drop"));
      await screen.findByRole("dialog");
      expect(reason()).toHaveProperty("value", "");
    }
  });
});

/** 弹框里列出的卡片、Task: 每行的文字 */
const listed = () =>
  inDialog()
    .queryAllByRole("listitem")
    .map((item) => item.textContent);

describe("what the dialogs show", () => {
  it.each([
    { result: undefined, notice: (): string | undefined => t("web.dialog.finish.unchecked") },
    {
      result: "failed" as const,
      notice: (): string | undefined => t("web.dialog.finish.checkFailed"),
    },
    { result: "passed" as const, notice: (): string | undefined => undefined },
    { result: null, notice: (): string | undefined => undefined },
  ])("finish: the check result is $result", async ({ result, notice }) => {
    const id = cardIn("validating");
    if (result !== undefined) project.assign(id, { assignee: "user", result });
    const app = await openCard(id);
    await clickStep(app, t("web.step.finish"));
    await screen.findByRole("dialog", { name: t("web.dialog.finish.title", { id }) });
    const notices = [t("web.dialog.finish.unchecked"), t("web.dialog.finish.checkFailed")];
    expect(notices.filter((text) => inDialog().queryByText(text))).toEqual(
      [notice()].filter((text) => text !== undefined),
    );
  });

  it.each([
    { from: "validating" as const, step: (): string => t("web.step.finish") },
    { from: "developing" as const, step: (): string => t("web.step.finishDirectly") },
  ])("finish: in $from, a task without implementation.md is not mentioned", async (each) => {
    const id = cardIn(each.from);
    const task = project.task(id, "done");
    expect(existsSync(taskPaths(project.root, id, task).implementation)).toBe(false);
    const app = await openCard(id);
    await clickStep(app, each.step());
    await screen.findByRole("dialog");
    expect(inDialog().queryByText(t("web.dialog.finish.noImplementation"))).toBeNull();
  });

  it("finish: an agent may still be checking, so it asks again", async () => {
    const id = cardIn("validating");
    project.assign(id, { assignee: "subagent" });
    const app = await openCard(id);
    await clickStep(app, t("web.step.finish"));
    await screen.findByRole("dialog", { name: t("web.dialog.finish.confirm", { id }) });
    const who = t("common.assignee.subagent");
    expect(inDialog().queryByText(t("web.dialog.working.check", { who }))).not.toBeNull();
    expect(inDialog().queryByText(t("web.dialog.finish.unchecked"))).toBeNull();
    await app.user.type(conclusion(), "照样完成");
    await app.user.click(button(t("web.dialog.finish.force")));
    await waitFor(() => expect(project.stateOf(id)).toBe("done"));
  });

  it("back: goes to the state picked in the dialog", async () => {
    const id = cardIn("validating");
    project.task(id, "done");
    const app = await openCard(id);
    await clickStep(app, t("web.step.back"));
    const targets = (await inDialog().findAllByRole("radio")).map((radio) => [
      radio.closest("label")?.textContent,
      radio.getAttribute("aria-checked"),
    ]);
    expect(targets).toEqual([
      [`${cardStateName("developing")}${t("web.dialog.back.fixProblems")}`, "true"],
      [`${cardStateName("discussing")}${t("web.dialog.back.changeApproach")}`, "false"],
    ]);
    await app.user.click(
      inDialog().getByRole("radio", { name: new RegExp(`^${cardStateName("discussing")}`) }),
    );
    await app.user.type(reason(), "做法不对");
    await app.user.click(button(t("web.dialog.back.submit")));
    await seeToasts(moved(id, "validating", "discussing", `/cairn-plan ${id}`));
    expect(project.historyOf("card", id)).toEqual(["validating → discussing: 做法不对"]);
  });

  it("back: with only one place to go it says so instead of asking", async () => {
    const id = cardIn("refining");
    const app = await openCard(id);
    await clickStep(app, t("web.step.back"));
    await inDialog().findByText(t("web.dialog.back.cardTo", { state: cardStateName("pool") }));
    expect(inDialog().queryAllByRole("radio")).toEqual([]);
    await app.user.type(reason(), "先放一放");
    await app.user.click(button(t("web.dialog.back.submit")));
    await seeToasts({ title: t("web.toast.backToPool", { id }) });
    expect(project.stateOf(id)).toBe("pool");
  });

  it("back: from ready to refining it can be refined again", async () => {
    const id = cardIn("ready");
    const app = await openCard(id);
    await clickStep(app, t("web.step.back"));
    const targets = (await inDialog().findAllByRole("radio")).map(
      (radio) => radio.closest("label")?.textContent,
    );
    expect(targets).toEqual([
      `${cardStateName("refining")}${t("web.dialog.back.changeRequirements")}`,
      `${cardStateName("pool")}${t("web.dialog.back.onHold")}`,
    ]);
    await app.user.type(await screen.findByRole("textbox"), "还缺一条");
    await app.user.click(button(t("web.dialog.back.submit")));
    await seeToasts(moved(id, "ready", "refining", `/cairn-refine ${id}`));
  });

  it.each([
    {
      step: "back",
      name: () => t("web.step.back"),
      title: (id: string): string => t("web.dialog.back.confirm", { id }),
    },
    {
      step: "delay",
      name: () => t("web.step.delay"),
      title: (id: string): string => t("web.dialog.delay.confirm", { id }),
    },
  ])("$step: lists the tasks agents are still working on", async ({ name, title }) => {
    const id = cardIn("developing");
    const task = project.task(id, "doing", "搭页面");
    project.task(id, "doing", "没人在做");
    project.assign(task, { assignee: "agent" });
    const app = await openCard(id);
    await clickStep(app, name());
    await screen.findByRole("dialog", { name: title(id) });
    expect(inDialog().queryByText(t("web.dialog.working.tasks"))).not.toBeNull();
    expect(listed()).toEqual([
      `${task}搭页面${t("common.assignee.agent")}${taskStateName("doing")}`,
    ]);
  });

  it("drop: lists the tasks dropped with it and what depends on it", async () => {
    const id = cardIn("discussing");
    const task = project.task(id, "todo", "搭页面");
    const later = project.card("pool", { title: "下一步" });
    blockCard(project.ctx, later, id);
    const app = await openCard(id);
    await clickStep(app, t("web.step.drop"));
    await screen.findByRole("dialog");
    const group = (name: string) =>
      within(inDialog().getByRole("group", { name }))
        .getAllByRole("listitem")
        .map((item) => item.textContent);
    expect(group(t("web.dialog.drop.tasks"))).toEqual([`${task}搭页面${taskStateName("todo")}`]);
    expect(group(t("web.dialog.drop.dependents"))).toEqual([
      `${later}下一步${cardStateName("pool")}`,
    ]);
    await app.user.type(reason(), "不做了");
    await app.user.click(button(t("web.dialog.drop.submit")));
    await waitFor(() => expect(project.stateOf(id)).toBe("dropped"));
    expect(getTaskById(project.db, task).state).toBe("dropped");
  });

  it("drop: as a duplicate of another card, found by its title", async () => {
    const id = cardIn("pool");
    const original = project.card("ready", { title: "重做登录页" });
    project.card("pool", { title: "无关的" });
    const app = await openCard(id);
    await clickStep(app, t("web.step.drop"));
    await app.user.click(
      await screen.findByRole("radio", { name: t("web.dialog.drop.duplicate") }),
    );
    expect(button(t("web.dialog.drop.submit"))).toHaveProperty("disabled", true);
    const search = inDialog().getByRole("combobox", { name: t("web.dialog.drop.original") });
    await app.user.type(search, "重做");
    const found = await screen.findAllByRole("option");
    expect(found.map((option) => option.textContent)).toEqual([
      `${original}重做登录页${cardStateName("ready")}`,
    ]);
    await app.user.click(found[0] as HTMLElement);
    expect(search).toHaveProperty("value", "");
    expect(listed()).toEqual([`${original}重做登录页${cardStateName("ready")}`]);
    // 点叉可以重新挑
    await app.user.click(button(t("web.picker.remove", { id: original })));
    expect(listed()).toEqual([]);
    expect(button(t("web.dialog.drop.submit"))).toHaveProperty("disabled", true);
    await app.user.type(search, original);
    await app.user.click(await screen.findByRole("option"));
    await app.user.click(button(t("web.dialog.drop.submit")));
    await seeToasts({ title: t("web.toast.dropped", { id }) });
    expect(project.historyOf("card", id)).toEqual([`pool → dropped: duplicate of ${original}`]);
  });
});

describe("picking into a version", () => {
  const radio = (name: RegExp | string) => inDialog().getByRole("radio", { name });

  it("picks into the chosen version", async () => {
    const id = cardIn("ready");
    const patch = project.version("z", "修几个小问题");
    const app = await openCard(id);
    await clickStep(app, t("web.step.pickIntoVersion"));
    await screen.findByRole("dialog", { name: t("web.dialog.pick.title") });
    expect(button(t("web.dialog.pick.submit"))).toHaveProperty("disabled", true);
    expect(radio(new RegExp(`^${patch}`)).getAttribute("aria-description")).toBe(
      t("web.dialog.pick.storyNotInPatch"),
    );
    // 放不进的点了也选不上
    await app.user.click(radio(new RegExp(`^${patch}`)));
    expect(button(t("web.dialog.pick.submit"))).toHaveProperty("disabled", true);
    await app.user.click(radio(new RegExp(`^${version}`)));
    await app.user.click(button(t("web.dialog.pick.submit")));
    await seeToasts(moved(id, "ready", "discussing", `/cairn-plan ${id}`));
    await seeNoDialog();
    expect(getRowById(project.db, id)).toMatchObject({ state: "discussing", version });
  });

  it("says that the chosen version has to be checked again, only when it has a check result", async () => {
    const ids = [
      version,
      ...(["passed", "failed", null] as const).map((result) => {
        const checked = project.version();
        project.card("done", { version: checked });
        assignVersion(project.ctx, checked, { assignee: "user", result });
        return checked;
      }),
    ];
    const app = await openCard(cardIn("ready"));
    await clickStep(app, t("web.step.pickIntoVersion"));
    await screen.findByRole("dialog", { name: t("web.dialog.pick.title") });
    const shown = () =>
      ids.filter((id) => inDialog().queryByText(t("web.dialog.pick.recheck", { id })));
    expect(shown()).toEqual([]);
    for (const id of ids) {
      await app.user.click(radio(new RegExp(`^${id}`)));
      expect(shown()).toEqual(id === version ? [] : [id]);
    }
  });

  it("picks a spike into the product layer", async () => {
    const id = cardIn("pool", "spike");
    const app = await openCard(id);
    await clickStep(app, t("web.step.pick"));
    await screen.findByRole("dialog", { name: t("web.dialog.pick.titleWithProduct") });
    await app.user.click(radio(t("web.property.productLayer")));
    await app.user.click(button(t("web.dialog.pick.submit")));
    await seeToasts(moved(id, "pool", "exploring", `/cairn-spike ${id}`));
    expect(getRowById(project.db, id)).toMatchObject({ version: null, product_bound: 1 });
  });

  it("creates a version on the spot and picks into it", async () => {
    const id = cardIn("ready");
    const app = await openCard(id);
    await clickStep(app, t("web.step.pickIntoVersion"));
    await app.user.click(
      await screen.findByRole("button", { name: t("web.dialog.newVersion.title") }),
    );
    await screen.findByRole("dialog", { name: t("web.dialog.newVersion.title") });
    // Story 不能进补丁版本
    expect(radio(versionTypeName("z")).getAttribute("aria-description")).toBe(
      t("web.dialog.pick.storyNotInPatch"),
    );
    await app.user.click(radio(versionTypeName("z")));
    expect(radio(versionTypeName("z")).getAttribute("aria-checked")).toBe("false");
    expect(button(t("web.dialog.newVersion.submitAndPick"))).toHaveProperty("disabled", true);
    await app.user.click(radio(versionTypeName("x")));
    expect(inDialog().queryByText(t("web.dialog.newVersion.firstMajor"))).not.toBeNull();
    await app.user.type(inDialog().getByRole("textbox"), "正式发布");
    await app.user.click(button(t("web.dialog.newVersion.submitAndPick")));
    await seeToasts(moved(id, "ready", "discussing", `/cairn-plan ${id}`));
    await seeNoDialog();
    // 留在卡片页
    expect(app.url()).toBe(webUrl(`/cards/${id}`));
    expect(getRowById(project.db, id).version).toBe("V2");
    expect(readVersion(versionPaths(project.root, "V2").json).goal).toBe("正式发布");
  });

  it("goes back to the list with the choice kept when the new version is canceled", async () => {
    const id = cardIn("ready");
    const app = await openCard(id);
    await clickStep(app, t("web.step.pickIntoVersion"));
    await screen.findByRole("dialog", { name: t("web.dialog.pick.title") });
    await app.user.click(radio(new RegExp(`^${version}`)));
    await app.user.click(button(t("web.dialog.newVersion.title")));
    await screen.findByRole("dialog", { name: t("web.dialog.newVersion.title") });
    await app.user.click(button(t("web.dialog.cancel")));
    await screen.findByRole("dialog", { name: t("web.dialog.pick.title") });
    expect(radio(new RegExp(`^${version}`)).getAttribute("aria-checked")).toBe("true");
    // 从头打开时不留着
    await app.user.click(button(t("web.dialog.cancel")));
    await seeNoDialog();
    await clickStep(app, t("web.step.pickIntoVersion"));
    await screen.findByRole("dialog", { name: t("web.dialog.pick.title") });
    expect(radio(new RegExp(`^${version}`)).getAttribute("aria-checked")).toBe("false");
  });

  it("cannot pick a version that is being checked", async () => {
    const id = cardIn("ready");
    project.db.prepare("UPDATE versions SET assignee = 'agent' WHERE id = ?").run(version);
    const app = await openCard(id);
    await clickStep(app, t("web.step.pickIntoVersion"));
    await screen.findByRole("dialog");
    const option = radio(new RegExp(`^${version}`));
    expect(option.getAttribute("aria-description")).toBe(t("web.dialog.pick.checking"));
    await app.user.click(option);
    expect(button(t("web.dialog.pick.submit"))).toHaveProperty("disabled", true);
  });

  it("stays on the list with the choice kept when a new version cannot connect", async () => {
    const id = cardIn("ready");
    const app = await openCard(id);
    await clickStep(app, t("web.step.pickIntoVersion"));
    await screen.findByRole("dialog");
    await app.user.click(radio(new RegExp(`^${version}`)));
    app.disconnect();
    await app.user.click(button(t("web.dialog.newVersion.title")));
    await seeToasts(disconnected());
    expect(screen.queryByRole("dialog", { name: t("web.dialog.pick.title") })).not.toBeNull();
    expect(radio(new RegExp(`^${version}`)).getAttribute("aria-checked")).toBe("true");
  });

  it("drops the choice when that version stopped taking cards meanwhile", async () => {
    const id = cardIn("ready");
    project.card("done", { version });
    const app = await openCard(id);
    await clickStep(app, t("web.step.pickIntoVersion"));
    await screen.findByRole("dialog");
    await app.user.click(radio(new RegExp(`^${version}`)));
    project.db.prepare("UPDATE versions SET verified_at = '2026-12-24' WHERE id = ?").run(version);
    await app.user.click(button(t("web.dialog.pick.submit")));
    await inDialog().findByText(t("common.refusalFact.unverifyVersionFirst", { number: version }));
    expect(radio(new RegExp(`^${version}`)).getAttribute("aria-description")).toBe(
      t("web.dialog.pick.verified"),
    );
    expect(button(t("web.dialog.pick.submit"))).toHaveProperty("disabled", true);
    expect(project.stateOf(id)).toBe("ready");
  });
});

describe("adding a task", () => {
  const addButton = () => {
    const heading = screen.getByRole("heading", { name: t("web.tree.tasks") });
    return within(heading.closest("section") as HTMLElement).getByRole("button", {
      name: t("web.dialog.add"),
    });
  };

  it("adds it to the card, the title is required", async () => {
    const id = cardIn("discussing");
    const app = await openCard(id);
    await app.user.click(addButton());
    const title = await inDialog().findByRole("textbox", { name: t("web.text.title") });
    const submit = inDialog().getByRole("button", { name: t("web.dialog.add") });
    await app.user.type(title, "  ");
    expect(submit).toHaveProperty("disabled", true);
    await app.user.type(title, "搭页面 ");
    await app.user.type(inDialog().getByRole("textbox", { name: /^Description/ }), "照设计稿");
    await app.user.click(submit);
    await seeNoDialog();
    const link = await screen.findByRole("link", { name: "T1搭页面" });
    expect(link.getAttribute("href")).toBe(webUrl("/tasks/T1"));
    expect(readTask(taskPaths(project.root, id, "T1").json)).toEqual({
      title: "搭页面",
      description: "照设计稿",
    });
  });

  it("keeps what was filled in and says why when the card no longer takes tasks", async () => {
    const id = cardIn("discussing");
    const app = await openCard(id);
    await app.user.click(addButton());
    const title = await inDialog().findByRole("textbox", { name: t("web.text.title") });
    await app.user.type(title, "搭页面");
    project.setCard(id, "done", version);
    await app.user.click(inDialog().getByRole("button", { name: t("web.dialog.add") }));
    await inDialog().findByText(
      t("task.cardCannotAddTasks", {
        id,
        state: cardStateName("done"),
        allowed: CAN_ADD_TASKS.map(cardStateName).join(" | "),
      }),
    );
    expect(title).toHaveProperty("value", "搭页面");
    expect(listTasks(project.db, { cardId: id })).toEqual([]);
  });
});
