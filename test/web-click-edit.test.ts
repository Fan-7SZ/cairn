import "./utils/dom.ts";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CardState } from "../src/domain/card.ts";
import {
  blockCard,
  changeCardAcceptance,
  changeCardMaterials,
  linkCard,
  listCardAcceptance,
  listCardMaterials,
  setCard,
} from "../src/services/cards.ts";
import { addEpic, attachCards } from "../src/services/epics.ts";
import { projectInfo } from "../src/services/project.ts";
import { relatedIds } from "../src/services/related.ts";
import { listTaskVerification } from "../src/services/tasks.ts";
import { listVersionCriteria } from "../src/services/versions.ts";
import { getRowById } from "../src/store/db/cards.ts";
import { cardPaths } from "../src/store/paths.ts";
import { readCard } from "../src/store/schemas/card.ts";
import { t } from "../src/utils/i18n.ts";
import {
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
  type WebApp,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 在网页上改内容: 标题和描述就地改, 资料、条目、分组、依赖在弹框里改; 存进去的是什么, 别处改过、不能改、连不上时填的还在不在

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const openCard = (id: string) => openWeb(webUrl(`/cards/${id}`));
const button = (name: string) => screen.getByRole("button", { name });
const inDialog = () => within(screen.getByRole("dialog"));
const save = () => t("web.dialog.save");
const cancel = () => t("web.dialog.cancel");
const add = () => t("web.dialog.add");
const field = (name: string) => inDialog().getByRole<HTMLInputElement>("textbox", { name });
const choose = (name: string) => inDialog().getByRole("button", { name });

/** 在别处删掉一张卡片 */
const removeRow = (id: string) => project.db.prepare("DELETE FROM cards WHERE id = ?").run(id);

/** 点一节里的「添加」, 等弹框出来 */
async function openAdd(app: WebApp, section: string, title: string, label: string = add()) {
  await app.user.click(inSection(section).getByRole("button", { name: label }));
  await screen.findByRole("dialog", { name: title });
}

/** 从一节里第几行的菜单点「编辑」或「移除」 */
async function pickInMenu(app: WebApp, section: string, index: number, item: string) {
  const menus = inSection(section).getAllByRole("button", { name: t("web.list.more") });
  await app.user.click(menus[index] as HTMLElement);
  await app.user.click(await screen.findByRole("menuitem", { name: item }));
  await screen.findByRole("dialog");
}

describe("editing the title in place", () => {
  let card: string;
  const title = () =>
    screen.getByRole<HTMLTextAreaElement>("textbox", { name: t("web.text.title") });
  const titleNow = () => readCard(cardPaths(project.root, card).json).title;
  const openTitle = async () => {
    const app = await openCard(card);
    await app.user.click(button("登录页改版"));
    expect(document.activeElement).toBe(title());
    return app;
  };

  beforeEach(() => {
    card = project.card("pool");
  });

  it("saves with Enter, closes the box and gives the focus back", async () => {
    const app = await openTitle();
    expect(title().value).toBe("登录页改版");
    await app.user.keyboard(" 第二版{Enter}");
    const saved = await screen.findByRole("button", { name: "登录页改版 第二版" });
    // 按钮先画出来, 焦点随后才移过去
    await waitFor(() => expect(document.activeElement).toBe(saved));
    expect(titleNow()).toBe("登录页改版 第二版");
    expect(toasts()).toEqual([]);
  });

  it("opens with the keyboard without typing the key into the box", async () => {
    const app = await openCard(card);
    button("登录页改版").focus();
    await app.user.keyboard("{Enter}");
    expect(title().value).toBe("登录页改版");
    await app.user.keyboard("{Escape}");
    button("登录页改版").focus();
    await app.user.keyboard(" ");
    expect(title().value).toBe("登录页改版");
  });

  it.each([
    { how: "Esc", leave: (app: WebApp) => app.user.keyboard("{Escape}") },
    { how: "the cancel button", leave: (app: WebApp) => app.user.click(button(cancel())) },
  ])("drops what was typed with $how", async ({ leave }) => {
    const app = await openTitle();
    await app.user.keyboard("写错了");
    await leave(app);
    expect(document.activeElement).toBe(button("登录页改版"));
    expect(titleNow()).toBe("登录页改版");
    // 再打开时是原来的
    await app.user.click(button("登录页改版"));
    expect(title().value).toBe("登录页改版");
  });

  it("cannot be saved empty", async () => {
    const app = await openTitle();
    await app.user.clear(title());
    await app.user.keyboard("  {Enter}");
    // 没有提交, 提交了会出不能存的原因
    await new Promise((done) => setTimeout(done, 200));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(toasts()).toEqual([]);
    expect(button(save())).toHaveProperty("disabled", true);
    expect(title().value).toBe("  ");
    expect(titleNow()).toBe("登录页改版");
  });

  it("leaves Enter and Esc to the input method while it is composing", async () => {
    await openTitle();
    for (const key of ["Enter", "Escape"]) {
      fireEvent.keyDown(title(), { key, isComposing: true });
      // Safari 上屏的那一下
      fireEvent.keyDown(title(), { key, keyCode: 229 });
    }
    expect(title().value).toBe("登录页改版");
  });

  it("turns pasted line breaks into spaces", async () => {
    const app = await openTitle();
    await app.user.clear(title());
    await app.user.paste("第一行\n  第二行");
    expect(title().value).toBe("第一行 第二行");
  });

  it("asks again when it was changed elsewhere, then overwrites it", async () => {
    const app = await openTitle();
    await app.user.keyboard(" 我改的");
    setCard(project.ctx, card, { title: "别处改的" });
    await app.user.click(button(save()));
    await screen.findByText(t("web.text.overwrite"));
    expect(title().value).toBe("登录页改版 我改的");
    expect(titleNow()).toBe("别处改的");
    await app.user.click(button(save()));
    await waitFor(() => expect(titleNow()).toBe("登录页改版 我改的"));
    await screen.findByRole("button", { name: "登录页改版 我改的" });
  });

  it("shows what was written elsewhere when canceled instead of overwriting", async () => {
    const app = await openTitle();
    await app.user.keyboard(" 我改的");
    setCard(project.ctx, card, { title: "别处改的" });
    await app.user.click(button(save()));
    await screen.findByText(t("web.text.overwrite"));
    await app.user.click(button(t("web.dialog.cancel")));
    await screen.findByRole("button", { name: "别处改的" });
    expect(titleNow()).toBe("别处改的");
  });

  it("keeps the box and says why when the card was finished elsewhere", async () => {
    const app = await openTitle();
    await app.user.keyboard(" 我改的");
    project.setCard(card, "done");
    await app.user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeNull());
    expect(title().value).toBe("登录页改版 我改的");
    expect(titleNow()).toBe("登录页改版");
    await app.user.keyboard("{Escape}");
    // 关掉以后就不能再改了
    expect(screen.queryByRole("button", { name: "登录页改版" })).toBeNull();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("登录页改版");
  });

  it("closes the box and says it is not found when the card was removed", async () => {
    const app = await openTitle();
    removeRow(card);
    await app.user.keyboard("{Enter}");
    await seeToasts(notDone(t("web.error.notFound", { id: card })));
  });

  it("keeps what was typed when it cannot connect", async () => {
    const app = await openTitle();
    await app.user.keyboard(" 我改的");
    app.disconnect();
    await app.user.keyboard("{Enter}");
    await seeToasts(disconnected());
    expect(title().value).toBe("登录页改版 我改的");
    app.connect();
    await app.user.keyboard("{Enter}");
    await waitFor(() => expect(titleNow()).toBe("登录页改版 我改的"));
  });

  it("asks again when the title was changed while another part of the page was saved", async () => {
    const app = await openTitle();
    await app.user.keyboard(" 我改的");
    setCard(project.ctx, card, { title: "别处改的" });
    // 加一条验收标准, 页面数据跟着换成最新的
    await openAdd(app, t("web.section.acceptance"), t("web.dialog.item.addAcceptance"));
    await app.user.type(field(t("web.dialog.item.text")), "能登录");
    await app.user.click(choose(add()));
    await seeNoDialog();
    await app.user.click(button(save()));
    await screen.findByText(t("web.text.overwrite"));
    expect(titleNow()).toBe("别处改的");
  });
});

