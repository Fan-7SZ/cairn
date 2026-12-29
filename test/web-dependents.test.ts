import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, type LoaderFunctionArgs, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { cairnPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import CardPage, { loader as cardLoader } from "../src/web/app/routes/card.tsx";
import InboxPage, { loader as inboxLoader } from "../src/web/app/routes/inbox.tsx";
import TaskPage, { loader as taskLoader } from "../src/web/app/routes/task.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 三个页面右侧的被依赖一行

describe("what depends on it, next to its dependencies", () => {
  let fake: FakeProject;
  let db: Db;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    const home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    db = openDb(cairnPaths(fake.root).db);
    for (const title of ["待办池里的", "收件箱里的", "挡着它们的", "依赖它们的"]) {
      createCard(db, fake.root, { type: "story", title });
    }
    createTask(db, fake.root, { cardId: "C1", title: "第一步" }, "en");
    createTask(db, fake.root, { cardId: "C1", title: "第二步" }, "en");
    db.prepare("UPDATE cards SET state = 'pool' WHERE id = 'C1'").run();
    db.prepare("UPDATE cards SET state = 'done' WHERE id = 'C4'").run();
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const pages = {
    card: { path: "/:project/cards/:card", loader: cardLoader, Component: CardPage },
    inbox: { path: "/:project/inbox/:card?", loader: inboxLoader, Component: InboxPage },
    task: { path: "/:project/tasks/:task", loader: taskLoader, Component: TaskPage },
  };

  /** 画出一页, 取依赖到关联之间的几行 */
  const rows = async (name: keyof typeof pages, id: string) => {
    const { path, loader, Component } = pages[name];
    const params = { project: FAKE_ID, card: id, task: id };
    const loaderData = { page: await loader({ params } as unknown as LoaderFunctionArgs) };
    const address = path.replace(":project", FAKE_ID).replace(/:(card|task)\??/, id);
    const router = createMemoryRouter([{ id: "page", path, loader, Component }], {
      initialEntries: [address],
      hydrationData: { loaderData },
    });
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    const [from, to] = [t("web.property.dependencies"), t("web.property.links")];
    const part = html.slice(html.indexOf(`>${from}<`), html.indexOf(`>${to}<`));
    return {
      text: part.replace(/<[^>]*>?/g, "|").replace(/\|+/g, "|"),
      links: [...part.matchAll(/href="([^"]*)"/g)].map(([, href]) => href),
      buttons: part.split("<button").length - 1,
    };
  };

  it.each<[keyof typeof pages, string]>([
    ["card", "C1"],
    ["inbox", "C2"],
    ["task", "T1"],
  ])(
    "is on the %s page with links and states, ended ones too, and cannot be edited",
    async (name, id) => {
      addBlock(db, id, "C3");
      const blocker = `${t("web.property.dependencies")}|C3|${t("card.state.inbox")}|`;
      const toBlocker = `/${FAKE_ID}/cards/C3`;
      expect(await rows(name, id)).toEqual({ text: `>${blocker}`, links: [toBlocker], buttons: 1 });
      addBlock(db, "C4", id);
      addBlock(db, "T2", id);
      expect(await rows(name, id)).toEqual({
        text: `>${blocker}${t("web.property.dependents")}|C4|${t("card.state.done")}|T2|${t("task.state.todo")}|`,
        links: [toBlocker, `/${FAKE_ID}/cards/C4`, `/${FAKE_ID}/tasks/T2`],
        buttons: 1,
      });
    },
  );
});
