import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createMemoryRouter, type LoaderFunctionArgs, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import {
  cairnPaths,
  cardPaths,
  globalDataPaths,
  taskPaths,
  versionPaths,
} from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { readDoc } from "../src/web/app/doc.server.ts";
import { docUrl, imageUrl } from "../src/web/app/files.ts";
import DocPage, { loader } from "../src/web/app/routes/doc.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 读文档页: 文件认成哪一种, 页头写什么, 每种文件显示什么、有哪个按钮

describe("which kind a file is", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-doc-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true });
  });

  /** 写一个文件再读 */
  const read = (name: string, content: string | Buffer) => {
    const file = join(dir, name);
    writeFileSync(file, content);
    return readDoc(file);
  };

  it("missing: nothing is there", () => {
    expect(readDoc(join(dir, "gone.md"))).toEqual({ kind: "missing" });
    expect(readDoc(join(dir, "gone.png"))).toEqual({ kind: "missing" });
  });

  it.each(["a.png", "a.jpg", "a.jpeg", "a.gif", "a.svg", "a.webp", "a.PNG"])("image: %s", (name) =>
    expect(read(name, "")).toEqual({ kind: "image" }),
  );

  it("markdown: .md with text in it", () => {
    expect(read("a.md", "# 一\n")).toEqual({ kind: "markdown", text: "# 一\n" });
    expect(read("a.MD", "\uFEFF# 一")).toEqual({ kind: "markdown", text: "# 一" });
  });

  it("text: any other text, as it is", () => {
    const text = "if (a) {\n\tb();\r\n}\n";
    for (const name of ["a.ts", "a.sh", "png", "没有扩展名"]) {
      expect(read(name, text)).toEqual({ kind: "text", text });
    }
    expect(read("empty", "")).toEqual({ kind: "text", text: "" });
    // 开头 8KB 正好断在一个字中间
    const long = `a${"字".repeat(5000)}`;
    expect(read("long.txt", long)).toEqual({ kind: "text", text: long });
  });

  it("unknown: a zero byte, GBK, an unlisted image format, a folder", () => {
    expect(read("a.zip", Buffer.from("PK\0\0"))).toEqual({ kind: "unknown" });
    expect(read("a.md", Buffer.from("a\0b"))).toEqual({ kind: "unknown" });
    expect(read("gbk.txt", Buffer.from([0xd6, 0xd0, 0xce, 0xc4]))).toEqual({ kind: "unknown" });
    expect(read("a.tiff", Buffer.from("II*\0"))).toEqual({ kind: "unknown" });
    mkdirSync(join(dir, "folder.png"));
    expect(readDoc(join(dir, "folder.png"))).toEqual({ kind: "unknown" });
  });
});

