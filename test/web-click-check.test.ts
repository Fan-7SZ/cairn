import "./utils/dom.ts";
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import {
  closeWeb,
  disconnected,
  inSection,
  openWeb,
  seeNoDialog,
  seeToasts,
  toasts,
} from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 在网页上写核对记录: 保存以后文件里是什么, 去哪一页, 没存成时写的还在不在; 没保存就要离开时先问

const ROUND_1 = "2026-12-22-round-1.md";
const ROUND_2 = "2026-12-23-round-2.md";

let project: WebProject;
let card: string;
let checks: string;

beforeEach(() => {
  project = fakeWebProject();
  card = project.card("validating", { version: project.version() });
  checks = cardPaths(project.root, card).checks;
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

/** 直接写好一轮核对记录 */
function writeRound(name: string, text: string) {
  mkdirSync(checks, { recursive: true });
  writeFileSync(join(checks, name), text);
}

const readRound = (name: string) => readFileSync(join(checks, name), "utf8");
const cardUrl = () => webUrl(`/cards/${card}`);
const newUrl = () => `${cardUrl()}/checks/new`;
const roundUrl = (name: string) => `${cardUrl()}/checks/${name}`;
const button = (name: string) => screen.getByRole("button", { name });
const save = () => button(t("web.dialog.save"));
const cancel = () => screen.getByRole("link", { name: t("web.dialog.cancel") });
const textbox = () => screen.getByRole<HTMLTextAreaElement>("textbox");
const askDiscard = () => screen.findByRole("dialog", { name: t("web.dialog.discard.title") });
const inDialog = (name: string) => within(screen.getByRole("dialog")).getByRole("button", { name });

/** 从卡片页点「添加」, 到写一轮的页面 */
async function openNew() {
  const app = await openWeb(cardUrl());
  const add = { name: t("web.dialog.add") };
  await app.user.click(inSection(t("web.section.checkRecords")).getByRole("link", add));
  await waitFor(() => expect(app.url()).toBe(newUrl()));
  await screen.findByRole("textbox", { name: t("web.page.newCheck") });
  return app;
}

async function openEdit(name = ROUND_1) {
  const app = await openWeb(roundUrl(name));
  await app.user.click(screen.getByRole("link", { name: t("web.list.edit") }));
  await screen.findByRole("textbox", { name: t("web.page.editCheck") });
  return app;
}

describe("adding a round", () => {
  it("cannot be saved until something is written", async () => {
    const app = await openNew();
    expect(document.activeElement).toBe(textbox());
    await app.user.keyboard("  ");
    expect(save()).toHaveProperty("disabled", true);
    await app.user.keyboard("a");
    expect(save()).toHaveProperty("disabled", false);
  });

  it("writes the text as it is and goes back to the card without asking", async () => {
    writeRound(ROUND_1, "第一轮");
    const app = await openNew();
    await app.user.type(textbox(), "  都对{Enter}{Enter}* 一条");
    await app.user.click(save());
    await waitFor(() => expect(app.url()).toBe(cardUrl()));
    await seeToasts({ title: t("web.toast.roundAdded", { round: 2 }) });
    expect(screen.queryByRole("dialog")).toBeNull();
    const written = readdirSync(checks).filter((name) => name !== ROUND_1);
    expect(written).toEqual([expect.stringMatching(/^\d{4}-\d{2}-\d{2}-round-2\.md$/)]);
    expect(readRound(written[0] as string)).toBe("  都对\n\n* 一条");
    // 走的时候登记已经清掉, 之后跳转、关标签页都不问
    app.goTo(webUrl("/pool"));
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool")));
  });

  it("keeps the text and says why when the card was finished in the meantime", async () => {
    const app = await openNew();
    await app.user.type(textbox(), "都对");
    project.setCard(card, "done", "V1");
    await app.user.click(save());
    await screen.findByText(t("web.lock.done"));
    expect(textbox().value).toBe("都对");
    expect(app.url()).toBe(newUrl());
    expect(existsSync(checks)).toBe(false);
  });

  it("keeps the text and says so when the card was removed", async () => {
    const app = await openNew();
    await app.user.type(textbox(), "都对");
    project.db.prepare("DELETE FROM cards WHERE id = ?").run(card);
    await app.user.click(save());
    await screen.findByText(t("web.error.notFound", { id: card }));
    expect(textbox().value).toBe("都对");
    expect(app.url()).toBe(newUrl());
  });

  it("keeps the text when it cannot connect, and saves after it can again", async () => {
    const app = await openNew();
    await app.user.type(textbox(), "都对");
    app.disconnect();
    await app.user.click(save());
    await seeToasts(disconnected());
    expect(textbox().value).toBe("都对");
    app.connect();
    await app.user.click(save());
    await waitFor(() => expect(app.url()).toBe(cardUrl()));
    expect(readdirSync(checks)).toHaveLength(1);
  });
});

describe("editing the last round", () => {
  it("saves over the file with its own line breaks and goes back to the round", async () => {
    writeRound(ROUND_1, "第一行\r\n第二行");
    const app = await openEdit();
    expect(textbox().value).toBe("第一行\n第二行");
    await app.user.type(textbox(), "{Enter}第三行", { initialSelectionStart: 7 });
    await app.user.click(save());
    await waitFor(() => expect(app.url()).toBe(roundUrl(ROUND_1)));
    expect(readRound(ROUND_1)).toBe("第一行\r\n第二行\r\n第三行");
    expect(toasts()).toEqual([]);
    expect(await screen.findByText(/第三行/)).not.toBeNull();
  });

  it("asks again when the file was changed elsewhere, then overwrites it", async () => {
    writeRound(ROUND_1, "原来的");
    const app = await openEdit();
    await app.user.type(textbox(), ", 我改的");
    writeRound(ROUND_1, "别处改的");
    await app.user.click(save());
    await screen.findByText(t("web.text.changed"));
    expect(textbox().value).toBe("原来的, 我改的");
    expect(readRound(ROUND_1)).toBe("别处改的");
    await app.user.click(save());
    await waitFor(() => expect(app.url()).toBe(roundUrl(ROUND_1)));
    expect(readRound(ROUND_1)).toBe("原来的, 我改的");
  });

  it("keeps the text and says why when another round was added", async () => {
    writeRound(ROUND_1, "原来的");
    const app = await openEdit();
    await app.user.type(textbox(), ", 我改的");
    writeRound(ROUND_2, "又核了一轮");
    await app.user.click(save());
    await screen.findByText(t("web.checkRecord.notLast", { round: 1 }));
    expect(textbox().value).toBe("原来的, 我改的");
    expect(readRound(ROUND_1)).toBe("原来的");
  });

  it("keeps the text when the file is gone", async () => {
    writeRound(ROUND_1, "原来的");
    const app = await openEdit();
    await app.user.type(textbox(), ", 我改的");
    rmSync(join(checks, ROUND_1));
    await app.user.click(save());
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeNull());
    expect(textbox().value).toBe("原来的, 我改的");
    expect(existsSync(join(checks, ROUND_1))).toBe(false);
  });
});

describe("leaving with something not saved", () => {
  /** 关标签页、刷新时浏览器问不问 */
  const asksBeforeUnload = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  // 文件里的换行是 \r\n, 文本框里是 \n, 不能因此算改过
  it("does not ask when nothing was changed", async () => {
    writeRound(ROUND_1, "第一行\r\n第二行");
    const app = await openEdit();
    await app.user.type(textbox(), "a{Backspace}");
    expect(asksBeforeUnload()).toBe(false);
    await app.user.click(cancel());
    await waitFor(() => expect(app.url()).toBe(roundUrl(ROUND_1)));
  });

  it("asks before leaving, and stays with the text when canceled", async () => {
    const app = await openNew();
    await app.user.type(textbox(), "写了一半");
    expect(asksBeforeUnload()).toBe(true);
    await app.user.click(cancel());
    const dialog = await askDiscard();
    expect(within(dialog).queryByText(t("web.dialog.discard.text"))).not.toBeNull();
    await app.user.click(inDialog(t("web.dialog.cancel")));
    await seeNoDialog();
    expect(app.url()).toBe(newUrl());
    expect(textbox().value).toBe("写了一半");
    // 再点一次还是先问
    await app.user.click(cancel());
    await askDiscard();
  });

  it("leaves without saving once discarded, and does not ask again after that", async () => {
    const app = await openNew();
    await app.user.type(textbox(), "写了一半");
    await app.user.click(screen.getByRole("link", { name: t("web.page.inbox") }));
    await askDiscard();
    expect(app.url()).toBe(newUrl());
    await app.user.click(inDialog(t("web.dialog.discard.submit")));
    await waitFor(() => expect(app.url()).toBe(webUrl("/inbox")));
    await seeNoDialog();
    expect(existsSync(checks)).toBe(false);
    expect(asksBeforeUnload()).toBe(false);
    app.goTo(cardUrl());
    await waitFor(() => expect(app.url()).toBe(cardUrl()));
  });

  it("asks when going back in the browser too", async () => {
    const app = await openNew();
    await app.user.type(textbox(), "写了一半");
    app.goTo(-1);
    await askDiscard();
    await app.user.click(inDialog(t("web.dialog.discard.submit")));
    await waitFor(() => expect(app.url()).toBe(cardUrl()));
  });

  it("stays with the text when it can no longer connect after discarding", async () => {
    const app = await openNew();
    await app.user.type(textbox(), "写了一半");
    await app.user.click(cancel());
    await askDiscard();
    app.disconnect();
    await app.user.click(inDialog(t("web.dialog.discard.submit")));
    await seeToasts(disconnected());
    await seeNoDialog();
    expect(app.url()).toBe(newUrl());
    expect(textbox().value).toBe("写了一半");
    // 上次点的「放弃」不算数, 重新问
    app.connect();
    await app.user.click(cancel());
    await askDiscard();
    expect(app.url()).toBe(newUrl());
  });

  it("does not ask when it cannot connect, it only says so", async () => {
    const app = await openNew();
    await app.user.type(textbox(), "写了一半");
    app.disconnect();
    await app.user.click(cancel());
    await seeToasts(disconnected());
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(app.url()).toBe(newUrl());
  });
});