describe("editing the description in place", () => {
  const box = () =>
    screen.getByRole<HTMLTextAreaElement>("textbox", { name: t("web.text.description") });

  it("writes several lines, and can be emptied again", async () => {
    const card = project.card("pool");
    const descriptionNow = () => readCard(cardPaths(project.root, card).json).description;
    const app = await openCard(card);
    await app.user.click(button(t("web.text.noDescription")));
    await app.user.keyboard("第一行{Enter}第二行");
    await app.user.click(button(save()));
    await waitFor(() => expect(descriptionNow()).toBe("第一行\n第二行"));
    await app.user.click(await screen.findByRole("button", { name: /第一行/ }));
    await app.user.clear(box());
    await app.user.click(button(save()));
    await screen.findByRole("button", { name: t("web.text.noDescription") });
    expect(descriptionNow() ?? "").toBe("");
  });

  it("cannot be emptied on the project page", async () => {
    const app = await openWeb(webUrl("/project"));
    await app.user.click(button("测试项目"));
    await app.user.clear(box());
    expect(button(save())).toHaveProperty("disabled", true);
    await app.user.type(box(), "卖东西的");
    await app.user.click(button(save()));
    await waitFor(() => expect(projectInfo(project.ctx).description).toBe("卖东西的"));
  });
});

