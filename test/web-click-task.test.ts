import "./utils/dom.ts";
import { existsSync, rmSync, writeFileSync } from "node:fs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardStateName } from "../src/domain/card.ts";
import { type TaskAssignment, type TaskState, taskStateName } from "../src/domain/task.ts";
import { blockCard } from "../src/services/cards.ts";
import { blockTask } from "../src/services/tasks.ts";
import { getTaskById } from "../src/store/db/tasks.ts";
import { taskPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { TaskStep } from "../src/web/app/components/task-actions.tsx";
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

// 在 Task 页点推进状态的按钮: 点了以后库里变成什么, 去哪一页, 出什么提示, 弹框里提醒什么

let project: WebProject;
let card: string;

beforeEach(() => {
  project = fakeWebProject();
  card = project.card("developing", { version: project.version() });
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

/** 建一个停在这个状态的 Task, 带实施文档 */
function taskIn(state: TaskState, title = "搭页面"): string {
  const id = project.task(card, state, title);
  writeFileSync(taskPaths(project.root, card, id).implementation, "# 实施记录\n");
  return id;
}

const openTask = (id: string) => openWeb(webUrl(`/tasks/${id}`));
const stateOf = (id: string) => getTaskById(project.db, id).state;
const button = (name: string) => screen.getByRole("button", { name });
const inDialog = () => within(screen.getByRole("dialog"));
const reason = () => inDialog().getByRole("textbox", { name: t("web.dialog.reason") });
const conclusion = () => inDialog().getByRole("textbox", { name: t("web.dialog.conclusion") });
const moved = (id: string, from: TaskState, to: TaskState, command: string) =>
  banner(id, taskStateName(from), taskStateName(to), command);

describe("steps that run at once", () => {
  it("todo → doing", async () => {
    const id = taskIn("todo");
    const app = await openTask(id);
    await clickStep(app, t("web.step.start"));
    await seeToasts(moved(id, "todo", "doing", `/cairn-implement ${id}`));
    expect(project.historyOf("task", id)).toEqual(["todo → doing: null"]);
    expect(screen.queryByRole("button", { name: t("web.step.start") })).toBeNull();
  });

  it("doing → verifying, without a banner", async () => {
    const id = taskIn("doing");
    const app = await openTask(id);
    await clickStep(app, t("web.step.verify"));
    await screen.findByRole("button", { name: t("web.step.startCheck") });
    await seeLatest(app);
    expect(project.historyOf("task", id)).toEqual(["doing → verifying: null"]);
    expect(screen.queryByRole("button", { name: t("web.step.verify") })).toBeNull();
    expect(toasts()).toEqual([]);
  });

  it("start: says what blocks it when something blocks it now", async () => {
    const id = taskIn("todo");
    const other = taskIn("doing");
    const app = await openTask(id);
    blockTask(project.ctx, id, other);
    await clickStep(app, t("web.step.start"));
    await seeToasts(notDone(t("web.gap.blockedBy", { ids: other })));
    expect(stateOf(id)).toBe("todo");
    expect(button(t("web.step.start"))).toHaveProperty("disabled", true);
  });

  it("start: says so when the card is no longer being developed", async () => {
    const id = taskIn("todo");
    const app = await openTask(id);
    project.setCard(card, "discussing", "V1");
    await clickStep(app, t("web.step.start"));
    await seeToasts(notDone(t("web.gap.cardNotDeveloping", { id: card })));
    expect(stateOf(id)).toBe("todo");
  });

  it("verify: says which state it is in now when it was already submitted", async () => {
    const id = taskIn("doing");
    const app = await openTask(id);
    project.setTask(id, "done");
    await clickStep(app, t("web.step.verify"));
    await seeToasts(notDone(t("web.toast.now", { id, state: taskStateName("done") })));
    expect(stateOf(id)).toBe("done");
  });
});

describe("submitting a task an agent is still working on", () => {
  const openConfirm = async () => {
    const id = taskIn("doing");
    project.assign(id, { assignee: "agent" });
    const app = await openTask(id);
    await clickStep(app, t("web.step.verify"));
    await screen.findByRole("dialog", { name: t("web.dialog.verify.confirm", { id }) });
    return { app, id };
  };

  it("asks first, then submits", async () => {
    const { app, id } = await openConfirm();
    const who = t("common.assignee.agent");
    expect(inDialog().queryByText(t("web.dialog.working.implement", { who }))).not.toBeNull();
    expect(stateOf(id)).toBe("doing");
    await app.user.click(button(t("web.dialog.verify.force")));
    await screen.findByRole("button", { name: t("web.step.startCheck") });
    await seeNoDialog();
    await seeLatest(app);
    expect(stateOf(id)).toBe("verifying");
    expect(toasts()).toEqual([]);
  });

  it("closes when clicked outside, there is nothing to lose", async () => {
    const { app, id } = await openConfirm();
    await app.user.click(document.body);
    await seeNoDialog();
    expect(stateOf(id)).toBe("doing");
  });
});

type DialogStep = Exclude<TaskStep, "start" | "verify" | "remove">;

/** 每种要写话的弹框: 打开它的按钮, 填的那一栏, 提交的按钮, 做完提示什么 */
const DIALOGS: {
  step: DialogStep;
  from: TaskState;
  to: TaskState;
  open: () => string;
  title: (id: string) => string;
  field: () => HTMLElement;
  submit: () => string;
  toast: (id: string) => ShownToast;
}[] = [
  {
    step: "finish",
    from: "verifying",
    to: "done",
    open: () => t("web.step.finish"),
    title: (id) => t("web.dialog.finish.title", { id }),
    field: conclusion,
    submit: () => t("web.dialog.finish.submit"),
    toast: (id) => ({ title: t("web.toast.finished", { id }) }),
  },
  {
    step: "finishDirectly",
    from: "doing",
    to: "done",
    open: () => t("web.step.finishDirectly"),
    title: (id) => t("web.dialog.finish.direct", { id }),
    field: conclusion,
    submit: () => t("web.dialog.finish.submit"),
    toast: (id) => ({ title: t("web.toast.finished", { id }) }),
  },
  {
    step: "back",
    from: "verifying",
    to: "doing",
    open: () => t("web.step.back"),
    title: (id) => t("web.dialog.back.title", { id }),
    field: reason,
    submit: () => t("web.dialog.back.submit"),
    toast: (id) => moved(id, "verifying", "doing", `/cairn-implement ${id}`),
  },
  {
    step: "revert",
    from: "done",
    to: "todo",
    open: () => t("web.step.revert"),
    title: (id) => t("web.dialog.revert.title", { id }),
    field: reason,
    submit: () => t("web.dialog.revert.submit"),
    toast: (id) => ({ title: t("web.toast.reverted", { id }) }),
  },
  {
    step: "drop",
    from: "doing",
    to: "dropped",
    open: () => t("web.step.drop"),
    title: (id) => t("web.dialog.drop.title", { id }),
    field: reason,
    submit: () => t("web.dialog.drop.submit"),
    toast: (id) => ({ title: t("web.toast.dropped", { id }) }),
  },
];

describe("steps that ask for a few words first", () => {
  const openDialog = async (each: (typeof DIALOGS)[number]) => {
    const id = taskIn(each.from);
    // 留一个没做完的, 完成时不算最后一个
    taskIn("todo");
    const app = await openTask(id);
    await clickStep(app, each.open());
    await screen.findByRole("dialog", { name: each.title(id) });
    return { app, id };
  };

  it.each(DIALOGS)("$step: saves what was written and closes", async (each) => {
    const { app, id } = await openDialog(each);
    expect(button(each.submit())).toHaveProperty("disabled", true);
    await app.user.type(each.field(), " 写的话 ");
    await app.user.click(button(each.submit()));
    await seeToasts(each.toast(id));
    await seeNoDialog();
    expect(project.historyOf("task", id)).toEqual([`${each.from} → ${each.to}: 写的话`]);
    expect(app.url()).toBe(webUrl(`/tasks/${id}`));
  });

  it.each(DIALOGS)("$step: keeps the words when it still works after a change", async (each) => {
    const { app, id } = await openDialog(each);
    await app.user.type(each.field(), "写的话");
    project.assign(id, { assignee: "user", result: "failed" });
    await app.user.click(button(each.submit()));
    await inDialog().findByText(t("web.dialog.stateChanged"));
    expect(each.field()).toHaveProperty("value", "写的话");
    expect(stateOf(id)).toBe(each.from);
    await app.user.click(button(each.submit()));
    await waitFor(() => expect(stateOf(id)).toBe(each.to));
  });

  it.each(DIALOGS)("$step: closes and says the state when it no longer works", async (each) => {
    const { app, id } = await openDialog(each);
    await app.user.type(each.field(), "写的话");
    project.setTask(id, "dropped");
    await app.user.click(button(each.submit()));
    await seeToasts(notDone(t("web.toast.now", { id, state: taskStateName("dropped") })));
    await seeNoDialog();
    expect(project.historyOf("task", id)).toEqual([]);
  });

  it("revert: a finished task says the card's state when the card has ended", async () => {
    const id = taskIn("done");
    const app = await openTask(id);
    await clickStep(app, t("web.step.revert"));
    await app.user.type(await screen.findByRole("textbox"), "重做");
    project.setCard(card, "done", "V1");
    await app.user.click(button(t("web.dialog.revert.submit")));
    await seeToasts(notDone(t("web.toast.now", { id: card, state: cardStateName("done") })));
    expect(stateOf(id)).toBe("done");
  });

  it("finish: the last task of the card says so, and offers to open the card", async () => {
    const id = taskIn("verifying");
    const app = await openTask(id);
    await clickStep(app, t("web.step.finish"));
    await app.user.type(await screen.findByRole("textbox"), "都对");
    await app.user.click(button(t("web.dialog.finish.submit")));
    await seeToasts({
      title: t("web.toast.lastTaskFinished", { id, card }),
      action: t("web.toast.view"),
    });
    expect(app.url()).toBe(webUrl(`/tasks/${id}`));
    await app.user.click(button(t("web.toast.view")));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/cards/${card}`)));
    expect(project.stateOf(card)).toBe("developing");
  });
});

/** 弹框里一组列出的每一行 */
const group = (name: string) =>
  within(inDialog().getByRole("group", { name }))
    .getAllByRole("listitem")
    .map((item) => item.textContent);

describe("what the dialogs show", () => {
  /** 完成、直接完成的弹框: 标着谁, 标题, 提醒框的颜色和里面的几句 */
  const FINISHES: {
    name: string;
    from: "verifying" | "doing";
    mark?: Pick<TaskAssignment, "assignee"> & Partial<TaskAssignment>;
    title: (id: string) => string;
    color: "gray" | "yellow";
    texts: () => string[];
  }[] = [
    {
      name: "verifying, no mark",
      from: "verifying",
      title: (id) => t("web.dialog.finish.title", { id }),
      color: "gray",
      texts: () => [t("web.dialog.finish.taskUnchecked")],
    },
    {
      name: "verifying, the checks failed",
      from: "verifying",
      mark: { assignee: "user", result: "failed" },
      title: (id) => t("web.dialog.finish.title", { id }),
      color: "gray",
      texts: () => [t("web.dialog.finish.taskCheckFailed")],
    },
    {
      name: "verifying, the checks passed",
      from: "verifying",
      mark: { assignee: "user", result: "passed" },
      title: (id) => t("web.dialog.finish.title", { id }),
      color: "gray",
      texts: () => [],
    },
    {
      name: "verifying, needs manual action",
      from: "verifying",
      mark: { assignee: "user" },
      title: (id) => t("web.dialog.finish.title", { id }),
      color: "gray",
      texts: () => [],
    },
    {
      name: "verifying, an agent may still work on it",
      from: "verifying",
      mark: { assignee: "agent" },
      title: (id) => t("web.dialog.finish.confirm", { id }),
      color: "yellow",
      texts: () => [t("web.dialog.working.verify", { who: t("common.assignee.agent") })],
    },
    {
      name: "doing, no mark",
      from: "doing",
      title: (id) => t("web.dialog.finish.direct", { id }),
      color: "gray",
      texts: () => [t("web.dialog.finish.notVerified")],
    },
    {
      name: "doing, a subagent may still work on it",
      from: "doing",
      mark: { assignee: "subagent" },
      title: (id) => t("web.dialog.finish.confirmDirect", { id }),
      color: "yellow",
      texts: () => {
        const who = t("common.assignee.subagent");
        const working = t("web.dialog.working.implement", { who });
        return [t("web.dialog.working.notVerified", { working })];
      },
    },
  ];

  /** 打开完成或直接完成的弹框, 读出每个提醒框的颜色和里面的几句 */
  const finishAlerts = async (id: string, { from, mark, title }: (typeof FINISHES)[number]) => {
    if (mark) project.assign(id, mark);
    const app = await openTask(id);
    await clickStep(app, from === "doing" ? t("web.step.finishDirectly") : t("web.step.finish"));
    await screen.findByRole("dialog", { name: title(id) });
    const alerts = inDialog()
      .queryAllByRole("alert")
      .map((alert) => ({
        color: alert.classList.contains("bg-warning-muted") ? "yellow" : "gray",
        texts: [...alert.querySelectorAll("p")].map((line) => line.textContent),
      }));
    return { app, alerts };
  };

  it.each(FINISHES)("finish: $name, without implementation.md", async (each) => {
    const id = taskIn(each.from);
    rmSync(taskPaths(project.root, card, id).implementation);
    const { app, alerts } = await finishAlerts(id, each);
    expect(alerts).toEqual([
      { color: each.color, texts: [...each.texts(), t("web.dialog.finish.noImplementation")] },
    ]);
    await app.user.type(conclusion(), "照样完成");
    const submit = each.color === "yellow" ? "web.dialog.finish.force" : "web.dialog.finish.submit";
    await app.user.click(button(t(submit)));
    await waitFor(() => expect(stateOf(id)).toBe("done"));
    expect(project.historyOf("task", id)).toEqual([`${each.from} → done: 照样完成`]);
  });

  it.each(FINISHES)("finish: $name, with implementation.md", async (each) => {
    const { alerts } = await finishAlerts(taskIn(each.from), each);
    const texts = each.texts();
    expect(alerts).toEqual(texts.length > 0 ? [{ color: each.color, texts }] : []);
  });

  it("drop: lists what still depends on it, and asks to withdraw the code", async () => {
    const id = taskIn("doing");
    const open = taskIn("todo", "接着做");
    const ended = taskIn("done", "早做完了");
    for (const each of [open, ended]) blockTask(project.ctx, each, id);
    const app = await openTask(id);
    await clickStep(app, t("web.step.drop"));
    await screen.findByRole("dialog");
    expect(group(t("web.dialog.drop.taskDependents"))).toEqual([
      `${open}接着做${taskStateName("todo")}`,
    ]);
    expect(inDialog().queryByText(t("web.dialog.codeUntouched"))).not.toBeNull();
    expect(reason().getAttribute("placeholder")).toBe(t("web.dialog.codeReasonHint"));
  });

  it("revert: lists only what has already started, and asks to stop the agent first", async () => {
    const id = taskIn("verifying");
    const started = taskIn("doing", "已经开工");
    const waiting = taskIn("todo", "还没开工");
    for (const each of [started, waiting]) blockTask(project.ctx, each, id);
    project.assign(id, { assignee: "agent" });
    const app = await openTask(id);
    await clickStep(app, t("web.step.revert"));
    await screen.findByRole("dialog", { name: t("web.dialog.revert.confirm", { id }) });
    expect(group(t("web.dialog.revert.dependents"))).toEqual([
      `${started}已经开工${taskStateName("doing")}`,
    ]);
    const working = t("web.dialog.working.verify", { who: t("common.assignee.agent") });
    expect(inDialog().queryByText(t("web.dialog.working.stopFirst", { working }))).not.toBeNull();
    expect(inDialog().queryByText(t("web.dialog.codeUntouched"))).not.toBeNull();
    await app.user.type(reason(), "重做");
    await app.user.click(button(t("web.dialog.revert.force")));
    await waitFor(() => expect(stateOf(id)).toBe("todo"));
  });
});

describe("removing a task", () => {
  const openRemove = async () => {
    const id = taskIn("todo");
    const later = project.card("pool", { title: "下一步" });
    blockCard(project.ctx, later, id);
    const app = await openTask(id);
    await clickStep(app, t("web.step.remove"));
    await screen.findByRole("dialog", { name: t("web.dialog.remove.title", { name: id }) });
    return { app, id, later };
  };
  const confirm = () => inDialog().getByRole("button", { name: t("web.dialog.remove.submit") });

  it("lists what depends on it, then removes it and its folder and goes to the card", async () => {
    const { app, id, later } = await openRemove();
    expect(group(t("web.dialog.drop.taskDependents"))).toEqual([
      `${later}下一步${cardStateName("pool")}`,
    ]);
    expect(inDialog().queryByText(t("web.dialog.remove.taskHint"))).not.toBeNull();
    await app.user.click(confirm());
    await waitFor(() => expect(app.url()).toBe(webUrl(`/cards/${card}`)));
    await seeToasts({ title: t("web.toast.removed", { id }) });
    expect(project.db.prepare("SELECT 1 FROM tasks WHERE id = ?").get(id)).toBeUndefined();
    expect(existsSync(taskPaths(project.root, card, id).dir)).toBe(false);
  });

  it("keeps the dialog and the task when it can no longer connect", async () => {
    const { app, id } = await openRemove();
    app.disconnect();
    await app.user.click(confirm());
    await seeToasts(disconnected());
    expect(screen.queryByRole("dialog")).not.toBeNull();
    expect(stateOf(id)).toBe("todo");
  });

  it("says it is not found when it was already removed elsewhere", async () => {
    const { app, id } = await openRemove();
    project.db.prepare("DELETE FROM tasks WHERE id = ?").run(id);
    await app.user.click(confirm());
    await seeToasts(notDone(t("web.error.notFound", { id })));
    await seeNoDialog();
  });
});
