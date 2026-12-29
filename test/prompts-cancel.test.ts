import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createVersion } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths, versionPaths } from "../src/store/paths.ts";
import { readGates, writeGates } from "../src/store/schemas/gates.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";

// 提问时按 Esc、Ctrl-C: 只取消, 留在屏幕上的是按之前停着的那一项; 在伪终端里跑真的 cairn

const ESC = "\x1b";
const CTRL_C = "\x03";
const RIGHT = "\x1b[C";
const LEFT = "\x1b[D";

/** 没勾的一项默认停在 No, 勾上的一项默认停在 Yes */
const GATES = [
  { item: "手动回归", check: false },
  { item: "提审", check: true },
];

describe("cancelling a prompt", () => {
  let fakeProject: FakeProject;
  let root: string;
  let gates: string;
  let term: PtyTerminal;

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    createVersion(db, root, { type: "y", goal: "食材过期提醒", gates: [] });
    db.close();
    gates = versionPaths(root, "V1").gates;
    writeGates(gates, GATES);
    term = openPty(80, 24);
  });

  afterEach(() => {
    term?.dispose();
    fakeProject.cleanup();
  });

  /** 返回屏幕上打过的行, 去掉空行 */
  const shown = () => term.buffer().filter((line) => line !== "");

  /** 返回最后一个问句和它下面留着的那一项 */
  const lastAnswer = () => {
    const lines = shown();
    const at = lines.findLastIndex((line) => line.startsWith("■"));
    return lines.slice(at, at + 2);
  };

  /** 返回一个检查点的问句 */
  const question = (number: number, item: string) =>
    t("version.prompt.gateCheckQuestion", { number: `${number}.`, item });

  for (const [name, key] of [
    ["Esc", ESC],
    ["two Escs at once", ESC + ESC],
    ["Ctrl-C", CTRL_C],
  ]) {
    it(`${name} on a question that starts on No leaves No`, async () => {
      term.run(root, "version", "check", "V1");
      await term.waitFor(question(1, "手动回归"));
      await term.press(key);
      expect(await term.exited()).toBe(0);
      expect(lastAnswer()).toEqual([`■  ${question(1, "手动回归")}`, `│  ${t("common.no")}`]);
      expect(readGates(gates)).toEqual(GATES);
    });

    it(`${name} on a question that starts on Yes leaves Yes`, async () => {
      term.run(root, "version", "check", "V1", "--all");
      await term.waitFor(question(1, "手动回归"));
      await term.press("n");
      await term.waitFor(question(2, "提审"));
      await term.press(key);
      expect(await term.exited()).toBe(0);
      expect(lastAnswer()).toEqual([`■  ${question(2, "提审")}`, `│  ${t("common.yes")}`]);
      expect(readGates(gates)).toEqual(GATES);
    });
  }

  it("← → still switch, and Esc leaves the one switched to", async () => {
    term.run(root, "version", "check", "V1");
    await term.waitFor(question(1, "手动回归"));
    await term.press(LEFT);
    await term.press(RIGHT);
    await term.press(LEFT);
    await term.press(ESC);
    expect(await term.exited()).toBe(0);
    expect(lastAnswer()).toEqual([`■  ${question(1, "手动回归")}`, `│  ${t("common.yes")}`]);
    expect(readGates(gates)).toEqual(GATES);
  });

  it("Esc cancels a select and a text prompt, creating nothing", async () => {
    term.run(root, "version", "new");
    await term.waitFor(t("version.prompt.typeQuestion"));
    await term.press(ESC);
    expect(await term.exited()).toBe(0);
    expect(lastAnswer()[0]).toBe(`■  ${t("version.prompt.typeQuestion")}`);

    term.run(root, "version", "new", "-t", "y");
    await term.waitFor(t("version.prompt.goalQuestion", { id: "V2" }));
    await term.press("a");
    await term.press(ESC);
    expect(await term.exited()).toBe(0);
    expect(lastAnswer()).toEqual([`■  ${t("version.prompt.goalQuestion", { id: "V2" })}`, "│  a"]);
    expect((await cairn(root, "version", "ls")).stdout).not.toContain("V2");
  });
});