describe("materials", () => {
  let card: string;
  const section = () => t("web.tree.materials");
  const source = () => field(t("web.dialog.material.source"));
  const materials = () => listCardMaterials(project.ctx, card).items;
  const addMaterial = (source: string, more: { description?: string; tag?: string } = {}) =>
    changeCardMaterials(project.ctx, card, { kind: "add", source, ...more });
  const changed = () => t("web.dialog.contentChanged");

  beforeEach(() => {
    card = project.card("pool");
  });

  it("adds one with everything filled in", async () => {
    const app = await openCard(card);
    await openAdd(app, section(), t("web.dialog.material.add"));
    await waitFor(() => expect(document.activeElement).toBe(source()));
    expect(choose(add())).toHaveProperty("disabled", true);
    await app.user.type(source(), "https://example.com/a");
    await app.user.type(field(optional(t("web.dialog.material.description"))), "第 5 节");
    await app.user.type(field(optional(t("web.dialog.tag"))), "原型{Enter}");
    await seeNoDialog();
    expect(materials()).toEqual([
      { source: "https://example.com/a", description: "第 5 节", tag: "原型" },
    ]);
    expect(rowsOf(section())).toEqual(["原型example.com第 5 节"]);
    // 再点添加是空的
    await openAdd(app, section(), t("web.dialog.material.add"));
    expect(source().value).toBe("");
  });

  it("edits one, and clearing a field takes it away", async () => {
    addMaterial("https://example.com/a", { description: "说明", tag: "原型" });
    addMaterial("https://example.org/b");
    const app = await openCard(card);
    await pickInMenu(app, section(), 0, t("web.list.edit"));
    expect(inDialog().queryByText(t("web.dialog.material.edit"))).not.toBeNull();
    expect(source().value).toBe("https://example.com/a");
    expect(field(optional(t("web.dialog.tag"))).value).toBe("原型");
    await app.user.clear(field(optional(t("web.dialog.material.description"))));
    await app.user.type(source(), "/c");
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(materials()).toEqual([
      { source: "https://example.com/a/c", tag: "原型" },
      { source: "https://example.org/b" },
    ]);
  });

  it("finds the edited one by its content when the list was reordered elsewhere", async () => {
    addMaterial("https://example.com/a");
    addMaterial("https://example.org/b");
    const app = await openCard(card);
    await pickInMenu(app, section(), 0, t("web.list.edit"));
    await app.user.type(source(), "/c");
    changeCardMaterials(project.ctx, card, { kind: "mv", no: "1", to: 2 });
    await app.user.click(choose(save()));
    await inDialog().findByText(changed());
    expect(source().value).toBe("https://example.com/a/c");
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(materials().map(({ source }) => source)).toEqual([
      "https://example.org/b",
      "https://example.com/a/c",
    ]);
  });

  it("asks before removing one, then removes only that one", async () => {
    addMaterial("https://example.com/a");
    addMaterial("https://example.org/b");
    const app = await openCard(card);
    await pickInMenu(app, section(), 1, t("web.list.remove"));
    const dialog = screen.getByRole("dialog", { name: t("web.dialog.material.remove") });
    expect(dialog.textContent).toContain("https://example.org/b");
    expect(dialog.textContent).toContain(t("web.dialog.material.removeHint"));
    await app.user.click(choose(t("web.dialog.remove.submit")));
    await seeNoDialog();
    expect(materials()).toEqual([{ source: "https://example.com/a" }]);
  });

  it("says so when the one being removed was already removed elsewhere", async () => {
    addMaterial("https://example.com/a");
    const app = await openCard(card);
    await pickInMenu(app, section(), 0, t("web.list.remove"));
    changeCardMaterials(project.ctx, card, { kind: "rm", no: "1" });
    await app.user.click(choose(t("web.dialog.remove.submit")));
    await seeToasts(notDone(t("web.toast.contentChanged")));
    await seeNoDialog();
    expect(rowsOf(section())).toEqual([t("web.list.none")]);
  });

  it("shows all of them again once one is added to a folded list", async () => {
    for (let no = 1; no <= 8; no++) addMaterial(`https://example.com/${no}`);
    const app = await openCard(card);
    // 收起时最后一行是「查看全部」
    expect(rowsOf(section())).toHaveLength(8);
    await app.user.click(inSection(section()).getByRole("button", { name: t("web.tree.showAll") }));
    expect(inSection(section()).getAllByRole("link")).toHaveLength(8);
    await app.user.click(
      inSection(section()).getByRole("button", { name: t("web.list.collapse") }),
    );
    expect(inSection(section()).getAllByRole("link")).toHaveLength(7);
    await openAdd(app, section(), t("web.dialog.material.add"));
    await app.user.type(source(), "https://example.com/9{Enter}");
    await seeNoDialog();
    expect(inSection(section()).getAllByRole("link")).toHaveLength(9);
  });

  it("can only be added to once the card is done", async () => {
    addMaterial("https://example.com/a");
    project.setCard(card, "done");
    const app = await openCard(card);
    expect(inSection(section()).queryByRole("button", { name: t("web.list.more") })).toBeNull();
    await openAdd(app, section(), t("web.dialog.material.add"));
    await app.user.type(source(), "https://example.org/b{Enter}");
    await seeNoDialog();
    expect(materials()).toHaveLength(2);
  });

  it("keeps the dialog and says why when the card was locked elsewhere", async () => {
    const app = await openCard(card);
    await openAdd(app, section(), t("web.dialog.material.add"));
    await app.user.type(source(), "https://example.org/b");
    project.db.prepare("UPDATE cards SET state = 'done', locked = 1 WHERE id = ?").run(card);
    await app.user.click(choose(add()));
    await inDialog().findByRole("alert");
    expect(source().value).toBe("https://example.org/b");
    await app.user.click(choose(cancel()));
    await seeNoDialog();
    expect(inSection(section()).queryByRole("button", { name: add() })).toBeNull();
  });

  it("adds product docs on the project page", async () => {
    const app = await openWeb(webUrl("/project"));
    const label = t("web.dialog.productDoc.add");
    await openAdd(app, t("web.tree.productDocs"), label, label);
    await app.user.type(source(), "https://example.com/spec{Enter}");
    await seeNoDialog();
    expect(projectInfo(project.ctx).materials).toEqual([{ source: "https://example.com/spec" }]);
  });

  describe("choosing a file", () => {
    const openChoose = async () => {
      const app = await openCard(card);
      await openAdd(app, section(), t("web.dialog.material.add"));
      return app;
    };
    const chooseFile = () => choose(t("web.dialog.material.chooseFile"));

    it("fills in the chosen path, asking for the folder of this card", async () => {
      const app = await openChoose();
      const asked: unknown[] = [];
      app.answer(webUrl("/choose-file"), async (request) => {
        asked.push(await request.json());
        return { kind: "chosen", path: "/work/原型.html" };
      });
      await app.user.type(source(), "先写的");
      await app.user.click(chooseFile());
      await waitFor(() => expect(source().value).toBe("/work/原型.html"));
      expect(asked).toEqual([{ kind: "card", id: card }]);
    });

    it("leaves the field alone when canceled", async () => {
      const app = await openChoose();
      app.answer(webUrl("/choose-file"), () => ({ kind: "canceled" }));
      await app.user.type(source(), "先写的");
      await app.user.click(chooseFile());
      await waitFor(() => expect(chooseFile()).toHaveProperty("disabled", false));
      expect(source().value).toBe("先写的");
      expect(inDialog().queryByText(t("web.dialog.fileUnavailable"))).toBeNull();
    });

    it("says to type the path when the window cannot be opened", async () => {
      const app = await openChoose();
      app.answer(webUrl("/choose-file"), () => ({ kind: "unavailable" }));
      await app.user.click(chooseFile());
      await inDialog().findByText(t("web.dialog.fileUnavailable"));
      app.answer(webUrl("/choose-file"), () => new Response("boom", { status: 500 }));
      await app.user.click(chooseFile());
      await waitFor(() => expect(chooseFile()).toHaveProperty("disabled", false));
      expect(inDialog().queryByText(t("web.dialog.fileUnavailable"))).not.toBeNull();
    });

    it("cannot be asked for twice, and closes the window together with the dialog", async () => {
      const app = await openChoose();
      let signal: AbortSignal | undefined;
      app.answer(webUrl("/choose-file"), (request) => {
        signal = request.signal;
        return new Promise((_, fail) => {
          request.signal.addEventListener("abort", () => fail(request.signal.reason));
        });
      });
      await app.user.click(chooseFile());
      await waitFor(() => expect(signal?.aborted).toBe(false));
      expect(chooseFile()).toHaveProperty("disabled", true);
      await app.user.click(choose(cancel()));
      await waitFor(() => expect(signal?.aborted).toBe(true));
      // 照浏览器的样子, 中止时 fetch 抛错, 不能当成断线
      await new Promise((done) => setTimeout(done, 100));
      expect(toasts()).toEqual([]);
    });

    it("says it cannot connect when cairn web is stopped", async () => {
      const app = await openChoose();
      app.disconnect();
      await app.user.click(chooseFile());
      await seeToasts(disconnected());
      expect(chooseFile()).toHaveProperty("disabled", false);
    });
  });
});

