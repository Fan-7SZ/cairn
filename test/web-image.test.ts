import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { imageUrl } from "../src/web/app/files.ts";
import { loader } from "../src/web/app/routes/image.tsx";

// 取一张本地图片: 送哪几种, 带什么响应头, 别的都是 404

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "cairn-image-"));
});

afterEach(() => {
  rmSync(dir, { recursive: true });
});

const get = (path: string) =>
  loader({ request: new Request(`http://127.0.0.1${imageUrl(path)}`) } as LoaderFunctionArgs);

/** 放一个文件, 返回它的路径 */
const makeFile = (name: string, content: string | Buffer = "content") => {
  const file = join(dir, name);
  writeFileSync(file, content);
  return file;
};

describe("get a local image", () => {
  it.each([
    ["a.png", "image/png"],
    ["a.jpg", "image/jpeg"],
    ["a.jpeg", "image/jpeg"],
    ["a.gif", "image/gif"],
    ["a.svg", "image/svg+xml"],
    ["a.webp", "image/webp"],
    ["截图 #1 100%.PNG", "image/png"],
  ])("sends %s as %s", async (name, type) => {
    const content = Buffer.from([0x89, 0, 0xff, 0x0a]);
    const response = get(makeFile(name, content));
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(type);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(content);
  });

  it("stops scripts, type guessing, other sites and caching", () => {
    const { headers } = get(makeFile("a.svg", "<svg><script>alert(1)</script></svg>"));
    expect(Object.fromEntries(headers)).toEqual({
      "content-type": "image/svg+xml",
      "content-security-policy": "sandbox",
      "x-content-type-options": "nosniff",
      "cross-origin-resource-policy": "same-origin",
      "cache-control": "no-store",
    });
  });

  it("answers 404 for other formats, a missing image, a folder, and no path", async () => {
    mkdirSync(join(dir, "folder.png"));
    const refused = [
      makeFile("a.sh"),
      makeFile("a.tiff"),
      makeFile("png"),
      join(dir, "gone.png"),
      join(dir, "folder.png"),
      "",
    ];
    for (const path of refused) {
      const response = get(path);
      expect([path, response.status, await response.text()]).toEqual([path, 404, ""]);
    }
  });
});
