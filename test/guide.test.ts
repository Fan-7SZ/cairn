import { describe, expect, it } from "vitest";
import {
  findGuideSection,
  GUIDE_END,
  GUIDE_START,
  guideAppendix,
  removeGuideSection,
  replaceGuideSection,
  sameGuideSection,
} from "../src/domain/guide.ts";

// 说明文件里 cairn 一节的纯函数: 怎么找、和模板比、替换、追加
// 标记写死, 不从代码里取; 测试里的模板是假的, 只要形状对

const START = "<!-- cairn:start -->";
const END = "<!-- cairn:end -->";

/** 假模板: 和真模板一样前后各一行标记、以换行结尾 */
const TEMPLATE = `${START}\n## cairn\n\nnew\n${END}\n`;

/** 按行拼文字, 每行后面一个 \n */
const text = (...lines: string[]) => lines.map((line) => `${line}\n`).join("");

describe("guide markers", () => {
  it("are the cairn:start and cairn:end comment lines", () => {
    expect(GUIDE_START).toBe(START);
    expect(GUIDE_END).toBe(END);
  });
});

describe("findGuideSection", () => {
  it("finds nothing without markers, an untagged ## cairn included", () => {
    expect(findGuideSection("")).toEqual({ kind: "none" });
    expect(findGuideSection(text("# shop", "", "## cairn", "old"))).toEqual({ kind: "none" });
  });

  it("returns the line numbers of one pair, both marker lines included", () => {
    expect(findGuideSection(text("# shop", START, "## cairn", END, "mine"))).toEqual({
      kind: "found",
      start: 1,
      end: 3,
    });
  });

  it("takes only the first pair when there are several", () => {
    expect(findGuideSection(text(START, "a", END, "x", START, "b", END))).toEqual({
      kind: "found",
      start: 0,
      end: 2,
    });
  });

  it("takes the first end after the first start, not the last one", () => {
    expect(findGuideSection(text(START, "a", END, END))).toEqual({
      kind: "found",
      start: 0,
      end: 2,
    });
  });

  it("is unclosed when a start has no end after it", () => {
    expect(findGuideSection(text("# shop", START, "## cairn"))).toEqual({ kind: "unclosed" });
    expect(findGuideSection(text(END, START, "## cairn"))).toEqual({ kind: "unclosed" });
  });

  it("finds nothing when there is only an end", () => {
    expect(findGuideSection(text("# shop", END, "mine"))).toEqual({ kind: "none" });
  });

  it("skips an end before the start", () => {
    expect(findGuideSection(text(END, START, "a", END))).toEqual({
      kind: "found",
      start: 1,
      end: 3,
    });
  });

  it("does not count a marker with other text before or after it on the line", () => {
    expect(findGuideSection(text(` ${START}`, "a", END))).toEqual({ kind: "none" });
    expect(findGuideSection(text(`x${START}`, "a", END))).toEqual({ kind: "none" });
    expect(findGuideSection(text(`${START} x`, "a", END))).toEqual({ kind: "none" });
    expect(findGuideSection(text(START, "a", `${END} x`))).toEqual({ kind: "unclosed" });
    expect(findGuideSection(text(START, "a", `- ${END}`))).toEqual({ kind: "unclosed" });
  });

  it("counts a marker with trailing spaces or \\r", () => {
    expect(findGuideSection(`x\r\n${START}  \r\na\r\n${END}\t\r\ny\r\n`)).toEqual({
      kind: "found",
      start: 1,
      end: 3,
    });
  });

  it("finds a section that ends the file without a newline", () => {
    expect(findGuideSection(`x\n${START}\na\n${END}`)).toEqual({ kind: "found", start: 1, end: 3 });
  });
});