describe("acceptance criteria", () => {
  let card: string;
  const section = () => t("web.section.acceptance");
  const text = () => field(t("web.dialog.item.text"));
  const items = () => listCardAcceptance(project.ctx, card).items;
  const addItem = (text: string, tag = "") =>
    changeCardAcceptance(project.ctx, card, { kind: "add", text, tag });

  beforeEach(() => {
    card = project.card("refining");
  });

  it("adds one, with a tag or without", async () => {
    const app = await openCard(card);
    await openAdd(app, section(), t("web.dialog.item.addAcceptance"));
    // 光标落在内容框, 不是前面的「插入文件」
    await waitFor(() => expect(document.activeElement).toBe(text()));
    expect(choose(add())).toHaveProperty("disabled", true);
    await app.user.type(text(), "能登录");
    await app.user.click(choose(add()));
    await seeNoDialog();
    await openAdd(app, section(), t("web.dialog.item.addAcceptance"));
    await app.user.type(text(), "很快");
    await app.user.type(field(optional(t("web.dialog.tag"))), " 性能 ");
    await app.user.click(choose(add()));
    await seeNoDialog();
    expect(items()).toEqual(["能登录", { tag: "性能", text: "很快" }]);
    expect(rowsOf(section())).toEqual(["1能登录", "2性能很快"]);
  });

  it("edits one and puts the focus back on its menu", async () => {
    addItem("能登录", "功能");
    addItem("很快");
    const app = await openCard(card);
    await pickInMenu(app, section(), 0, t("web.list.edit"));
    screen.getByRole("dialog", { name: t("web.dialog.item.editAcceptance") });
    expect(text().value).toBe("能登录");
    await app.user.type(text(), ", 也能退出");
    await app.user.clear(field(optional(t("web.dialog.tag"))));
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(items()).toEqual(["能登录, 也能退出", "很快"]);
    const menus = inSection(section()).getAllByRole("button", { name: t("web.list.more") });
    await waitFor(() => expect(document.activeElement).toBe(menus[0]));
  });

  it("removes one and puts the focus on the add button", async () => {
    addItem("能登录", "功能");
    const app = await openCard(card);
    await pickInMenu(app, section(), 0, t("web.list.remove"));
    const dialog = screen.getByRole("dialog", { name: t("web.dialog.item.removeAcceptance") });
    expect(dialog.textContent).toContain("能登录");
    await app.user.click(choose(t("web.dialog.remove.submit")));
    await seeNoDialog();
    expect(items()).toEqual([]);
    const addButton = inSection(section()).getByRole("button", { name: add() });
    await waitFor(() => expect(document.activeElement).toBe(addButton));
  });

  it("adds after the ones added elsewhere, without asking again", async () => {
    addItem("能登录");
    const app = await openCard(card);
    await openAdd(app, section(), t("web.dialog.item.addAcceptance"));
    await app.user.type(text(), "很快");
    addItem("别处加的");
    await app.user.click(choose(add()));
    await seeNoDialog();
    await seeLatest(app);
    expect(items()).toEqual(["能登录", "别处加的", "很快"]);
    expect(rowsOf(section())).toEqual(["1能登录", "2别处加的", "3很快"]);
  });

  it("asks again when the list was changed elsewhere, then edits the same one", async () => {
    addItem("能登录");
    const app = await openCard(card);
    await pickInMenu(app, section(), 0, t("web.list.edit"));
    await app.user.type(text(), ", 也能退出");
    addItem("别处加的");
    await app.user.click(choose(save()));
    await inDialog().findByText(t("web.text.changed"));
    expect(items()).toEqual(["能登录", "别处加的"]);
    await app.user.click(choose(save()));
    await seeNoDialog();
    await seeLatest(app);
    expect(items()).toEqual(["能登录, 也能退出", "别处加的"]);
  });

  it("adds nothing and says why when the card was finished elsewhere", async () => {
    addItem("能登录");
    const app = await openCard(card);
    await openAdd(app, section(), t("web.dialog.item.addAcceptance"));
    await app.user.type(text(), "很快");
    project.setCard(card, "done");
    await app.user.click(choose(add()));
    const reason = { object: t("common.object.card"), id: card, state: "done" };
    await inDialog().findByText(t("common.refusalFact.onlyMaterialAdd", reason));
    expect(text().value).toBe("很快");
    expect(items()).toEqual(["能登录"]);
  });

  it("inserts the chosen file where the cursor is", async () => {
    const app = await openCard(card);
    app.answer(webUrl("/choose-file"), () => ({ kind: "chosen", path: "/work/a.html" }));
    await openAdd(app, section(), t("web.dialog.item.addAcceptance"));
    await app.user.type(text(), "照着做");
    text().setSelectionRange(2, 2);
    await app.user.click(choose(t("web.dialog.item.insertFile")));
    await waitFor(() => expect(text().value).toBe("照着/work/a.html做"));
    expect(document.activeElement).toBe(text());
    await app.user.keyboard("!");
    expect(text().value).toBe("照着/work/a.html!做");
  });

  it.each<CardState>(["done", "dropped"])(
    "cannot be changed once the card is %s",
    async (state) => {
      addItem("能登录");
      project.setCard(card, state);
      await openCard(card);
      expect(rowsOf(section())).toEqual(["1能登录"]);
      expect(inSection(section()).queryByRole("button", { name: add() })).toBeNull();
      expect(inSection(section()).queryByRole("button", { name: t("web.list.more") })).toBeNull();
    },
  );
});

