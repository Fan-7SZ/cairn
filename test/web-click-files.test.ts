import "./utils/dom.ts";
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cardPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { docUrl } from "../src/web/app/files.ts";
import { closeWeb, inSection, openWeb, rowsOf } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject, webUrl } from "./utils/web-project.ts";

// 列表和文档里写到的路径: 文件在时能点, 不在时照原文写, 移走、移回来跟着变

let project: WebProject;
let file: string;

beforeEach(() => {
  project = fakeWebProject();
  file = join(project.root, "plan.md");
  writeFileSync(file, "# 计划\n");
});

afterEach(() => {
  closeWeb();
  project.cleanup();
});

const main = () => within(screen.getByRole("main"));
/** 等到换成 plan.md 那一页; 换文档时 main 整个换掉, 每次重新找 */
const seePlan = () => waitFor(() => main().getByRole("heading", { name: "计划" }));

describe.each([
  { kind: "card", title: "web.section.acceptance" },
  { kind: "task", title: "web.section.verification" },
  { kind: "version", title: "web.section.criteria" },
] as const)("the list on the page of a $kind", ({ kind, title }) => {
  /** 建好这种对象, 写进几条, 返回它的地址 */
  function withItems(items: string[]): string {
    const version = project.version();
    const card = project.card("developing", { version });
    const task = project.task(card, "todo");
    const { json, field, url } = {
      card: { ...cardPaths(project.root, card), field: "acceptance", url: `/cards/${card}` },
      task: {
        ...taskPaths(project.root, card, task),
        field: "verification",
        url: `/tasks/${task}`,
      },
      version: {
        ...versionPaths(project.root, version),
        field: "criteria",
        url: `/versions/${version}`,
      },
    }[kind];
    const content = JSON.parse(readFileSync(json, "utf8"));
    writeFileSync(json, JSON.stringify({ ...content, [field]: items }));
    return webUrl(url);
  }

  const links = () =>
    inSection(t(title))
      .queryAllByRole("link")
      .map((link) => link.textContent);

  it("links the files that exist and writes the other paths as they are", async () => {
    const gone = join(project.root, "gone.md");
    const url = withItems([
      "打开 /posts/1 返回 404",
      file,
      `对照 ${file}「第 2 节」`,
      gone,
      "看 https://example.com/a",
    ]);
    const app = await openWeb(url);
    expect(rowsOf(t(title))).toEqual([
      "1打开 /posts/1 返回 404",
      "2plan.md",
      "3对照 plan.md「第 2 节」",
      `4${gone}`,
      "5看 https://example.com/a",
    ]);
    expect(links()).toEqual(["plan.md", "plan.md", "https://example.com/a"]);
    await app.user.click(inSection(t(title)).getAllByRole("link")[1] as HTMLElement);
    await waitFor(() => expect(app.url()).toBe(docUrl(url, file)));
    await seePlan();
  });

  it("follows a file that is moved away and back", async () => {
    const app = await openWeb(withItems([`对照 ${file}「第 2 节」`]));
    app.show();
    expect(links()).toEqual(["plan.md"]);
    renameSync(file, `${file}.bak`);
    await waitFor(() => expect(links()).toEqual([]));
    expect(rowsOf(t(title))).toEqual([`1对照 ${file}「第 2 节」`]);
    renameSync(`${file}.bak`, file);
    await waitFor(() => expect(links()).toEqual(["plan.md"]));
    expect(rowsOf(t(title))).toEqual(["1对照 plan.md「第 2 节」"]);
  });
});

describe("a document", () => {
  const docOf = (path: string) => docUrl(webUrl(`/cards/${project.card("pool")}`), path);
  const links = () =>
    main()
      .queryAllByRole("link")
      .map((link) => link.textContent)
      .filter((text) => text?.startsWith("/"));

  it("links the code that is a file that exists, also after a code block with a backtick", async () => {
    const gone = join(project.root, "gone.md");
    const doc = join(project.root, "讨论.md");
    writeFileSync(
      doc,
      `打开 \`/posts/1\` 返回 404，没有 \`${gone}\`\n\n\`\`\`sh\necho "\`"\n\`\`\`\n\n看 \`${file}\`\n`,
    );
    const app = await openWeb(docOf(doc));
    expect(links()).toEqual([file]);
    for (const path of ["/posts/1", gone]) {
      expect(main().getByText(path).closest("code")).not.toBeNull();
    }
    await app.user.click(main().getByRole("link", { name: file }));
    await seePlan();
  });

  it("follows a file that is moved away and back", async () => {
    const doc = join(project.root, "讨论.md");
    writeFileSync(doc, `看 \`${file}\`\n`);
    const app = await openWeb(docOf(doc));
    app.show();
    expect(links()).toEqual([file]);
    renameSync(file, `${file}.bak`);
    await waitFor(() => expect(links()).toEqual([]));
    renameSync(`${file}.bak`, file);
    await waitFor(() => expect(links()).toEqual([file]));
  });
});
