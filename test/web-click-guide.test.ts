import "./utils/dom.ts";
import { readdirSync, readFileSync } from "node:fs";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { buildProgram } from "../src/cli/program.ts";
import { type ConfigurableCommand, DEFAULTS } from "../src/domain/permissions.ts";
import { changeSettings } from "../src/services/config.ts";
import { initI18n, type Language, t } from "../src/utils/i18n.ts";
import { FAKE_ID } from "./utils/fake-init.ts";
import { closeWeb, openWeb } from "./utils/web-app.tsx";
import { fakeWebProject, type WebProject } from "./utils/web-project.ts";

// 使用文档: 两种语言的内容齐不齐, 每张图的浅色和深色, 终端命令和真的命令对不对得上, 目录标出看到哪一节

let project: WebProject;

beforeEach(() => {
  project = fakeWebProject();
});

afterEach(() => {
  closeWeb();
  project.cleanup();
  initI18n("en");
});

const openGuide = (language: Language) => {
  changeSettings(project.home, FAKE_ID, { levels: {}, languages: { output: language } });
  initI18n(language);
  return openWeb("/guide");
};

const all = (selector: string) => [...document.querySelectorAll<HTMLElement>(`main ${selector}`)];
/** 左边一列的目录和正文上面的目录框, 照先后 */
const outlines = () => screen.getAllByRole("navigation", { name: t("web.guide.contents") });
const linksOf = (outline: HTMLElement) => within(outline).getAllByRole("link");
const headings = () => all("article :is(h2, h3)");

const IMAGES = new URL("../src/web/app/guide/images/", import.meta.url);

/** 列出图片文件夹里的文件, 按内容找 */
const files = new Map(
  readdirSync(IMAGES, { recursive: true, encoding: "utf8" })
    .filter((file) => file.includes("."))
    .map((file) => [readFileSync(new URL(file, IMAGES)).toString("base64"), file]),
);

/** 取一张图是图片文件夹里的哪个文件; 小的 SVG 被 Vite 直接写进地址里 */
function fileOf({ src }: HTMLImageElement): string {
  const [head = "", data = ""] = src.split("base64,");
  return files.get(data) ?? head.split("/images/")[1] ?? src;
}

/** 读终端命令几张表的每一行; 占位换成 <>, 引号里的字也是占位 */
function commandRows() {
  return all("tbody tr")
    .map((row) => [...row.querySelectorAll("td")].map((cell) => cell.textContent ?? ""))
    .filter(([command]) => command?.startsWith("cairn "))
    .map(([command = "", , who = ""]) => ({
      command: command.replace("cairn ", "").replace(/<[^>]+>|"[^"]+"/g, "<>"),
      who,
    }));
}

/** 读每段对话: 照先后是谁说的, 说的时候做过哪些事, 每件是工具名和内容 */
const conversations = () =>
  all("[data-slot=conversation]").map((conversation) =>
    [...conversation.querySelectorAll("dt")].map((speaker) => ({
      speaker: speaker.textContent,
      steps: [...(speaker.nextElementSibling?.querySelectorAll("li") ?? [])].map((step) =>
        [...step.children].map((part) => part.textContent),
      ),
    })),
  );

/** 照命令树写出一条命令和它的参数, 没有这条命令时是 undefined */
function realCommand(words: string[]): string | undefined {
  const command = words.reduce(
    (parent, word) => parent?.commands.find((sub) => sub.name() === word),
    buildProgram(project.home) as ReturnType<typeof buildProgram> | undefined,
  );
  return command && [...words, ...command.registeredArguments.map(() => "<>")].join(" ");
}

/** 说默认时谁能执行一条命令; init、config 不能设, 固定只有用户能跑 */
function runsBy(command: string): "user" | "both" {
  if (command === "init" || command === "config") return "user";
  return DEFAULTS[command as ConfigurableCommand] === "deny" ? "user" : "both";
}

const WHO = {
  "zh-CN": { user: "仅你", both: "你和 agent" },
  en: { user: "Only you", both: "You and agents" },
};