describe("the lists of a task and a version", () => {
  it.each([
    {
      what: "the verification of a task",
      open: () => {
        const card = project.card("developing", { version: project.version() });
        return `/tasks/${project.task(card, "todo")}`;
      },
      section: "web.section.verification",
      title: "web.dialog.item.addVerification",
      saved: () => listTaskVerification(project.ctx, "T1").items,
    },
    {
      what: "the criteria of a version",
      open: () => `/versions/${project.version()}`,
      section: "web.section.criteria",
      title: "web.dialog.item.addCriteria",
      saved: () => listVersionCriteria(project.ctx, "V1").items,
    },
  ] as const)("adds, edits and removes $what", async ({ open, section, title, saved }) => {
    const app = await openWeb(webUrl(open()));
    await openAdd(app, t(section), t(title));
    await app.user.type(field(t("web.dialog.item.text")), "能登录");
    await app.user.click(choose(add()));
    await seeNoDialog();
    expect(saved()).toEqual(["能登录"]);
    await pickInMenu(app, t(section), 0, t("web.list.edit"));
    await app.user.type(field(t("web.dialog.item.text")), ", 也能退出");
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(saved()).toEqual(["能登录, 也能退出"]);
    await pickInMenu(app, t(section), 0, t("web.list.remove"));
    await app.user.click(choose(t("web.dialog.remove.submit")));
    await seeNoDialog();
    expect(saved()).toEqual([]);
  });
});

