import "./utils/dom.ts";
import { writeFileSync } from "node:fs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Assignment } from "../src/domain/assignee.ts";
import { cardStateName } from "../src/domain/card.ts";
import { taskStateName } from "../src/domain/task.ts";
import { type HistoryKind, listHistory } from "../src/store/db/history.ts";
import { taskPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import {
  clickStep,
  closeWeb,
  disconnected,
  notDone,
  openWeb,
  seeLatest,
  seeNoDialog,
  seeToasts,
  toasts,
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 在卡片、Task、版本页点核对的按钮: 开始核对的弹框、提交核对结果的菜单, 点了以后库里变成什么, 别处改过时怎么说

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const KINDS: HistoryKind[] = ["card", "task", "version"];
const PAGES = { card: "/cards/C1", task: "/tasks/T1", version: "/versions/V1" };
const IDS = { card: "C1", task: "T1", version: "V1" };
const COMMANDS = {
  card: "/cairn-verify C1",
  task: "/cairn-verify T1",
  version: "/cairn-version-check V1",
};
const TABLES = { card: "cards", task: "tasks", version: "versions" };

/** 造一个能核对的对象, 标上 assignment, 打开它的页面 */
async function openPage(
  kind: HistoryKind,
  assignment?: Assignment,
  worktree?: string,
): Promise<WebApp> {
  project.version();
  project.card(kind === "version" ? "done" : kind === "card" ? "validating" : "developing", {
    version: "V1",
  });
  const task = project.task("C1", kind === "task" ? "verifying" : "done");
  writeFileSync(taskPaths(project.root, "C1", task).implementation, "# 实施记录\n");
  if (assignment) mark(kind, assignment);
  if (worktree) project.db.prepare("UPDATE tasks SET worktree = ?").run(worktree);
  return openWeb(webUrl(PAGES[kind]));
}

/** 在别处标上谁在核, 不经过页面 */
function mark(kind: HistoryKind, { assignee, result }: Assignment) {
  project.db
    .prepare(`UPDATE ${TABLES[kind]} SET assignee = ?, check_result = ? WHERE id = ?`)
    .run(assignee, result, IDS[kind]);
}

/** 在别处把它挪走, 不再能核对; 返回页面该说的现状 */
function moveAway(kind: HistoryKind): string {
  switch (kind) {
    case "card":
      project.setCard("C1", "developing", "V1");
      return t("web.toast.now", { id: "C1", state: cardStateName("developing") });
    case "task":
      project.setTask("T1", "doing");
      return t("web.toast.now", { id: "T1", state: taskStateName("doing") });
    case "version":
      project.setCard("C1", "developing", "V1");
      return t("web.gap.openCards", { count: 1 });
  }
}

const markOf = (kind: HistoryKind) =>
  project.db
    .prepare(`SELECT assignee, check_result AS result FROM ${TABLES[kind]} WHERE id = ?`)
    .get(IDS[kind]);
const historyOf = (kind: HistoryKind) => listHistory(project.db, kind, IDS[kind]);
const start = () => screen.queryByRole("button", { name: t("web.step.startCheck") });
const submit = () => screen.queryByRole("button", { name: t("web.step.submitCheck") });
const inDialog = () => within(screen.getByRole("dialog"));

const agent: Assignment = { assignee: "agent", result: null };
const subagent: Assignment = { assignee: "subagent", result: null };
const user = (result: Assignment["result"]): Assignment => ({ assignee: "user", result });
const none = { assignee: null, result: null };

async function openStart(app: WebApp, kind: HistoryKind) {
  await clickStep(app, t("web.step.startCheck"));
  const name = t("web.dialog.startCheck.title", { id: IDS[kind] });
  await screen.findByRole("dialog", { name });
}

const startMyself = (app: WebApp) =>
  app.user.click(inDialog().getByRole("button", { name: t("web.dialog.startCheck.start") }));

async function choose(app: WebApp, name: string) {
  await clickStep(app, t("web.step.submitCheck"));
  await app.user.click(await screen.findByRole("menuitemradio", { name }));
}

describe.each(KINDS)("starting to check a %s", (kind) => {
  it("handing over to an agent copies the command and marks nothing", async () => {
    const app = await openPage(kind);
    await openStart(app, kind);
    expect(inDialog().getByText(COMMANDS[kind])).not.toBeNull();
    await app.user.click(inDialog().getByRole("button", { name: t("web.dialog.startCheck.copy") }));
    await seeToasts({ title: t("web.toast.commandCopied") });
    expect(await navigator.clipboard.readText()).toBe(COMMANDS[kind]);
    expect(markOf(kind)).toEqual(none);
    expect(historyOf(kind)).toEqual([]);
    await app.user.keyboard("{Escape}");
    await seeNoDialog();
    expect(start()).not.toBeNull();
  });

  it("follows the agent once it marks itself", async () => {
    const app = await openPage(kind);
    mark(kind, agent);
    app.show();
    await waitFor(() => expect(submit()).not.toBeNull());
    expect(start()).toBeNull();
  });

  it("checking it yourself marks it, closes the dialog and shows no toast", async () => {
    const app = await openPage(kind, user("failed"));
    await openStart(app, kind);
    await startMyself(app);
    await seeNoDialog();
    await waitFor(() => expect(submit()).not.toBeNull());
    expect(markOf(kind)).toEqual(user(null));
    expect(historyOf(kind)).toEqual([]);
    expect(toasts()).toEqual([]);
  });

  it("closes when clicked outside, there is nothing to lose", async () => {
    const app = await openPage(kind);
    await openStart(app, kind);
    await app.user.click(document.body);
    await seeNoDialog();
    expect(markOf(kind)).toEqual(none);
  });

  it("writes nothing and says why when it can no longer be checked", async () => {
    const app = await openPage(kind);
    await openStart(app, kind);
    const now = moveAway(kind);
    await startMyself(app);
    await seeToasts(notDone(now));
    await seeNoDialog();
    expect(markOf(kind)).toEqual(none);
  });

  it("stays open and asks again when someone else started meanwhile", async () => {
    const app = await openPage(kind);
    await openStart(app, kind);
    mark(kind, agent);
    await startMyself(app);
    await inDialog().findByText(t("web.dialog.stateChanged"));
    expect(markOf(kind)).toEqual(agent);
    await seeLatest(app);
    await startMyself(app);
    await seeNoDialog();
    expect(markOf(kind)).toEqual(user(null));
  });

  it("stays open when it cannot connect", async () => {
    const app = await openPage(kind);
    await openStart(app, kind);
    app.disconnect();
    await startMyself(app);
    await seeToasts(disconnected());
    expect(screen.queryByRole("dialog")).not.toBeNull();
    expect(markOf(kind)).toEqual(none);
  });
});

describe.each(KINDS)("submitting the check result of a %s", (kind) => {
  it("offers the three results a person can give, and the button follows the one chosen", async () => {
    const app = await openPage(kind, agent);
    await clickStep(app, t("web.step.submitCheck"));
    const items = await screen.findAllByRole("menuitemradio");
    expect(items.map((item) => [item.textContent, item.getAttribute("aria-checked")])).toEqual([
      [t("common.assignee.passed"), "false"],
      [t("common.assignee.failed"), "false"],
      [t("common.assignee.user"), "false"],
    ]);
    await app.user.click(items[2] as HTMLElement);
    await waitFor(() => expect(markOf(kind)).toEqual(user(null)));
    // 还没有结果, 照旧是提交
    await seeLatest(app);
    expect(submit()).not.toBeNull();
    await choose(app, t("common.assignee.passed"));
    await waitFor(() => expect(start()).not.toBeNull());
    expect(markOf(kind)).toEqual(user("passed"));
    expect(submit()).toBeNull();
    expect(toasts()).toEqual([]);
  });

  it("does not write over a mark made elsewhere, but asks to try again", async () => {
    const app = await openPage(kind, agent);
    mark(kind, subagent);
    await choose(app, t("common.assignee.failed"));
    await seeToasts(notDone(t("web.toast.stateChanged")));
    expect(markOf(kind)).toEqual(subagent);
    await seeLatest(app);
    await choose(app, t("common.assignee.failed"));
    await waitFor(() => expect(markOf(kind)).toEqual(user("failed")));
  });

  it("writes nothing and says why when it can no longer be checked", async () => {
    const app = await openPage(kind, agent);
    const now = moveAway(kind);
    await choose(app, t("common.assignee.passed"));
    await seeToasts(notDone(now));
    expect(markOf(kind)).toEqual(agent);
  });
});

it("keeps the worktree the agent wrote down, whichever button is used", async () => {
  const app = await openPage("task", agent, "/work/t1");
  const worktree = () => project.db.prepare("SELECT worktree FROM tasks").pluck().get();
  await choose(app, t("common.assignee.failed"));
  await waitFor(() => expect(markOf("task")).toEqual(user("failed")));
  expect(worktree()).toBe("/work/t1");
  await seeLatest(app);
  await openStart(app, "task");
  await startMyself(app);
  await waitFor(() => expect(markOf("task")).toEqual(user(null)));
  expect(worktree()).toBe("/work/t1");
});

it("cannot check a version while cards are open", async () => {
  project.version();
  project.card("developing", { version: "V1" });
  project.card("developing", { version: "V1" });
  await openWeb(webUrl(PAGES.version));
  expect(screen.queryByText(t("web.gap.openCards", { count: 2 }))).not.toBeNull();
  expect(start()).toHaveProperty("disabled", true);
  expect(screen.getByRole("button", { name: t("web.step.verifyVersion") })).toHaveProperty(
    "disabled",
    true,
  );
});
