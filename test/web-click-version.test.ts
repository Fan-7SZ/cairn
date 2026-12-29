import "./utils/dom.ts";
import { existsSync } from "node:fs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { type VersionType, versionTypeName } from "../src/domain/version.ts";
import {
  addVersionGate,
  assignVersion,
  changeVersionCriteria,
  checkVersionGate,
  commitRelease,
  getVersion,
  listVersionGates,
  prepareRelease,
  removeVersionGate,
  setVersion,
  unverifyVersion,
  verifyVersion,
  versionDetail,
} from "../src/services/versions.ts";
import { queryCardsByVersion } from "../src/store/db/versions.ts";
import { versionPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { versionStateName } from "../src/web/app/components/state-badge.tsx";
import {
  clickStep,
  closeWeb,
  disconnected,
  inSection,
  notDone,
  openWeb,
  optional,
  rowsOf,
  seeLatest,
  seeNoDialog,
  seeToasts,
  toasts,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 在版本页上点: 确认、撤掉、发布、合并、删除, 改类型、构建号、检查点; 点了以后库里变成什么, 别处改过时怎么说

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const openVersion = (id: string) => openWeb(webUrl(`/versions/${id}`));
const button = (name: string) => screen.getByRole("button", { name });
const inDialog = () => within(screen.getByRole("dialog"));
const choose = (name: string) => inDialog().getByRole("button", { name });
const dialog = (name: string) => screen.findByRole("dialog", { name });
const stateOf = (id: string) => {
  const { verified_at, released_at } = getVersion(project.ctx, id);
  if (released_at !== null) return "released";
  return verified_at === null ? "open" : "verified";
};

/** 建一个卡片都结束了的版本, 能核对、能确认 */
function endedVersion(type: VersionType = "y", gates: string[] = []): string {
  const version = project.version(type, "登录好用", gates);
  project.card("done", { version });
  return version;
}

/** 建一个已经确认的版本, 能发布 */
function verifiedVersion(gates: string[] = []): string {
  const version = endedVersion("y", gates);
  verifyVersion(project.ctx, version);
  return version;
}

const addCriteria = (id: string, text = "都能登录") =>
  changeVersionCriteria(project.ctx, id, { kind: "add", text });

describe("verifying a version", () => {
  it("runs at once when nobody marked it as failed", async () => {
    const id = endedVersion();
    const app = await openVersion(id);
    await clickStep(app, t("web.step.verifyVersion"));
    await seeToasts({ title: t("web.toast.verified", { id }) });
    expect(stateOf(id)).toBe("verified");
    expect(button(t("web.step.release"))).not.toBeNull();
  });

  it("does not run when the criteria were changed elsewhere, and says so", async () => {
    const id = endedVersion();
    const app = await openVersion(id);
    addCriteria(id);
    await clickStep(app, t("web.step.verifyVersion"));
    await seeToasts(notDone(t("web.toast.changed")));
    expect(stateOf(id)).toBe("open");
    // 页面已经换成最新的, 再点一次就行
    await clickStep(app, t("web.step.verifyVersion"));
    await waitFor(() => expect(stateOf(id)).toBe("verified"));
  });

  it("says the state changed when someone started checking it", async () => {
    const id = endedVersion();
    const app = await openVersion(id);
    setMark(id, "agent");
    await clickStep(app, t("web.step.verifyVersion"));
    await seeToasts(notDone(t("web.toast.stateChanged")));
    expect(stateOf(id)).toBe("open");
  });

  it("says why when a card was reopened elsewhere", async () => {
    const id = endedVersion();
    const app = await openVersion(id);
    project.setCard("C1", "developing", id);
    await clickStep(app, t("web.step.verifyVersion"));
    await seeToasts(notDone(t("web.gap.openCards", { count: 1 })));
    expect(stateOf(id)).toBe("open");
    expect(button(t("web.step.verifyVersion"))).toHaveProperty("disabled", true);
  });

  it("asks first when the checks failed", async () => {
    const id = endedVersion();
    setMark(id, "user", "failed");
    const app = await openVersion(id);
    await clickStep(app, t("web.step.verifyVersion"));
    await dialog(t("web.dialog.verifyVersion.title", { id }));
    expect(inDialog().queryByText(t("web.dialog.verifyVersion.checkFailed"))).not.toBeNull();
    expect(stateOf(id)).toBe("open");
    await app.user.click(choose(t("web.dialog.verifyVersion.force")));
    await seeToasts({ title: t("web.toast.verified", { id }) });
    await seeNoDialog();
    expect(stateOf(id)).toBe("verified");
  });

  it("asks first while an agent is checking, and again when things changed", async () => {
    const id = endedVersion();
    setMark(id, "agent");
    const app = await openVersion(id);
    await clickStep(app, t("web.step.verifyVersion"));
    await dialog(t("web.dialog.verifyVersion.title", { id }));
    const who = t("common.assignee.agent");
    expect(inDialog().queryByText(t("web.dialog.working.check", { who }))).not.toBeNull();
    addCriteria(id);
    await app.user.click(choose(t("web.dialog.verifyVersion.force")));
    await inDialog().findByText(t("web.text.changed"));
    // 核对完了: 变的是状态, 也不用再提醒 agent 还在核
    setMark(id, "user", "passed");
    await app.user.click(choose(t("web.dialog.verifyVersion.force")));
    await inDialog().findByText(t("web.dialog.stateChanged"));
    expect(inDialog().queryByText(t("web.dialog.working.check", { who }))).toBeNull();
    expect(stateOf(id)).toBe("open");
    await app.user.click(choose(t("web.step.verifyVersion")));
    await seeNoDialog();
    expect(stateOf(id)).toBe("verified");
  });

  it("closes the dialog and says the state when it was verified elsewhere", async () => {
    const id = endedVersion();
    setMark(id, "agent");
    const app = await openVersion(id);
    await clickStep(app, t("web.step.verifyVersion"));
    await dialog(t("web.dialog.verifyVersion.title", { id }));
    verifyVersion(project.ctx, id);
    await app.user.click(choose(t("web.dialog.verifyVersion.force")));
    await seeToasts(notDone(t("web.toast.now", { id, state: versionStateName("verified") })));
    await seeNoDialog();
  });
});

/** 标上谁在核、核得怎么样 */
function setMark(
  id: string,
  assignee: "user" | "agent",
  result: "passed" | "failed" | null = null,
) {
  project.db
    .prepare("UPDATE versions SET assignee = ?, check_result = ? WHERE id = ?")
    .run(assignee, result, id);
}

describe("unverifying a version", () => {
  it("runs at once", async () => {
    const id = verifiedVersion();
    const app = await openVersion(id);
    await clickStep(app, t("web.step.unverifyVersion"));
    await seeToasts({ title: t("web.toast.unverified", { id }) });
    expect(stateOf(id)).toBe("open");
  });

  it("asks first while an agent is checking", async () => {
    const id = verifiedVersion();
    setMark(id, "agent");
    const app = await openVersion(id);
    await clickStep(app, t("web.step.unverifyVersion"));
    await dialog(t("web.dialog.unverifyVersion.title", { id }));
    const who = t("common.assignee.agent");
    expect(inDialog().queryByText(t("web.dialog.working.check", { who }))).not.toBeNull();
    await app.user.click(choose(t("web.dialog.cancel")));
    await seeNoDialog();
    expect(stateOf(id)).toBe("verified");
    await clickStep(app, t("web.step.unverifyVersion"));
    await dialog(t("web.dialog.unverifyVersion.title", { id }));
    await app.user.click(choose(t("web.dialog.unverifyVersion.force")));
    await seeToasts({ title: t("web.toast.unverified", { id }) });
    expect(stateOf(id)).toBe("open");
  });

  it("says the state when it was released elsewhere", async () => {
    const id = verifiedVersion();
    const app = await openVersion(id);
    project.db
      .prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-25' WHERE id = ?")
      .run(id);
    await clickStep(app, t("web.step.unverifyVersion"));
    await seeToasts(notDone(t("web.toast.now", { id, state: versionStateName("released") })));
  });
});

describe("releasing a version", () => {
  const build = () => inDialog().getByRole("textbox", { name: optional(t("web.property.build")) });
  const tag = () => inDialog().getByRole("textbox", { name: optional(t("web.property.gitTag")) });
  const notes = () => inDialog().getByRole("textbox", { name: t("web.section.releaseNotes") });
  const start = () => inDialog().getByRole("textbox", { name: t("web.property.versionNumber") });
  const next = () => choose(t("web.dialog.startNumber.submit"));
  const releaseDialog = (id: string) => dialog(t("web.dialog.release.title", { id }));
  /** 点「发布」, 停在起始版本号 */
  const openStart = async (id: string) => {
    const app = await openVersion(id);
    await clickStep(app, t("web.step.release"));
    await dialog(t("web.dialog.startNumber.title"));
    return app;
  };
  /** 第一次发布: 起始版本号用填好的, 停在发布弹框 */
  const openRelease = async (id: string) => {
    const app = await openStart(id);
    await app.user.click(next());
    await releaseDialog(id);
    return app;
  };
  const recordOf = (id: string) => {
    const { row, notes, build, tag } = versionDetail(project.ctx, id);
    return { number: row.number, notes, build, tag };
  };
  /** 弹框里版本号这一行 */
  const shownNumber = () => inDialog().getAllByRole("definition")[0]?.textContent;

  it("asks for the starting number first, filled with the one it would get; cancelling changes nothing", async () => {
    const id = verifiedVersion();
    const app = await openStart(id);
    expect(start()).toHaveProperty("value", "0.1.0");
    expect(inDialog().getAllByRole("textbox")).toHaveLength(1);
    await app.user.clear(start());
    await app.user.type(start(), "1.2.0");
    await app.user.click(choose(t("web.dialog.cancel")));
    await seeNoDialog();
    expect(stateOf(id)).toBe("verified");
    // 再打开时又是算出来的号
    await clickStep(app, t("web.step.release"));
    await dialog(t("web.dialog.startNumber.title"));
    expect(start()).toHaveProperty("value", "0.1.0");
  });

  it("does not go on until the starting number is X.Y.Z", async () => {
    const app = await openStart(verifiedVersion());
    const format = () => inDialog().queryByText(t("web.dialog.startNumber.format"));
    for (const wrong of ["1.2", "v1.2.0", "1.2.0-beta.1", ""]) {
      await app.user.clear(start());
      if (wrong !== "") await app.user.type(start(), wrong);
      expect([wrong, format() !== null]).toEqual([wrong, true]);
      expect(start().getAttribute("aria-invalid")).toBe("true");
      expect(next()).toHaveProperty("disabled", true);
    }
    await app.user.type(start(), "1.2.0");
    expect(format()).toBeNull();
    expect(start().getAttribute("aria-invalid")).toBeNull();
    expect(next()).toHaveProperty("disabled", false);
  });

  it("takes a starting number with spaces around it, and leaves them out", async () => {
    const id = verifiedVersion();
    const app = await openStart(id);
    await app.user.clear(start());
    await app.user.type(start(), "  1.2.0 ");
    expect(start()).toHaveProperty("value", "  1.2.0 ");
    expect(start().getAttribute("aria-invalid")).toBeNull();
    await app.user.click(next());
    await releaseDialog(id);
    expect(shownNumber()).toBe("1.2.0");
    await app.user.type(notes(), "能登录了");
    await app.user.click(choose(t("web.step.release")));
    await waitFor(() => expect(recordOf(id).number).toBe("1.2.0"));
    await seeLatest(app);
  });

  it("releases the first version under the number entered; the next one goes on from it without asking", async () => {
    const [first, second] = [verifiedVersion(), verifiedVersion()];
    const app = await openStart(first);
    await app.user.clear(start());
    await app.user.type(start(), "1.2.0{Enter}");
    await releaseDialog(first);
    expect(shownNumber()).toBe("1.2.0");
    expect(document.activeElement).toBe(notes());
    await app.user.type(notes(), "能登录了");
    await app.user.click(choose(t("web.step.release")));
    await seeToasts({ title: t("web.toast.released", { id: first, number: "1.2.0" }) });
    await seeNoDialog();
    await seeLatest(app);
    expect(recordOf(first).number).toBe("1.2.0");

    app.goTo(webUrl(`/versions/${second}`));
    await screen.findByRole("heading", { name: second });
    await clickStep(app, t("web.step.release"));
    await releaseDialog(second);
    expect(shownNumber()).toBe(`1.3.0${t("web.dialog.release.previous", { number: "1.2.0" })}`);
    await app.user.type(notes(), "能退出了");
    await app.user.click(choose(t("web.step.release")));
    await waitFor(() => expect(recordOf(second).number).toBe("1.3.0"));
    await seeLatest(app);
  });

  it("drops the starting number when another version was released meanwhile", async () => {
    const [id, other] = [verifiedVersion(), verifiedVersion()];
    const app = await openStart(id);
    await app.user.clear(start());
    await app.user.type(start(), "1.2.0");
    await app.user.click(next());
    await releaseDialog(id);
    await app.user.type(notes(), "能登录了");
    commitRelease(project.ctx, prepareRelease(project.ctx, other), { message: "先发的" });
    await app.user.click(choose(t("web.step.release")));
    await inDialog().findByText(t("web.text.changed"));
    expect(shownNumber()).toBe(`0.2.0${t("web.dialog.release.previous", { number: "0.1.0" })}`);
    expect(notes()).toHaveProperty("value", "能登录了");
    await app.user.click(choose(t("web.step.release")));
    await waitFor(() => expect(recordOf(id).number).toBe("0.2.0"));
    await seeLatest(app);
  });

  it("drops it as well when that release left the number as it was", async () => {
    const id = verifiedVersion();
    const patch = project.version("z", "修登录");
    verifyVersion(project.ctx, patch);
    const app = await openStart(id);
    await app.user.clear(start());
    await app.user.type(start(), "1.2.0");
    await app.user.click(next());
    await releaseDialog(id);
    await app.user.type(notes(), "能登录了");
    await app.user.type(build(), "128");
    commitRelease(project.ctx, prepareRelease(project.ctx, patch), { message: "先发的" });
    await app.user.click(choose(t("web.step.release")));
    await inDialog().findByText(t("web.text.changed"));
    expect(recordOf(id).number).toBeNull();
    expect(shownNumber()).toBe(`0.1.0${t("web.dialog.release.previous", { number: "0.0.1" })}`);
    expect(notes()).toHaveProperty("value", "能登录了");
    expect(build()).toHaveProperty("value", "128");
    await app.user.click(choose(t("web.step.release")));
    await seeNoDialog();
    await seeLatest(app);
    expect(recordOf(id)).toMatchObject({ number: "0.1.0", notes: "能登录了", build: "128" });
  });

  it("follows the type when the starting number was left as it was", async () => {
    const id = verifiedVersion();
    const app = await openRelease(id);
    await app.user.type(notes(), "能登录了");
    setVersion(project.ctx, id, { type: "x" });
    await app.user.click(choose(t("web.step.release")));
    await inDialog().findByText(t("web.text.changed"));
    expect(shownNumber()).toBe("1.0.0");
    await app.user.click(choose(t("web.step.release")));
    await waitFor(() => expect(recordOf(id).number).toBe("1.0.0"));
    await seeLatest(app);
  });

  it("needs the release notes, then shows them on the page as written, with no way to edit them", async () => {
    const id = verifiedVersion();
    const app = await openRelease(id);
    expect(choose(t("web.step.release"))).toHaveProperty("disabled", true);
    await app.user.type(notes(), "  {Enter} ");
    expect(choose(t("web.step.release"))).toHaveProperty("disabled", true);
    await app.user.clear(notes());
    await app.user.type(notes(), "能登录了{Enter}{Enter}已知问题: 不能退出");
    await app.user.click(choose(t("web.step.release")));
    await seeNoDialog();
    await seeLatest(app);
    const text = "能登录了\n\n已知问题: 不能退出";
    expect(recordOf(id).notes).toBe(text);
    const shown = inSection(t("web.section.releaseNotes"));
    expect(shown.getByText(/能登录了/).textContent).toBe(text);
    expect(shown.queryAllByRole("button")).toEqual([]);
    expect(screen.getAllByRole("heading", { level: 2 })[0]?.textContent).toBe(
      t("web.section.releaseNotes"),
    );
  });

  it("shows what will be released, then records the build and the tag", async () => {
    const id = verifiedVersion();
    project.card("dropped", { version: id });
    const app = await openRelease(id);
    const text = screen.getByRole("dialog").textContent ?? "";
    expect(text).toContain("0.1.0");
    expect(text).toContain(t("web.dialog.release.cards", { total: 2, done: 1, dropped: 1 }));
    expect(text).toContain(t("web.dialog.release.hint"));
    await app.user.type(notes(), "能登录了");
    await app.user.type(build(), "128");
    await app.user.type(tag(), "v0.1.0");
    await app.user.click(choose(t("web.step.release")));
    await seeToasts({ title: t("web.toast.released", { id, number: "0.1.0" }) });
    await seeNoDialog();
    expect(stateOf(id)).toBe("released");
    expect(recordOf(id)).toEqual({
      number: "0.1.0",
      notes: "能登录了",
      build: "128",
      tag: "v0.1.0",
    });
    expect(app.url()).toBe(webUrl(`/versions/${id}`));
  });

  it("lists the unchecked checkpoints and checks them on release", async () => {
    const id = verifiedVersion(["手工回归", "写说明"]);
    checkVersionGate(project.ctx, id, 1, true);
    const app = await openRelease(id);
    expect(inDialog().queryByText(t("web.dialog.release.unchecked", { count: 1 }))).not.toBeNull();
    const listed = inDialog().getAllByRole("listitem");
    expect(listed.map((item) => item.textContent)).toEqual(["写说明"]);
    await app.user.type(notes(), "能登录了");
    await app.user.click(choose(t("web.dialog.release.force")));
    await waitFor(() => expect(stateOf(id)).toBe("released"));
    expect(listVersionGates(project.ctx, id).gates).toEqual([
      { item: "手工回归", check: true },
      { item: "写说明", check: true },
    ]);
  });

  it("starts with the recorded build, and follows it until it is edited here", async () => {
    const id = verifiedVersion();
    setVersion(project.ctx, id, { build: "100", tag: "v1" });
    const app = await openRelease(id);
    expect(build()).toHaveProperty("value", "100");
    await app.user.type(notes(), "能登录了");
    await app.user.type(tag(), "-我改的");
    setVersion(project.ctx, id, { build: "101", tag: "v2" });
    await app.user.click(choose(t("web.step.release")));
    await inDialog().findByText(t("web.text.changed"));
    expect(build()).toHaveProperty("value", "101");
    expect(tag()).toHaveProperty("value", "v1-我改的");
    expect(stateOf(id)).toBe("verified");
    await app.user.click(choose(t("web.step.release")));
    await waitFor(() =>
      expect(recordOf(id)).toEqual({
        number: "0.1.0",
        notes: "能登录了",
        build: "101",
        tag: "v1-我改的",
      }),
    );
  });

  it("closes and says the state when it was unverified elsewhere", async () => {
    const id = verifiedVersion();
    const app = await openRelease(id);
    await app.user.type(notes(), "能登录了");
    unverifyVersion(project.ctx, id);
    await app.user.click(choose(t("web.step.release")));
    await seeToasts(notDone(t("web.toast.now", { id, state: versionStateName("open") })));
    await seeNoDialog();
    expect(stateOf(id)).toBe("open");
  });

  it("asks whether to go on while an agent is checking", async () => {
    const id = verifiedVersion();
    setMark(id, "agent");
    await openRelease(id);
    const who = t("common.assignee.agent");
    expect(inDialog().queryByText(t("web.dialog.working.check", { who }))).not.toBeNull();
    expect(choose(t("web.dialog.release.force"))).not.toBeNull();
  });
});

describe("merging a version", () => {
  const radio = (id: string) => inDialog().getByRole("radio", { name: new RegExp(`^${id}`) });
  const openMerge = async (id: string) => {
    const app = await openVersion(id);
    await clickStep(app, t("web.step.merge"));
    await dialog(t("web.dialog.merge.title", { id }));
    return app;
  };

  it("moves the cards into the chosen version and goes there", async () => {
    const from = endedVersion();
    const into = project.version("x", "大改");
    const app = await openMerge(from);
    expect(choose(t("web.dialog.merge.submit"))).toHaveProperty("disabled", true);
    await app.user.click(radio(into));
    expect(inDialog().queryByText(t("web.dialog.merge.hint", { id: from, into }))).not.toBeNull();
    expect(inDialog().queryByText(t("web.dialog.merge.recheck", { into }))).toBeNull();
    await app.user.click(choose(t("web.dialog.merge.submit")));
    await waitFor(() => expect(app.url()).toBe(webUrl(`/versions/${into}`)));
    await seeToasts({ title: t("web.toast.merged", { id: from, into }) });
    expect(queryCardsByVersion(project.db, into).map(({ id }) => id)).toEqual(["C1"]);
    expect(existsSync(versionPaths(project.root, from).dir)).toBe(false);
  });

  it("says that the target has to be checked again when it has a check result", async () => {
    const from = endedVersion();
    const into = endedVersion();
    assignVersion(project.ctx, into, { assignee: "user", result: "failed" });
    const app = await openMerge(from);
    const recheck = t("web.dialog.merge.recheck", { into });
    expect(inDialog().queryByText(recheck)).toBeNull();
    await app.user.click(radio(into));
    expect(inDialog().queryByText(recheck)).not.toBeNull();
  });

  it("cannot pick a patch version when there is a story, or a verified one", async () => {
    const patch = project.version("z", "修一下");
    const verified = verifiedVersion();
    const from = endedVersion();
    const app = await openMerge(from);
    expect(radio(patch).getAttribute("aria-description")).toBe(
      t("web.dialog.pick.storyNotInPatch"),
    );
    expect(radio(verified).getAttribute("aria-description")).toBe(t("web.dialog.pick.verified"));
    await app.user.click(radio(patch));
    expect(choose(t("web.dialog.merge.submit"))).toHaveProperty("disabled", true);
  });

  it("keeps the choice and says why when the target was verified elsewhere", async () => {
    const from = endedVersion();
    const into = verifiedVersion();
    unverifyVersion(project.ctx, into);
    const app = await openMerge(from);
    await app.user.click(radio(into));
    verifyVersion(project.ctx, into);
    await app.user.click(choose(t("web.dialog.merge.submit")));
    await inDialog().findByRole("alert");
    expect(radio(into).getAttribute("aria-checked")).toBe("true");
    expect(app.url()).toBe(webUrl(`/versions/${from}`));
    expect(stateOf(from)).toBe("open");
  });

  it("cannot be done without another open version", async () => {
    const app = await openVersion(endedVersion());
    await app.user.click(button(t("web.list.more")));
    const item = await screen.findByRole("menuitem", { name: new RegExp(t("web.step.merge")) });
    expect(item.getAttribute("aria-disabled")).toBe("true");
    expect(item.textContent).toContain(t("web.gap.noOtherVersions"));
  });
});

describe("removing a version", () => {
  const openRemove = async (id: string) => {
    const app = await openVersion(id);
    await clickStep(app, t("web.step.remove"));
    await dialog(t("web.dialog.removeVersion.title", { id }));
    return app;
  };

  it("removes it with its folder and goes to the project page", async () => {
    const id = project.version();
    const app = await openRemove(id);
    expect(inDialog().queryByText(t("web.dialog.removeVersion.hint"))).not.toBeNull();
    await app.user.click(choose(t("web.step.remove")));
    await waitFor(() => expect(app.url()).toBe(webUrl("/project")));
    await seeToasts({ title: t("web.toast.removed", { id }) });
    expect(existsSync(versionPaths(project.root, id).dir)).toBe(false);
  });

  it("closes and says why when a card was picked into it elsewhere", async () => {
    const id = project.version();
    const app = await openRemove(id);
    project.card("discussing", { version: id });
    await app.user.click(choose(t("web.step.remove")));
    await seeToasts(notDone(t("web.gap.versionHasCards")));
    await seeNoDialog();
    expect(stateOf(id)).toBe("open");
  });

  it("asks again when the goal was changed elsewhere", async () => {
    const id = project.version();
    const app = await openRemove(id);
    setVersion(project.ctx, id, { goal: "换个目标" });
    await app.user.click(choose(t("web.step.remove")));
    await inDialog().findByText(t("web.text.changed"));
    expect(stateOf(id)).toBe("open");
  });
});

describe("a version without cards", () => {
  const pickCards = () => screen.queryByRole("link", { name: t("web.version.pickCards") });

  it("goes to the cards that are ready, and back", async () => {
    const id = project.version();
    project.card("ready", { title: "能挑的" });
    project.card("pool", { title: "还没梳理的" });
    const app = await openVersion(id);
    await app.user.click(pickCards() as HTMLElement);
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool?state=ready")));
    await screen.findByRole("link", { name: "能挑的" });
    expect(screen.queryByRole("link", { name: "还没梳理的" })).toBeNull();
    app.goTo(-1);
    await waitFor(() => expect(app.url()).toBe(webUrl(`/versions/${id}`)));
  });

  it("has no such link with cards in it, verified or released", async () => {
    await openVersion(endedVersion());
    expect(pickCards()).toBeNull();
    closeWeb();
    const id = project.version();
    project.db.prepare("UPDATE versions SET verified_at = '2026-12-25' WHERE id = ?").run(id);
    await openVersion(id);
    expect(rowsOf(t("web.section.cards"))).toEqual([t("web.list.none")]);
    expect(pickCards()).toBeNull();
    closeWeb();
    project.db
      .prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-25' WHERE id = ?")
      .run(id);
    await openVersion(id);
    expect(rowsOf(t("web.section.cards"))).toEqual([t("web.list.none")]);
    expect(pickCards()).toBeNull();
  });
});

describe("the type of a version", () => {
  const openTypes = async (id: string) => {
    const app = await openVersion(id);
    await app.user.click(button(t("web.dialog.record.type")));
    await screen.findAllByRole("menuitemradio");
    return app;
  };
  const type = (each: VersionType) =>
    screen.getByRole("menuitemradio", { name: versionTypeName(each) });
  /** 等右侧的类型写成这一种 */
  const seeType = (each: VersionType) =>
    waitFor(() => {
      const term = screen
        .getAllByRole("term")
        .find((e) => e.textContent === t("web.property.type"));
      expect(term?.nextElementSibling?.textContent).toBe(versionTypeName(each));
    });

  it("changes as soon as another one is chosen", async () => {
    const id = project.version();
    const app = await openTypes(id);
    await app.user.click(type("x"));
    await seeType("x");
    await waitFor(() => expect(getVersion(project.ctx, id).type).toBe("x"));
    expect(toasts()).toEqual([]);
  });

  it("cannot become a patch while there is a story", async () => {
    await openTypes(endedVersion());
    expect(type("z").getAttribute("aria-disabled")).toBe("true");
    expect(type("x").getAttribute("aria-disabled")).toBeNull();
  });

  it("goes back to the latest and says so when it was changed elsewhere", async () => {
    const id = project.version();
    const app = await openTypes(id);
    setVersion(project.ctx, id, { type: "z" });
    await app.user.click(type("x"));
    await seeToasts(notDone(t("web.toast.changed")));
    await seeType("z");
    expect(getVersion(project.ctx, id).type).toBe("z");
  });

  it("cannot be changed after the release", async () => {
    const id = verifiedVersion();
    project.db
      .prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-25' WHERE id = ?")
      .run(id);
    await openVersion(id);
    expect(button(t("web.dialog.record.build"))).not.toBeNull();
    expect(screen.queryByRole("button", { name: t("web.dialog.record.type") })).toBeNull();
  });

  it("goes back to what it was when it cannot connect", async () => {
    const id = project.version();
    const app = await openTypes(id);
    app.disconnect();
    await app.user.click(type("x"));
    await seeToasts(disconnected());
    await seeType("y");
    expect(getVersion(project.ctx, id).type).toBe("y");
  });
});

describe("the build and the git tag", () => {
  const box = () =>
    screen.getByRole<HTMLInputElement>("textbox", { name: t("web.property.build") });
  const openBuild = async (id: string) => {
    const app = await openVersion(id);
    await app.user.click(button(t("web.dialog.record.build")));
    await screen.findByRole("dialog", { name: t("web.dialog.record.build") });
    return app;
  };
  const buildOf = (id: string) => versionDetail(project.ctx, id).build;

  it("saves what was entered, and clearing it takes it away", async () => {
    const id = project.version();
    const app = await openBuild(id);
    await app.user.type(box(), "128{Enter}");
    await seeNoDialog();
    expect(buildOf(id)).toBe("128");
    await app.user.click(button(t("web.dialog.record.build")));
    await screen.findByRole("dialog");
    expect(box().value).toBe("128");
    await app.user.clear(box());
    await app.user.click(choose(t("web.dialog.save")));
    await seeNoDialog();
    expect(buildOf(id)).toBeUndefined();
  });

  it("can still be changed after the release", async () => {
    const id = verifiedVersion();
    project.db
      .prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-25' WHERE id = ?")
      .run(id);
    const app = await openVersion(id);
    await app.user.click(button(t("web.dialog.record.gitTag")));
    await screen.findByRole("dialog", { name: t("web.dialog.record.gitTag") });
    await app.user.type(screen.getByRole("textbox"), "v0.1.0{Enter}");
    await seeNoDialog();
    expect(versionDetail(project.ctx, id).tag).toBe("v0.1.0");
  });

  it("asks again when it was changed elsewhere", async () => {
    const id = project.version();
    const app = await openBuild(id);
    await app.user.type(box(), "128");
    setVersion(project.ctx, id, { build: "99" });
    await app.user.click(choose(t("web.dialog.save")));
    await inDialog().findByText(t("web.text.overwrite"));
    expect(box().value).toBe("128");
    expect(buildOf(id)).toBe("99");
    await app.user.click(choose(t("web.dialog.save")));
    await seeNoDialog();
    expect(buildOf(id)).toBe("128");
  });

  it.each([
    { how: "Esc", leave: "{Escape}" },
    { how: "the cancel button", leave: undefined },
  ])("drops what was entered with $how", async ({ leave }) => {
    const id = project.version();
    const app = await openBuild(id);
    await app.user.type(box(), "128");
    if (leave) await app.user.keyboard(leave);
    else await app.user.click(choose(t("web.dialog.cancel")));
    await seeNoDialog();
    expect(buildOf(id)).toBeUndefined();
  });
});

describe("checkpoints", () => {
  const section = () => t("web.section.checkpoints");
  const box = (name: string) => screen.getByRole("checkbox", { name });
  const gates = (id: string) => listVersionGates(project.ctx, id).gates;

  it("checks several in a row, each on its own", async () => {
    const id = project.version("y", "登录好用", ["手工回归", "写说明"]);
    const app = await openVersion(id);
    await app.user.click(box("手工回归"));
    await app.user.click(box("写说明"));
    await waitFor(() => expect(gates(id).map(({ check }) => check)).toEqual([true, true]));
    expect(toasts()).toEqual([]);
  });

  it("can be unchecked again", async () => {
    const id = project.version("y", "登录好用", ["手工回归"]);
    checkVersionGate(project.ctx, id, 1, true);
    const app = await openVersion(id);
    expect(box("手工回归").getAttribute("aria-checked")).toBe("true");
    await app.user.click(box("手工回归"));
    await waitFor(() => expect(gates(id)).toEqual([{ item: "手工回归", check: false }]));
    expect(box("手工回归").getAttribute("aria-checked")).toBe("false");
  });

  it("only compares the one being checked", async () => {
    const id = project.version("y", "登录好用", ["手工回归", "写说明"]);
    const app = await openVersion(id);
    addVersionGate(project.ctx, id, "别处加的");
    checkVersionGate(project.ctx, id, 2, true);
    await app.user.click(box("手工回归"));
    await waitFor(() => expect(gates(id).map(({ check }) => check)).toEqual([true, true, false]));
    expect(toasts()).toEqual([]);
  });

  it("goes back and says so when that one was removed elsewhere", async () => {
    const id = project.version("y", "登录好用", ["手工回归"]);
    const app = await openVersion(id);
    removeVersionGate(project.ctx, id, 1);
    await app.user.click(box("手工回归"));
    await seeToasts(notDone(t("web.toast.changed")));
    expect(rowsOf(section())).toEqual([t("web.list.none")]);
  });

  it("adds, renames and removes them", async () => {
    const id = project.version();
    const app = await openVersion(id);
    const name = () => inDialog().getByRole("textbox", { name: t("web.dialog.checkpoint.name") });
    await app.user.click(inSection(section()).getByRole("button", { name: t("web.dialog.add") }));
    await dialog(t("web.dialog.checkpoint.add"));
    expect(choose(t("web.dialog.add"))).toHaveProperty("disabled", true);
    await app.user.type(name(), "手工回归{Enter}");
    await seeNoDialog();
    expect(gates(id)).toEqual([{ item: "手工回归", check: false }]);
    await app.user.click(box("手工回归"));
    await waitFor(() => expect(gates(id)).toEqual([{ item: "手工回归", check: true }]));
    // 页面还是旧的就去改, 会当成别处改过
    await seeLatest(app);
    const more = () => inSection(section()).getByRole("button", { name: t("web.list.more") });
    await app.user.click(more());
    await app.user.click(await screen.findByRole("menuitem", { name: t("web.list.edit") }));
    await dialog(t("web.dialog.checkpoint.edit"));
    await app.user.type(name(), "两遍{Enter}");
    await seeNoDialog();
    expect(gates(id).map(({ item }) => item)).toEqual(["手工回归两遍"]);
    await app.user.click(more());
    await app.user.click(await screen.findByRole("menuitem", { name: t("web.list.remove") }));
    const removal = await dialog(t("web.dialog.checkpoint.remove"));
    expect(removal.textContent).toContain("手工回归两遍");
    await app.user.click(choose(t("web.dialog.remove.submit")));
    await seeNoDialog();
    expect(gates(id)).toEqual([]);
  });
});