describe("the epic of a card", () => {
  const epicOf = (card: string) => getRowById(project.db, card).epic_id;
  const radio = (name: string) => inDialog().getByRole("radio", { name });
  const openEpic = async (card: string) => {
    const app = await openCard(card);
    await app.user.click(button(t("web.dialog.epic.title")));
    await screen.findByRole("dialog", { name: t("web.dialog.epic.title") });
    return app;
  };

  it("moves the card into an epic, to another one, and out again", async () => {
    const card = project.card("pool");
    const first = addEpic(project.ctx, "登录");
    const second = addEpic(project.ctx, "支付");
    const app = await openEpic(card);
    expect(choose(save())).toHaveProperty("disabled", true);
    await app.user.click(radio(`${first} 登录`));
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(epicOf(card)).toBe(first);
    await app.user.click(button(t("web.dialog.epic.title")));
    const radios = await screen.findAllByRole("radio");
    // 现在的排第一
    expect(radios.map((each) => each.getAttribute("aria-checked"))).toEqual([
      "true",
      "false",
      "false",
    ]);
    await app.user.click(radio(`${second} 支付`));
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(epicOf(card)).toBe(second);
    await app.user.click(button(t("web.dialog.epic.title")));
    await screen.findByRole("dialog");
    await app.user.click(radio(t("web.dialog.epic.none")));
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(epicOf(card)).toBeNull();
  });

  it("asks again when the card was moved elsewhere", async () => {
    const card = project.card("pool");
    const first = addEpic(project.ctx, "登录");
    const second = addEpic(project.ctx, "支付");
    const app = await openEpic(card);
    await app.user.click(radio(`${first} 登录`));
    attachCards(project.ctx, second, [card]);
    await app.user.click(choose(save()));
    await inDialog().findByText(t("web.text.changed"));
    expect(radio(`${first} 登录`).getAttribute("aria-checked")).toBe("true");
    expect(epicOf(card)).toBe(second);
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(epicOf(card)).toBe(first);
  });

  it("keeps the dialog and says so when the chosen epic was removed", async () => {
    const card = project.card("pool");
    const epic = addEpic(project.ctx, "登录");
    const app = await openEpic(card);
    await app.user.click(radio(`${epic} 登录`));
    project.db.prepare("DELETE FROM epics WHERE id = ?").run(epic);
    await app.user.click(choose(save()));
    const alert = await inDialog().findByRole("alert");
    expect(alert.textContent).toContain(epic);
    expect(toasts()).toEqual([]);
  });
});