describe("the document page", () => {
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
    createCard(db, fake.root, { type: "story", title: "登录页改版" });
    createTask(db, fake.root, { cardId: "C1", title: "第一步" }, "en");
    createVersion(db, fake.root, { type: "y", gates: [] });
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  type Owner = { card?: string; task?: string; version?: string };

  /** 拼出所属页的地址 */
  const ownerUrl = ({ card, task, version }: Owner) => {
    if (card) return `/${FAKE_ID}/cards/${card}`;
    if (task) return `/${FAKE_ID}/tasks/${task}`;
    return version ? `/${FAKE_ID}/versions/${version}` : `/${FAKE_ID}/project`;
  };

  const load = (owner: Owner, path: string) =>
    loader({
      params: { project: FAKE_ID, ...owner },
      request: new Request(`http://127.0.0.1${docUrl(ownerUrl(owner), path)}`),
    } as unknown as LoaderFunctionArgs);

  /** 画出整页, 文字之间用竖线隔开 */
  const page = async (owner: Owner, path: string) => {
    const loaderData = { doc: await load(owner, path) };
    const routes = [{ id: "doc", path: "/:project/*", loader, Component: DocPage }];
    const router = createMemoryRouter(routes, {
      initialEntries: [docUrl(ownerUrl(owner), path)],
      hydrationData: { loaderData },
    });
    const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
    return { html, text: html.replace(/<[^>]+>/g, "|").replace(/\|[\n|]*/g, "|") };
  };

  /** 写一个文件, 返回路径 */
  const makeFile = (name: string, content: string | Buffer) => {
    const file = join(fake.base, name);
    writeFileSync(file, content);
    return file;
  };

  const editor = t("web.file.openInEditor");
  const folder = t("web.file.showInFolder");

  describe("header", () => {
    /** 取标签页标题, 和正文之前的字 */
    const header = async (owner: Owner, path: string) => {
      const { html, text } = await page(owner, path);
      expect(html).toContain(`href="${ownerUrl(owner)}"`);
      return text.slice(1).split(`|${t("web.tree.fileNotFound")}|`)[0];
    };

    it("names the two documents of a Task, and other files by their file name", async () => {
      const { handoff, implementation } = taskPaths(fake.root, "C1", "T1");
      rmSync(handoff);
      const handoffName = t("web.tree.handoff");
      const implementationName = t("web.tree.implementation");
      expect(await header({ task: "T1" }, handoff)).toBe(`T1 ${handoffName}|T1|${handoffName}`);
      expect(await header({ task: "T1" }, implementation)).toBe(
        `T1 ${implementationName}|T1|${implementationName}`,
      );
      expect(await header({ task: "T1" }, "/tmp/x/a.md")).toBe("T1 a.md|T1|a.md");
      expect(await header({ card: "C1" }, handoff)).toBe("C1 handoff.md|C1|handoff.md");
      const project = t("web.page.project");
      expect(await header({}, "/tmp/x/a.md")).toBe(`${project} a.md|${project}|a.md`);
    });

    it("names the changelog only once the version is released", async () => {
      const { release } = versionPaths(fake.root, "V1");
      expect(await header({ version: "V1" }, release)).toBe("V1 release.md|V1|release.md");
      db.prepare("UPDATE versions SET number = '0.1.0', released_at = '2026-12-25'").run();
      const changelog = t("web.section.changelog");
      expect(await header({ version: "V1" }, release)).toBe(
        `0.1.0 ${changelog}|0.1.0|${changelog}`,
      );
    });

    it("shows the description the owner gives it, from each kind of owner", async () => {
      const path = "/tmp/x/a.md";
      const materials = [{ source: path }, { source: path, description: "看第 2 节" }];
      const { json: card } = cardPaths(fake.root, "C1");
      const { json: task } = taskPaths(fake.root, "C1", "T1");
      const { json: version } = versionPaths(fake.root, "V1");
      const { project } = cairnPaths(fake.root);
      const files: [Owner, string, string][] = [
        [{ card: "C1" }, card, "C1"],
        [{ task: "T1" }, task, "T1"],
        [{ version: "V1" }, version, "V1"],
        [{}, project, t("web.page.project")],
      ];
      for (const [owner, file, name] of files) {
        expect(await header(owner, path)).toBe(`${name} a.md|${name}|a.md`);
        const content = JSON.parse(readFileSync(file, "utf8"));
        writeFileSync(file, JSON.stringify({ ...content, materials }));
        expect(await header(owner, path)).toBe(`${name} a.md|${name}|a.md|看第 2 节`);
      }
    });
  });

  it("shows a document with an outline, or without one when it has no headings", async () => {
    const path = makeFile("a.md", "# 一\n\n## 安装\n\n字");
    const { html, text } = await page({ card: "C1" }, path);
    expect(text).toContain(`|${editor}|一|安装|字|${t("web.doc.outline")}|安装|`);
    expect(html).toContain(`href="${docUrl(ownerUrl({ card: "C1" }), path)}#%E5%AE%89%E8%A3%85"`);
    const without = await page({ card: "C1" }, makeFile("b.md", "# 一\n\n字"));
    expect(without.text).toContain(`|${editor}|一|字|`);
    expect(without.html).not.toContain(t("web.doc.outline"));
  });

  it("shows other text as it is, with the editor button", async () => {
    const { html, text } = await page({ card: "C1" }, makeFile("a.ts", "# a\n  b--;\n"));
    const lines = [...html.matchAll(/"code-block-line-content"[^>]*>([^<]*)</g)];
    expect(lines.map(([, line]) => line)).toEqual(["# a", "  b--;"]);
    expect(text).toContain(`|${editor}|`);
    expect(text).not.toContain(`|${folder}|`);
  });

  it("shows an image, with no button", async () => {
    const path = makeFile("a.png", "");
    const { html, text } = await page({ card: "C1" }, path);
    expect(html).toContain(`src="${imageUrl(path)}"`);
    expect(text).not.toContain(`|${editor}|`);
    expect(text).not.toContain(`|${folder}|`);
  });

  it("only shows in folder what it cannot display", async () => {
    const { text } = await page({ card: "C1" }, makeFile("a.zip", Buffer.from("PK\0")));
    expect(text).toContain(`|a.zip|${t("web.file.unknownFormat")}|${folder}|`);
    expect(text).not.toContain(`|${editor}|`);
  });

  it("says a file is not there, with its path and no button", async () => {
    const { text } = await page({ card: "C1" }, "/tmp/gone/a.md");
    expect(text).toMatch(new RegExp(`\\|${t("web.tree.fileNotFound")}\\|/tmp/gone/a\\.md\\|$`));
    expect(text).not.toContain(`|${editor}|`);
    expect(text).not.toContain(`|${folder}|`);
  });

  it("keeps the tree of the owner for the sidebar", async () => {
    const data = await load({ card: "C1" }, "/tmp/a.md");
    expect(data).toHaveProperty("tree");
  });
});
