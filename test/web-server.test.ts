import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { request, type Server } from "node:http";
import { type AddressInfo, createServer as createTcpServer } from "node:net";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { data, type LoaderFunctionArgs, redirect, type ServerBuild } from "react-router";
import { createServer, type ViteDevServer } from "vite";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createEpic, createTask, createVersion } from "../src/store/create.ts";
import { addBlock } from "../src/store/db/blocks.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { addLink } from "../src/store/db/links.ts";
import {
  cairnPaths,
  cardPaths,
  globalDataPaths,
  taskPaths,
  versionPaths,
} from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { withProject } from "../src/web/app/load.server.ts";
import { createApp, listen } from "../src/web/server.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 网页的服务: 页面由 Vite 现编 (和 react-router dev 一样的构建), 请求走真的端口

const ROOT = fileURLToPath(new URL("..", import.meta.url));

describe("web server", () => {
  let vite: ViteDevServer;
  let build: ServerBuild;
  let project: FakeProject;
  let home: string;
  let db: Db;
  let server: Server;
  let url: string;
  const realHome = process.env.HOME;

  beforeAll(async () => {
    vite = await createServer({
      root: ROOT,
      configFile: join(ROOT, "vite.config.ts"),
      appType: "custom",
      logLevel: "silent",
      server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      optimizeDeps: { noDiscovery: true },
      // 不降级的话, Node 22 不认得源码里的 using
      oxc: { target: "es2023" },
    });
    build = (await vite.ssrLoadModule("virtual:react-router/server-build")) as ServerBuild;
  });

  afterAll(async () => {
    await vite.close();
  });

  beforeEach(async () => {
    project = fakeInit();
    home = join(project.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    setLanguage("en");
    rememberProject(home, project.root);
    db = openDb(cairnPaths(project.root).db);
    createCard(db, project.root, { title: "登录页改版" });
    leaveInbox();
    ({ server, url } = await listen(createApp(build, project.base), await freePort()));
  });

  afterEach(async () => {
    process.env.HOME = realHome;
    db.close();
    await new Promise((done) => server.close(done));
    project.cleanup();
  });

  const setLanguage = (language: string) =>
    writeFileSync(globalDataPaths(home).configure, JSON.stringify({ language }));

  /** 把卡片都移进待办池, 收件箱里的不在卡片页打开 */
  const leaveInbox = () => db.prepare("UPDATE cards SET state = 'pool'").run();

  const setAppearance = (appearance: string) => {
    const file = globalDataPaths(home).web;
    const saved = JSON.parse(readFileSync(file, "utf8"));
    writeFileSync(file, JSON.stringify({ ...saved, appearance }));
  };

  const get = async (path: string) => {
    const response = await fetch(`${url}${path}`);
    return { status: response.status, html: await response.text() };
  };

  /** 取页面标题 */
  const heading = (html: string) =>
    /<h1[^>]*>(.*?)<\/h1>/s.exec(html)?.[1]?.replace(/<[^>]+>/g, "");

  /** 取侧栏右边的内容 */
  const main = (html: string) => /<main.*<\/main>/s.exec(html)?.[0] ?? "";

  /** 取各个分区的标题 */
  const sections = (html: string) =>
    [...html.matchAll(/<h2[^>]*>([^<]*)<\/h2>/g)].map((match) => match[1]);

  /** 取侧栏的文字, 没有侧栏是 undefined */
  const sidebar = (html: string) =>
    /<aside.*?<\/aside>/s
      .exec(html)?.[0]
      .replace(/<[^>]+>/g, "|")
      .replace(/\|+/g, "|");

  describe("ports", () => {
    it("tries the next port when one is taken, and listens on 127.0.0.1 only", async () => {
      const { address, port } = server.address() as AddressInfo;
      expect(address).toBe("127.0.0.1");
      const second = await listen(createApp(build, project.base), port);
      try {
        const taken = (second.server.address() as AddressInfo).port;
        expect(taken).toBeGreaterThan(port);
        expect(second.url).toBe(`http://127.0.0.1:${taken}`);
        expect((await fetch(`${second.url}/ping`)).status).toBe(204);
      } finally {
        second.server.close();
      }
    });
  });

  describe("host and origin checks", () => {
    /** fetch 不让改 Host, 用 http 发 */
    const statusWithHost = (host: string) =>
      new Promise<number | undefined>((resolve, reject) => {
        request(`${url}/ping`, { headers: { host } }, (response) => {
          response.resume();
          resolve(response.statusCode);
        })
          .on("error", reject)
          .end();
      });

    it("only answers requests for this machine", async () => {
      expect(await statusWithHost("localhost:7200")).toBe(204);
      expect(await statusWithHost("127.0.0.1")).toBe(204);
      expect(await statusWithHost("[::1]:7200")).toBe(204);
      expect(await statusWithHost("evil.com")).toBe(403);
      expect(await statusWithHost("localhost.evil.com:7200")).toBe(403);
    });

    // 过了来源检查的收到认不出的内容, 是 500; settings 有画面, 另外几个没有
    it.each([
      `/${FAKE_ID}/settings`,
      `/${FAKE_ID}/settings.data`,
      `/${FAKE_ID}/edit`,
      `/${FAKE_ID}/edit.data`,
      `/${FAKE_ID}/new-version`,
    ])("refuses a submission to %s from another site", async (path) => {
      const submit = async (origin: string) => {
        const response = await fetch(`${url}${path}`, {
          method: "POST",
          headers: { origin },
          body: new URLSearchParams({ x: "1" }),
        });
        return response.status;
      };
      expect(await submit("http://evil.com")).toBe(400);
      expect(await submit("null")).toBe(400);
      expect(await submit(url)).toBe(500);
    });

    it("changes nothing when another site submits an edit", async () => {
      const file = cardPaths(project.root, "C1").json;
      const rename = async (origin: string) => {
        const response = await fetch(`${url}/${FAKE_ID}/edit`, {
          method: "POST",
          headers: { origin },
          body: JSON.stringify({
            what: "text",
            target: { kind: "card", id: "C1", field: "title" },
            seen: "登录页改版",
            value: "改过",
          }),
        });
        return [response.status, JSON.parse(readFileSync(file, "utf8")).title];
      };
      expect(await rename("http://evil.com")).toEqual([400, "登录页改版"]);
      expect(await rename(url)).toEqual([200, "改过"]);
    });
  });

  describe("pages", () => {
    it("shows the real title of a card and a project, and the fixed titles", async () => {
      expect(heading((await get("/")).html)).toBe(t("web.page.openProject"));
      expect(heading((await get(`/${FAKE_ID}`)).html)).toBe(t("web.page.overview"));
      expect(heading((await get(`/${FAKE_ID}/pool`)).html)).toBe(t("web.page.pool"));
      expect(heading((await get(`/${FAKE_ID}/cards/c1`)).html)).toBe("登录页改版");
      expect(heading((await get(`/${FAKE_ID}/project`)).html)).toBe("test");
    });

    it.each([
      `/${FAKE_ID}/project/doc?path=/a.md`,
      `/${FAKE_ID}/cards/C1/doc?path=/a.md`,
      `/${FAKE_ID}/versions/V1/checks/new`,
      `/${FAKE_ID}/versions/V1/checks/2026-12-24-round-1.md`,
      `/${FAKE_ID}/versions/V1/checks/2026-12-24-round-1.md/edit`,
    ])("has a page at %s", async (path) => {
      createVersion(db, project.root, { type: "y", gates: [] });
      const { checks } = versionPaths(project.root, "V1");
      mkdirSync(checks);
      writeFileSync(join(checks, "2026-12-24-round-1.md"), "通过");
      expect((await get(path)).status).toBe(200);
    });
  });

  describe("contents", () => {
    /** 数出能改的地方: 能点的文字、添加、拖动的把手 */
    const entries = async (path: string) => {
      const html = main((await get(`/${FAKE_ID}${path}`)).html);
      return {
        texts: html.split('role="button"').length - 1,
        adds: html.split(`>${t("web.dialog.add")}<`).length - 1,
        handles: html.split(`aria-label="${t("web.sortable.handle")}"`).length - 1,
      };
    };

    beforeEach(() => {
      createTask(db, project.root, { cardId: "C1", title: "第一步" }, "en");
      createVersion(db, project.root, { type: "y", gates: [] });
      const materials = [{ source: "/no/such/讨论.md", tag: "原型" }];
      for (const [file, content] of [
        [cardPaths(project.root, "C1").json, { title: "登录页", acceptance: ["能登录"] }],
        [taskPaths(project.root, "C1", "T1").json, { title: "第一步", verification: ["跑测试"] }],
        [versionPaths(project.root, "V1").json, { goal: "能用", criteria: ["有人用"] }],
      ] as const) {
        writeFileSync(file, JSON.stringify({ ...content, materials }));
      }
    });

    it("has the sections of each page, in order", async () => {
      const materials = t("web.tree.materials");
      const history = t("web.section.history");
      const at = async (path: string) => sections(main((await get(`/${FAKE_ID}${path}`)).html));
      expect(await at("/cards/C1")).toEqual([
        materials,
        t("web.section.acceptance"),
        t("web.section.checkRecords"),
        t("web.tree.tasks"),
        history,
      ]);
      expect(await at("/tasks/T1")).toEqual([
        t("web.section.taskDocs"),
        materials,
        t("web.section.verification"),
        t("web.section.checkRecords"),
        history,
      ]);
      expect(await at("/versions/V1")).toEqual([
        t("web.section.cards"),
        t("web.section.criteria"),
        t("web.section.checkRecords"),
        t("web.section.checkpoints"),
        materials,
      ]);
      expect(await at("/project")).toEqual([
        t("web.tree.versions"),
        t("web.tree.epics"),
        t("web.tree.productDocs"),
      ]);
      db.prepare("UPDATE cards SET type = 'spike'").run();
      expect(await at("/cards/C1")).toEqual([materials, history]);
    });

    it("marks the materials whose file does not exist", async () => {
      const icon = "lucide-file-x";
      expect(main((await get(`/${FAKE_ID}/cards/C1`)).html)).toContain(icon);
      const there = JSON.stringify({ title: "登录页", materials: [{ source: project.root }] });
      writeFileSync(cardPaths(project.root, "C1").json, there);
      expect(main((await get(`/${FAKE_ID}/cards/C1`)).html)).not.toContain(icon);
    });

    it.each([
      ["cards", "/cards/C1", 3],
      ["tasks", "/tasks/T1", 3],
    ])("only offers what can still be changed in %s", async (table, path, adds) => {
      const all = { texts: 2, adds, handles: 2 };
      expect(await entries(path)).toEqual(all);
      const addOnly = { texts: 0, adds: 1, handles: 0 };
      for (const state of ["done", "dropped"]) {
        db.prepare(`UPDATE ${table} SET state = ?`).run(state);
        expect(await entries(path)).toEqual(addOnly);
      }
      db.prepare(`UPDATE ${table} SET locked = 1`).run();
      expect(await entries(path)).toEqual({ texts: 0, adds: 0, handles: 0 });
    });

    it("keeps the materials of a verified or released version open, check records and checkpoints until released", async () => {
      expect(await entries("/versions/V1")).toEqual({ texts: 1, adds: 4, handles: 2 });
      const materialsOnly = { texts: 0, adds: 1, handles: 1 };
      const now = new Date().toISOString();
      db.prepare("UPDATE versions SET verified_at = ?").run(now);
      expect(await entries("/versions/V1")).toEqual({ ...materialsOnly, adds: 3 });
      db.prepare("UPDATE versions SET released_at = ?, number = '0.1.0'").run(now);
      expect(await entries("/versions/V1")).toEqual(materialsOnly);
    });
  });

  describe("locks", () => {
    const REASON = /aria-label="([^"]*)"[^>]*><svg[^>]*lucide-lock/;
    /** 取标了锁的几处: 标题和锁上的原因 */
    const locks = async (path: string) => {
      const { html } = await get(`/${FAKE_ID}${path}`);
      // 右边不标原因, 「已封存」的徽章里也有锁, 不算
      expect(html.slice(html.indexOf("</main>"))).not.toMatch(REASON);
      const parts = main(html).split(/(?=<h[12])/);
      return Object.fromEntries(
        parts.flatMap((part) => {
          const reason = REASON.exec(part)?.[1];
          const title = /^<h[12][^>]*>(.*?)<\/h[12]>/s.exec(part)?.[1]?.replace(/<[^>]+>/g, "");
          return reason === undefined ? [] : [[title, reason]];
        }),
      );
    };
    /** 数出直接写着「撤掉确认后可修改」的地方 */
    const hints = async () =>
      (await get(`/${FAKE_ID}/versions/V1`)).html.split(`>${t("web.lock.verified")}<`).length - 1;
    const now = "2026-12-24T00:00:00Z";

    beforeEach(() => {
      createTask(db, project.root, { cardId: "C1", title: "第一步" }, "en");
      createVersion(db, project.root, { type: "y", gates: [] });
    });

    it.each([
      [
        "cards",
        "/cards/C1",
        "登录页改版",
        [t("web.section.acceptance"), t("web.section.checkRecords"), t("web.tree.tasks")],
      ],
      [
        "tasks",
        "/tasks/T1",
        "第一步",
        [t("web.section.verification"), t("web.section.checkRecords")],
      ],
    ])(
      "says why each part of a finished or locked one in %s is locked, empty or not",
      async (table, path, title, others) => {
        const everyOther = (reason: string) =>
          Object.fromEntries(others.map((section) => [section, reason]));
        const materials = t("web.tree.materials");
        expect(await locks(path)).toEqual({});
        const set = (sql: string) => db.prepare(`UPDATE ${table} SET ${sql}`).run();
        set("state = 'done'");
        expect(await locks(path)).toEqual({
          [title]: t("web.lock.done"),
          [materials]: t("web.lock.doneAddOnly"),
          ...everyOther(t("web.lock.done")),
        });
        set("state = 'dropped'");
        expect(await locks(path)).toEqual({
          [title]: t("web.lock.dropped"),
          [materials]: t("web.lock.droppedAddOnly"),
          ...everyOther(t("web.lock.dropped")),
        });
        set("locked = 1");
        const locked = t("web.lock.locked");
        expect(await locks(path)).toEqual({
          [title]: locked,
          [materials]: locked,
          ...everyOther(locked),
        });
      },
    );

    it("locks the goal and the criteria of a version, and writes how to unlock a verified one", async () => {
      const criteria = t("web.section.criteria");
      const set = (sql: string) => db.prepare(`UPDATE versions SET ${sql}`).run();
      expect([await locks("/versions/V1"), await hints()]).toEqual([{}, 0]);
      set(`verified_at = '${now}'`);
      const verified = t("web.lock.verified");
      expect(await locks("/versions/V1")).toEqual({ V1: verified, [criteria]: verified });
      expect(await hints()).toBe(2);
      set(`released_at = '${now}', number = '0.1.0'`);
      const released = t("web.lock.released");
      expect(await locks("/versions/V1")).toEqual({
        "0.1.0": released,
        [criteria]: released,
        [t("web.section.checkRecords")]: released,
        [t("web.section.checkpoints")]: released,
      });
      expect(await hints()).toBe(0);
    });

    it("has none on the project page", async () => {
      expect(await locks("/project")).toEqual({});
    });
  });

  describe("properties", () => {
    /** 取右边一列的文字 */
    const properties = async (path: string) => {
      const { html } = await get(`/${FAKE_ID}${path}`);
      return html
        .slice(html.indexOf("</main>"))
        .match(/<aside.*?<\/aside>/s)?.[0]
        .replace(/<[^>]+>/g, "|")
        .replace(/\|+/g, "|");
    };
    const epic = t("web.property.epic");
    const dependencies = t("web.property.dependencies");
    const links = t("web.property.links");
    const none = t("web.property.none");
    const [state, type, version] = [
      t("web.property.state"),
      t("web.property.type"),
      t("web.property.version"),
    ];
    const pool = t("card.state.pool");
    /** 待办池里没填类型的卡片, 开头三行都是这样 */
    const head = `|${state}|${pool}|${type}|${none}|${version}|${none}`;

    beforeEach(() => {
      createCard(db, project.root, { title: "接口" });
      leaveInbox();
      createTask(db, project.root, { cardId: "C1", title: "第一步" }, "en");
    });

    it("says none when there is nothing", async () => {
      expect(await properties("/cards/C1")).toBe(
        `${head}|${epic}|${none}|${dependencies}|${none}|${links}|${none}|`,
      );
      const task = `|${state}|${t("task.state.todo")}|${t("web.property.card")}|C1|${version}|${none}`;
      expect(await properties("/tasks/T1")).toBe(
        `${task}|${dependencies}|${none}|${links}|${none}|`,
      );
    });

    it("shows the epic, the dependencies with their states, and the links", async () => {
      createEpic(db, "视图");
      db.prepare("UPDATE cards SET epic_id = 'E1' WHERE id = 'C1'").run();
      addBlock(db, "C1", "C2");
      addBlock(db, "C1", "T1");
      addLink(db, "C1", "T1");
      addLink(db, "C1", "C2");
      const todo = t("task.state.todo");
      expect(await properties("/cards/C1")).toBe(
        `${head}|${epic}|E1 视图|${dependencies}|C2|${pool}|T1|${todo}|${links}|T1|C2|`,
      );
      // 关联两边写法一样, 依赖在另一边列成「被依赖」
      expect(await properties("/cards/C2")).toBe(
        `${head}|${epic}|${none}|${dependencies}|${none}|${t("web.property.dependents")}|C1|${pool}|${links}|C1|`,
      );
      const { html } = await get(`/${FAKE_ID}/cards/C1`);
      const aside = html.slice(html.indexOf("</main>"));
      expect(aside).toContain(`href="/${FAKE_ID}/tasks/T1"`);
      expect(aside).toContain(`href="/${FAKE_ID}/cards/C2"`);
    });

    it("lists what can be added, with the reason for what cannot", async () => {
      addBlock(db, "C1", "C2");
      const at = async (query: string) => {
        const response = await fetch(`${url}/${FAKE_ID}/objects?${query}`);
        return [response.status, await response.json()];
      };
      const c1 = { kind: "card", id: "C1", title: "登录页改版", state: "pool" };
      const t1 = { kind: "task", id: "T1", title: "第一步", state: "todo" };
      const blocked = t("common.store.blockCycle", {
        blocked: "C2",
        blocker: "C1",
        chain: "C1 ← C2 ← C1",
      });
      expect(await at("for=C2&kind=blockedBy")).toEqual([200, [t1, { ...c1, blocked }]]);
      expect(await at("for=C2&kind=links")).toEqual([200, [t1, c1]]);
    });

    it("can still be changed when finished and locked", async () => {
      const pencils = async (path: string) =>
        (await get(`/${FAKE_ID}${path}`)).html.split("lucide-pencil").length - 1;
      const counts = async () => [await pencils("/cards/C1"), await pencils("/tasks/T1")];
      expect(await counts()).toEqual([3, 2]);
      for (const table of ["cards", "tasks"])
        db.prepare(`UPDATE ${table} SET state = 'done', locked = 1`).run();
      expect(await counts()).toEqual([3, 2]);
    });
  });

  describe("sidebar", () => {
    /** 取侧栏里选中的几项的文字 */
    const current = (html: string) =>
      [...html.matchAll(/<a[^>]*aria-current="page"[^>]*>(.*?)<\/a>/gs)].map((match) =>
        (match[1] ?? "").replace(/<[^>]+>/g, ""),
      );

    beforeEach(() => {
      createTask(db, project.root, { cardId: "C1", title: "第一步" }, "zh-CN");
      createVersion(db, project.root, { type: "z", gates: [] });
    });

    it.each([
      ["/tasks/T1", ["T1 第一步"]],
      ["/versions/v1", ["V1"]],
      ["/cards/c1", ["C1登录页改版"]],
      ["/cards/C1/checks/new", ["C1登录页改版"]],
      ["/cards/C1/doc?path=/not/listed.md", ["C1登录页改版"]],
      ["/project", []],
    ])("has a tree at %s, with one item current at most", async (path, items) => {
      const { html } = await get(`/${FAKE_ID}${path}`);
      expect(sidebar(html)).toMatch(/\|(C1|Versions)\|/);
      expect(current(html)).toEqual(items);
    });

    it("marks the open document instead of the task it belongs to", async () => {
      const { handoff } = taskPaths(project.root, "C1", "T1");
      const { html } = await get(`/${FAKE_ID}/tasks/T1/doc?path=${encodeURIComponent(handoff)}`);
      expect(current(html)).toEqual([t("web.tree.handoff")]);
    });

    it.each(["", "/inbox", "/pool", "/tasks", "/settings"])("has no tree at %s", async (path) => {
      const { html } = await get(`/${FAKE_ID}${path}`);
      expect(sidebar(html)).toContain("|test|");
      // 树上面有一条线, 没有树时只剩使用文档上面那一条
      expect(html.match(/data-sidebar="separator"/g)).toHaveLength(1);
      expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    });

    it("keeps the page when only the tree cannot be read", async () => {
      createTask(db, project.root, { cardId: "C1", title: "第二步" }, "zh-CN");
      writeFileSync(taskPaths(project.root, "C1", "T2").json, "{}");
      const page = await get(`/${FAKE_ID}/tasks/T1`);
      expect([page.status, heading(page.html)]).toEqual([200, "第一步"]);
      expect(sidebar(page.html)).toContain(t("common.invalidFile", { file: "task.json" }));
    });
  });

  describe("errors", () => {
    it("says the project does not exist", async () => {
      const page = await get("/00000000/cards/C1");
      expect([page.status, heading(page.html)]).toEqual([404, t("web.error.projectNotFound")]);
      expect(sidebar(page.html)).toBeUndefined();
    });

    it.each([
      ["cards/c9999", "C9999"],
      ["tasks/T9", "T9"],
      ["versions/V9", "V9"],
    ])("names the missing id at %s", async (path, id) => {
      const page = await get(`/${FAKE_ID}/${path}`);
      expect([page.status, heading(page.html)]).toEqual([404, t("web.error.notFound", { id })]);
      expect(sidebar(page.html)).toContain("|test|");
    });

    it("names the file and what is wrong in it", async () => {
      const file = cardPaths(project.root, "C1").json;
      writeFileSync(file, "{}");
      const page = await get(`/${FAKE_ID}/cards/C1`);
      expect([page.status, heading(page.html)]).toEqual([
        500,
        t("common.invalidFile", { file: "card.json" }),
      ]);
      for (const text of [file, "title", t("common.json.required")]) {
        expect(page.html).toContain(`>${text}<`);
      }
      expect(sidebar(page.html)).toContain("|test|");
    });

    it("has no sidebar when project.json is broken", async () => {
      const file = cairnPaths(project.root).project;
      writeFileSync(file, "{");
      const page = await get(`/${FAKE_ID}/cards/C1`);
      expect([page.status, heading(page.html)]).toEqual([
        500,
        t("common.invalidFile", { file: "project.json" }),
      ]);
      expect(page.html).toContain(`>${file}<`);
      expect(sidebar(page.html)).toBeUndefined();
    });

    it("shows the original message of anything else", async () => {
      db.close();
      writeFileSync(cairnPaths(project.root).db, "not a database\n".repeat(100));
      const page = await get(`/${FAKE_ID}/cards/C1`);
      expect([page.status, heading(page.html)]).toEqual([500, t("web.error.unexpected")]);
      expect(page.html).toContain(">file is not a database<");
      expect(sidebar(page.html)).toContain("|test|");
      // 不开库的页面照常
      expect((await get(`/${FAKE_ID}/settings`)).status).toBe(200);
      // 新建版本的弹框拿这个写原因
      const response = await fetch(`${url}/${FAKE_ID}/new-version`);
      expect([response.status, await response.json()]).toEqual([
        500,
        { kind: "unexpected", message: "file is not a database" },
      ]);
    });

    it("says the page does not exist", async () => {
      const page = await get(`/${FAKE_ID}/nothing/here`);
      expect([page.status, heading(page.html)]).toEqual([404, t("web.error.pageNotFound")]);
    });

    it("closes the database, and lets redirects and data() through", async () => {
      const args = { params: { project: FAKE_ID } } as unknown as LoaderFunctionArgs;
      let opened: Db | undefined;
      const thrown = async (error: unknown) =>
        withProject(args, (ctx) => {
          opened = ctx.db;
          throw error;
        }).catch((caught: unknown) => caught);

      const moved = redirect("/");
      expect(await thrown(moved)).toBe(moved);
      const refused = data("no", { status: 409 });
      expect(await thrown(refused)).toBe(refused);
      expect(await thrown(new Error("boom"))).toEqual(
        data({ kind: "unexpected", message: "boom" }, { status: 500 }),
      );
      expect(opened?.open).toBe(false);
      // 要等的操作做完才关
      const openAfterWaiting = await withProject(args, async (ctx) => {
        await Promise.resolve();
        return ctx.db.open;
      });
      expect(openAfterWaiting).toBe(true);
    });
  });

  describe("language and appearance", () => {
    /** 取 <html> 标签 */
    const htmlTag = (html: string) => /<html[^>]*>/.exec(html)?.[0];

    it("switches with the output language on the next request, 404 pages too", async () => {
      const before = await get(`/${FAKE_ID}`);
      expect([htmlTag(before.html), heading(before.html)]).toEqual([
        '<html lang="en">',
        "Overview",
      ]);
      setLanguage("zh-CN");
      const after = await get(`/${FAKE_ID}`);
      expect([htmlTag(after.html), heading(after.html)]).toEqual(['<html lang="zh-CN">', "现状"]);
      expect(heading((await get("/00000000")).html)).toBe("项目不存在");
    });

    it("writes dark into the page, and decides by script only when following the system", async () => {
      const script = "matchMedia";
      const system = (await get("/")).html;
      expect(htmlTag(system)).toBe('<html lang="en">');
      expect(system).toContain(script);
      // 排在样式前面, 不等样式下载完就执行
      expect(system.indexOf(script)).toBeLessThan(system.indexOf('rel="stylesheet"'));

      setAppearance("dark");
      const dark = (await get("/")).html;
      expect(htmlTag(dark)).toBe('<html lang="en" class="dark">');
      expect(dark).not.toContain(script);

      setAppearance("light");
      const light = (await get("/")).html;
      expect(htmlTag(light)).toBe('<html lang="en">');
      expect(light).not.toContain(script);
    });
  });
});

/** 找一个现在空着的端口 */
function freePort(): Promise<number> {
  return new Promise((resolve) => {
    const probe = createTcpServer().listen(0, "127.0.0.1", () => {
      const { port } = probe.address() as AddressInfo;
      probe.close(() => resolve(port));
    });
  });
}