describe("dependencies and links", () => {
  let card: string;
  let login: string;
  let pay: string;
  const dependencies = () => relatedIds(project.ctx, card, "blockedBy");
  const search = () => inDialog().getByRole("combobox", { name: t("web.picker.search") });
  const option = (name: RegExp) => screen.findByRole("option", { name });
  /** 弹框里已经挑中的 */
  const picked = () =>
    inDialog()
      .getAllByRole("button", { name: /^Remove / })
      .map((each) => each.getAttribute("aria-label"));
  const removeLabel = (id: string) => t("web.picker.remove", { id });

  beforeEach(() => {
    card = project.card("pool", { title: "正在看的" });
    login = project.card("pool", { title: "登录" });
    pay = project.card("pool", { title: "支付" });
  });

  const openRelation = async (title: string = t("web.dialog.relation.blockedBy")) => {
    const app = await openCard(card);
    await app.user.click(button(title));
    await screen.findByRole("dialog", { name: title });
    return app;
  };

  it("adds the ones found by title or ID and removes others in one go", async () => {
    blockCard(project.ctx, card, login);
    const app = await openRelation();
    expect(picked()).toEqual([removeLabel(login)]);
    expect(choose(save())).toHaveProperty("disabled", true);
    await app.user.type(search(), "支");
    await app.user.click(await option(/支付/));
    expect(search()).toHaveProperty("value", "");
    expect(picked()).toEqual([removeLabel(login), removeLabel(pay)]);
    // 挑过的再挑一次, 不会有两个
    await app.user.type(search(), "支");
    const again = await option(/支付/);
    expect(again.textContent).toContain(t("web.picker.added"));
    await app.user.click(again);
    expect(picked()).toEqual([removeLabel(login), removeLabel(pay)]);
    await app.user.click(choose(removeLabel(login)));
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(dependencies()).toEqual([pay]);
  });

  it("cannot be saved when it ends up as it was", async () => {
    blockCard(project.ctx, card, login);
    const app = await openRelation();
    await app.user.click(choose(removeLabel(login)));
    expect(choose(save())).toHaveProperty("disabled", false);
    await app.user.type(search(), login);
    await app.user.click(await option(/登录/));
    expect(picked()).toEqual([removeLabel(login)]);
    expect(choose(save())).toHaveProperty("disabled", true);
    await app.user.type(search(), "支");
    await app.user.click(await option(/支付/));
    await app.user.click(choose(removeLabel(pay)));
    expect(choose(save())).toHaveProperty("disabled", true);
  });

  it("does not list the card itself, and says why one cannot be picked", async () => {
    blockCard(project.ctx, login, card);
    const app = await openRelation();
    await app.user.type(search(), "C");
    const options = await screen.findAllByRole("option");
    expect(options.map((each) => each.textContent?.slice(0, 2)).sort()).toEqual([login, pay]);
    const blocked = await option(/登录/);
    expect(blocked.getAttribute("aria-disabled")).toBe("true");
    await app.user.click(blocked);
    expect(inDialog().queryByRole("button", { name: removeLabel(login) })).toBeNull();
  });

  it("lists what was added elsewhere before asking again, and keeps it", async () => {
    const app = await openRelation();
    await app.user.type(search(), "支");
    await app.user.click(await option(/支付/));
    blockCard(project.ctx, card, login);
    await app.user.click(choose(save()));
    await inDialog().findByText(t("web.text.changed"));
    expect(picked()).toEqual([removeLabel(login), removeLabel(pay)]);
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(dependencies().toSorted()).toEqual([login, pay]);
  });

  it("changes links without touching dependencies", async () => {
    linkCard(project.ctx, card, login);
    blockCard(project.ctx, card, pay);
    const app = await openRelation(t("web.dialog.relation.links"));
    await app.user.click(choose(removeLabel(login)));
    await app.user.click(choose(save()));
    await seeNoDialog();
    expect(relatedIds(project.ctx, card, "links")).toEqual([]);
    expect(dependencies()).toEqual([pay]);
  });

  it("does not open when it cannot read what can be picked", async () => {
    const app = await openCard(card);
    app.disconnect();
    await app.user.click(button(t("web.dialog.relation.blockedBy")));
    await seeToasts(disconnected());
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the dialog and says so when a picked one was removed", async () => {
    const app = await openRelation();
    await app.user.type(search(), "支");
    await app.user.click(await option(/支付/));
    removeRow(pay);
    await app.user.click(choose(save()));
    const alert = await inDialog().findByRole("alert");
    expect(alert.textContent).toContain(pay);
    expect(dependencies()).toEqual([]);
  });
});

describe("a broken file", () => {
  it("shows which file is wrong and keeps the text being written until then", async () => {
    const card = project.card("pool");
    const app = await openCard(card);
    await app.user.click(button("登录页改版"));
    await app.user.keyboard(" 我改的");
    const file = join(cardPaths(project.root, card).dir, "card.json");
    writeFileSync(file, "{");
    expect(screen.getByRole("textbox")).toHaveProperty("value", "登录页改版 我改的");
    await app.user.keyboard("{Enter}");
    await screen.findByRole("heading", { name: t("common.invalidFile", { file: "card.json" }) });
    screen.getByText(file);
  });
});
