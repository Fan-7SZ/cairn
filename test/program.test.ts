import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { cairn } from "./utils/cli.ts";

describe("cairn --version", () => {
  it("prints the version in package.json", async () => {
    const text = readFileSync(new URL("../package.json", import.meta.url), "utf8");
    const { version } = JSON.parse(text) as { version: string };
    expect(await cairn(tmpdir(), "--version")).toEqual({
      stdout: `${version}\n`,
      stderr: "",
      status: 0,
    });
  });
});