describe("sameGuideSection", () => {
  it("compares the section with the template minus its last newline", () => {
    const file = `# shop\n\n${TEMPLATE}\nmine\n`;
    expect(sameGuideSection(file, { start: 2, end: 6 }, TEMPLATE)).toBe(true);
  });

  it("is the same for a section at the very end without a newline", () => {
    expect(sameGuideSection(TEMPLATE.slice(0, -1), { start: 0, end: 4 }, TEMPLATE)).toBe(true);
  });

  it("differs when one line differs", () => {
    const file = text(START, "## cairn", "", "old", END);
    expect(sameGuideSection(file, { start: 0, end: 4 }, TEMPLATE)).toBe(false);
  });

  it("differs on trailing spaces or \\r inside the section", () => {
    const spaces = text(START, "## cairn", "", "new", `${END} `);
    expect(sameGuideSection(spaces, { start: 0, end: 4 }, TEMPLATE)).toBe(false);
    const crlf = TEMPLATE.replaceAll("\n", "\r\n");
    expect(sameGuideSection(crlf, { start: 0, end: 4 }, TEMPLATE)).toBe(false);
  });

  it("differs when the section is longer or shorter than the template", () => {
    expect(
      sameGuideSection(
        text(START, "## cairn", "", "new", "more", END),
        { start: 0, end: 5 },
        TEMPLATE,
      ),
    ).toBe(false);
    expect(sameGuideSection(text(START, "## cairn", END), { start: 0, end: 2 }, TEMPLATE)).toBe(
      false,
    );
  });
});

describe("replaceGuideSection", () => {
  it("swaps only the section lines and keeps everything around it byte for byte", () => {
    const before = "# shop\r\n\r\n  mine  \n";
    const after = "\n\ntail\t\n";
    const file = `${before}${START}\n## cairn\nold\n${END}\n${after}`;
    expect(replaceGuideSection(file, { start: 3, end: 6 }, TEMPLATE)).toBe(
      `${before}${TEMPLATE}${after}`,
    );
  });

  it("keeps a missing newline at the end of the file", () => {
    expect(replaceGuideSection(`x\n${START}\nold\n${END}`, { start: 1, end: 3 }, TEMPLATE)).toBe(
      `x\n${TEMPLATE.slice(0, -1)}`,
    );
  });

  it("replaces the whole section, \\r on its marker lines included", () => {
    expect(
      replaceGuideSection(`${START}\r\nold\r\n${END}\r\nmine\r\n`, { start: 0, end: 2 }, TEMPLATE),
    ).toBe(`${TEMPLATE}mine\r\n`);
  });

  it("leaves later pairs alone", () => {
    const file = text(START, "a", END, START, "b", END);
    expect(replaceGuideSection(file, { start: 0, end: 2 }, TEMPLATE)).toBe(
      `${TEMPLATE}${text(START, "b", END)}`,
    );
  });
});

describe("removeGuideSection", () => {
  /** 找到 cairn 一节再删掉 */
  function remove(original: string): string {
    const section = findGuideSection(original);
    if (section.kind !== "found") throw new Error(section.kind);
    return removeGuideSection(original, section);
  }

  it("drops both marker lines and what is between, the other lines byte for byte", () => {
    expect(remove(`# shop\r\n\n前面\n${TEMPLATE}后面\n\nend`)).toBe(
      "# shop\r\n\n前面\n后面\n\nend",
    );
  });

  it("keeps the blank line before the section", () => {
    expect(remove(`# shop\n\n${TEMPLATE}`)).toBe("# shop\n\n");
  });

  it("leaves nothing of a file that is only the section", () => {
    expect(remove(TEMPLATE)).toBe("");
  });

  it("removes only the first pair", () => {
    expect(remove(TEMPLATE + TEMPLATE)).toBe(TEMPLATE);
  });
});

describe("guideAppendix", () => {
  it("is just the template for an empty file", () => {
    expect(guideAppendix("", TEMPLATE)).toBe(TEMPLATE);
  });

  it("leaves one blank line after text that ends with a newline", () => {
    expect(guideAppendix("# shop\n", TEMPLATE)).toBe(`\n${TEMPLATE}`);
  });

  it("adds the missing newline before the blank line", () => {
    expect(guideAppendix("# shop", TEMPLATE)).toBe(`\n\n${TEMPLATE}`);
  });
});
