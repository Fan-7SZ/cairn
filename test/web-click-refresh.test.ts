import "./utils/dom.ts";
import { writeFileSync } from "node:fs";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardPaths } from "../src/store/paths.ts";
import { readCard, writeCard } from "../src/store/schemas/card.ts";
import { t } from "../src/utils/i18n.ts";
import { closeWeb, disconnected, openWeb, seeToasts, toasts } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 打开的页面自己取最新的: 什么时候取, 什么时候停, 连不上、读不出来时怎样

let project: WebProject;
let card: string;

beforeEach(() => {
  project = fakeWebProject();
  card = project.card("pool", { title: "旧标题" });
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const json = () => cardPaths(project.root, card).json;
/** 像 agent 那样在别处改标题 */
const rename = (title: string) => writeCard(json(), { ...readCard(json()), title });
const openCard = () => openWeb(webUrl(`/cards/${card}`));
/** 页头上的标题, 点它就地改 */
const title = (name: string) => screen.queryByRole("button", { name });
const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** 开着时不换内容的几样: 点哪里打开, 打开以后找得到什么 */
const IN_USE = [
  {
    what: "a dialog",
    open: () => screen.getByRole("button", { name: t("web.step.drop") }),
    shown: () => screen.queryByRole("dialog"),
  },
  {
    what: "the title being edited in place",
    open: () => screen.getByRole("button", { name: "旧标题" }),
    shown: () => screen.queryByRole("textbox", { name: t("web.text.title") }),
  },
  {
    what: "a menu",
    open: () => screen.getByRole("button", { name: /^test/ }),
    shown: () => screen.queryByRole("menu"),
  },
];

describe("when it refreshes", () => {
  it("takes the latest as soon as the tab is visible again, then every 2 seconds", async () => {
    const app = await openCard();
    rename("第二个标题");
    app.show();
    await screen.findByRole("button", { name: "第二个标题" }, { timeout: 1800 });
    rename("第三个标题");
    await wait(1000);
    expect(title("第二个标题")).not.toBeNull();
    await screen.findByRole("button", { name: "第三个标题" }, { timeout: 1500 });
  });

  it("stops while the tab is hidden", async () => {
    const app = await openCard();
    rename("第二个标题");
    app.show();
    await screen.findByRole("button", { name: "第二个标题" });
    app.hide();
    rename("第三个标题");
    await wait(2300);
    expect(title("第二个标题")).not.toBeNull();
  });

  it.each(IN_USE)("waits until $what is closed", async ({ open, shown }) => {
    const app = await openCard();
    await app.user.click(open());
    await waitFor(() => expect(shown()).not.toBeNull());
    rename("第二个标题");
    app.show();
    await wait(500);
    expect(document.querySelector("title")?.textContent).toBe(`${card} 旧标题`);
    await app.user.keyboard("{Escape}");
    // 关掉以后马上取, 不等满 2 秒
    await screen.findByRole("button", { name: "第二个标题" }, { timeout: 1000 });
    expect(shown()).toBeNull();
  });
});

describe("while a dialog is open", () => {
  it("still checks the connection every 2 seconds, not each time it looks", async () => {
    const app = await openCard();
    await app.user.click(screen.getByRole("button", { name: t("web.step.drop") }));
    await screen.findByRole("dialog");
    const pings: number[] = [];
    app.answer("/ping", () => {
      pings.push(performance.now());
      return new Response(null, { status: 204 });
    });
    app.show();
    await waitFor(() => expect(pings).toHaveLength(3), { timeout: 6000 });
    const [first = 0, second = 0, third = 0] = pings;
    for (const gap of [second - first, third - second]) {
      expect(gap).toBeGreaterThanOrEqual(2000);
      expect(gap).toBeLessThan(3000);
    }
  });
});

describe("when the title is opened while it is about to refresh", () => {
  it("waits until the title is closed", async () => {
    const app = await openCard();
    let reply = () => {};
    app.answer("/ping", () => {
      return new Promise((done) => {
        reply = () => done(new Response(null, { status: 204 }));
      });
    });
    rename("第二个标题");
    app.show();
    await app.user.click(screen.getByRole("button", { name: "旧标题" }));
    screen.getByRole("textbox", { name: t("web.text.title") });
    app.answer("/ping", () => new Response(null, { status: 204 }));
    reply();
    await wait(500);
    expect(document.querySelector("title")?.textContent).toBe(`${card} 旧标题`);
    await app.user.keyboard("{Escape}");
    await screen.findByRole("button", { name: "第二个标题" });
  });
});

describe("when cairn web is stopped", () => {
  it("keeps the page, says so once per disconnection, and recovers by itself", async () => {
    const app = await openCard();
    app.disconnect();
    app.show();
    await seeToasts(disconnected());
    expect(title("旧标题")).not.toBeNull();
    await app.user.click(screen.getByRole("button", { name: t("web.sonner.close") }));
    await seeToasts();
    app.show();
    await wait(300);
    expect(toasts()).toEqual([]);
    rename("第二个标题");
    app.connect();
    app.show();
    await screen.findByRole("button", { name: "第二个标题" });
  });

  it("takes the message away once it is connected again", async () => {
    const app = await openCard();
    app.disconnect();
    app.show();
    await seeToasts(disconnected());
    app.connect();
    app.show();
    await seeToasts();
  });

  it.each(IN_USE)("says so and recovers while $what is open", async ({ open, shown }) => {
    const app = await openCard();
    await app.user.click(open());
    await waitFor(() => expect(shown()).not.toBeNull());
    app.disconnect();
    app.show();
    await seeToasts(disconnected());
    expect(shown()).not.toBeNull();
    app.connect();
    await waitFor(() => expect(toasts()).toEqual([]), { timeout: 4000 });
    expect(shown()).not.toBeNull();
  });

  it("stays on the page when a link is clicked, and says so each time", async () => {
    const app = await openCard();
    app.disconnect();
    const pool = () => screen.getByRole("link", { name: new RegExp(`^${t("web.page.pool")}`) });
    await app.user.click(pool());
    await seeToasts(disconnected());
    await app.user.click(screen.getByRole("button", { name: t("web.sonner.close") }));
    await seeToasts();
    await app.user.click(pool());
    await seeToasts(disconnected());
    expect(app.url()).toBe(webUrl(`/cards/${card}`));
    app.connect();
    await app.user.click(pool());
    await waitFor(() => expect(app.url()).toBe(webUrl("/pool")));
    await seeToasts();
  });
});

describe("when the data can no longer be read", () => {
  it("shows the broken file, and recovers by itself once it is fixed", async () => {
    const app = await openCard();
    const good = readCard(json());
    writeFileSync(json(), '{"title": 1}');
    app.show();
    await screen.findByRole("heading", {
      name: t("common.invalidFile", { file: "card.json" }),
    });
    const main = within(screen.getByRole("main"));
    expect(main.getByText(json())).not.toBeNull();
    expect(main.getByRole("listitem").textContent).toBe(
      `title${t("common.json.shouldBe", { type: t("common.json.type.string") })}`,
    );
    writeCard(json(), good);
    app.show();
    await screen.findByRole("button", { name: "旧标题" });
  });

  it("reloads by hand from the error page, only when connected", async () => {
    const good = readCard(json());
    writeFileSync(json(), '{"title": 1}');
    const app = await openCard();
    const reload = () =>
      app.user.click(screen.getByRole("button", { name: t("web.error.reload") }));
    writeCard(json(), good);
    app.disconnect();
    await reload();
    await seeToasts(disconnected());
    app.connect();
    await reload();
    await screen.findByRole("button", { name: "旧标题" });
  });

  it("says the card is not found and keeps the sidebar", async () => {
    const app = await openCard();
    project.db.prepare("DELETE FROM cards WHERE id = ?").run(card);
    app.show();
    await screen.findByRole("heading", { name: t("web.error.notFound", { id: card }) });
    expect(screen.queryByRole("link", { name: t("web.page.settings") })).not.toBeNull();
    expect(app.url()).toBe(webUrl(`/cards/${card}`));
  });
});
