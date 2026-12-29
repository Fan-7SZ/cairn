import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { linkedFiles } from "../src/web/app/load.server.ts";

// 一页的条目和 md 里写到的路径, 哪些是真有的文件

let dir: string;
let file: string;

beforeEach(() => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "cairn-linked-")));
  file = join(dir, "讨论.md");
  writeFileSync(file, "");
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("the files written in the items of a list", () => {
  it("are the ones that exist, each once", () => {
    const other = join(dir, "b.txt");
    writeFileSync(other, "");
    const items = [
      file,
      `对照 ${file}「第 2 节」，和 ${other}。`,
      { tag: "手测", text: `看 ${file}` },
    ];
    expect(linkedFiles({ items })).toEqual([file, other]);
  });

  it("leave out what is not there, folders and web addresses", () => {
    mkdirSync(join(dir, "folder"));
    const items = [
      "打开 /posts/1 返回 404",
      join(dir, "没有.md"),
      join(dir, "folder"),
      `https://example.com${file}`,
    ];
    expect(linkedFiles({ items })).toEqual([]);
  });

  it("leave out a path that cannot be a file, instead of failing", () => {
    const tooLong = join(dir, "很长的一句话".repeat(50));
    expect(linkedFiles({ items: [`${file}/下面`, tooLong] })).toEqual([]);
  });
});

describe("the files written in a document", () => {
  it("are the ones that are a whole piece of inline code", () => {
    expect(linkedFiles({ md: `看 \`${file}\`，\`/posts/1\`` })).toEqual([file]);
    expect(linkedFiles({ md: `看 \`\` ${file} \`\`` })).toEqual([file]);
    expect(linkedFiles({ md: `看 ${file}，\`cat ${file}\`` })).toEqual([]);
  });

  it("are found after a code block with a single backtick in it", () => {
    const md = `\`\`\`sh\necho "\`"\n\`\`\`\n\n看 \`${file}\`\n`;
    expect(linkedFiles({ md })).toEqual([file]);
  });
});