describe.each(["zh-CN", "en"] as const)("the user guide in %s", (language) => {
  it("has every chapter, section, callout, image and conversation", async () => {
    await openGuide(language);
    expect(document.title).toBe(t("web.page.guide"));
    expect(all("h1").map((title) => title.textContent)).toEqual(["cairn"]);
    expect(all("h2")).toHaveLength(4);
    expect(all("h3")).toHaveLength(21);
    expect(all("h4")).toHaveLength(4);
    expect(all("[data-slot=callout]")).toHaveLength(7);
    expect(all("[data-slot=conversation]")).toHaveLength(4);
    expect(all("table")).toHaveLength(9);
    expect(screen.queryByRole("alert")).toBeNull();
    // 没有侧栏
    expect(screen.queryByRole("link", { name: t("web.page.inbox") })).toBeNull();
  });

  it("has a light and a dark file for each of the 16 images, with the same description", async () => {
    await openGuide(language);
    const images = all("img") as HTMLImageElement[];
    const shown = images.filter((image) => image.classList.contains("dark:hidden"));
    const dark = images.filter((image) => image.classList.contains("dark:block"));
    expect(images).toHaveLength(32);
    expect(shown).toHaveLength(16);
    expect(shown.map(fileOf)).toEqual(shown.map(() => expect.stringMatching(/-light\./)));
    expect(dark.map(fileOf)).toEqual(
      shown.map((image) => fileOf(image).replace("-light.", "-dark.")),
    );
    expect(new Set(shown.map(fileOf)).size).toBe(16);
    expect(shown.every((image) => image.alt !== "")).toBe(true);
    expect(dark.map((image) => image.alt)).toEqual(shown.map((image) => image.alt));
    // 例子的 8 张两种语言一样, 其余的是自己这种语言的
    const names = shown.map(fileOf);
    expect(names.filter((file) => file.startsWith(`${language}/`))).toHaveLength(8);
    expect(names.filter((file) => file.startsWith("case-"))).toHaveLength(8);
  });

  it("lists every heading in both outlines, in the same words", async () => {
    await openGuide(language);
    const expected = headings().map(({ id, textContent }) => [`/guide#${id}`, textContent]);
    expect(expected).toHaveLength(25);
    expect(outlines()).toHaveLength(2);
    for (const outline of outlines()) {
      const links = linksOf(outline);
      expect(links.map((link) => [link.getAttribute("href"), link.textContent])).toEqual(expected);
    }
  });

  it("lists terminal commands that exist, with their arguments and who can run them", async () => {
    await openGuide(language);
    const rows = commandRows();
    expect(rows).toHaveLength(41);
    const expected = rows.map(({ command }) => {
      const words = command.split(" ").filter((word) => word !== "<>");
      return { command: realCommand(words), who: WHO[language][runsBy(words.join(" "))] };
    });
    expect(rows).toEqual(expected);
  });

  it("opens links to other sites in a new tab", async () => {
    await openGuide(language);
    const links = all("article a");
    expect(links.map((link) => link.textContent)).toEqual(["grill-me", "RomVer", "grill-me"]);
    expect(links.every((link) => link.getAttribute("target") === "_blank")).toBe(true);
  });
});

it("uses the same English IDs in both languages", async () => {
  await openGuide("zh-CN");
  const ids = headings().map(({ id }) => id);
  closeWeb();
  await openGuide("en");
  expect(headings().map(({ id }) => id)).toEqual(ids);
  expect(new Set(ids).size).toBe(25);
  for (const id of ids) expect(id).toMatch(/^[a-z0-9-]+$/);
});

it("lists the same terminal commands in both languages, in the same order", async () => {
  await openGuide("zh-CN");
  const commands = commandRows().map(({ command }) => command);
  closeWeb();
  await openGuide("en");
  expect(commandRows().map(({ command }) => command)).toEqual(commands);
  expect(new Set(commands).size).toBe(41);
});

it("has the same speakers and steps in the 4 conversations in both languages", async () => {
  await openGuide("zh-CN");
  const chinese = conversations();
  closeWeb();
  await openGuide("en");
  expect(conversations()).toEqual(chinese);
  const round = ["You", "Agent"];
  expect(chinese.map((turns) => turns.map(({ speaker }) => speaker))).toEqual([
    [...round, ...round, ...round],
    [...round, ...round, ...round],
    round,
    round,
  ]);
  const steps = chinese.flat().flatMap((turn) => turn.steps);
  expect(steps).toHaveLength(22);
  expect(steps[0]).toEqual(["Skill", "cairn-guide"]);
});

describe("the outline of the user guide", () => {
  // jsdom 不排版: 每个标题隔 1000px, 滚到哪由测试给
  let scrolled = 0;

  const scrollTo = (y: number) => {
    scrolled = y;
    Object.defineProperty(window, "scrollY", { value: y, configurable: true });
    act(() => void window.dispatchEvent(new Event("scroll")));
  };
  const current = () =>
    outlines().map((outline) =>
      within(outline)
        .queryAllByRole("link", { current: "location" })
        .map((link) => link.getAttribute("href")),
    );

  afterEach(() => scrollTo(0));

  it("marks nothing above the first chapter, then the section being read", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      const index = headings().indexOf(this as HTMLElement);
      return new DOMRect(0, (index + 1) * 1000 - scrolled, 0, 0);
    });
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(30_000);
    const app = await openGuide("en");
    expect(current()).toEqual([[], []]);
    scrollTo(1960);
    const second = ["/guide#decide-what-to-build"];
    expect(current()).toEqual([second, second]);
    // 点了以后正文上面的目录框不自己收起
    const box = document.querySelector("details") as HTMLDetailsElement;
    expect(box.open).toBe(false);
    box.open = true;
    await app.user.click(within(box).getByRole("link", { name: "Reference" }));
    await waitFor(() => expect(app.url()).toBe("/guide#reference"));
    expect(box.open).toBe(true);
  });

  it("scrolls only the outline on the left to the current section, not the page", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (
      this: Element,
    ) {
      return new DOMRect(0, headings().indexOf(this as HTMLElement) * 1000 - scrolled, 0, 0);
    });
    vi.spyOn(document.documentElement, "scrollHeight", "get").mockReturnValue(30_000);
    await openGuide("en");
    const revealed: Element[] = [];
    vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
      revealed.push(this);
    });
    scrollTo(2000);
    expect(revealed).toEqual([linksOf(outlines()[0] as HTMLElement)[2]]);
  });
});
