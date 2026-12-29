import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths, cardPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// cairn lint: 每个编号一行, 没过的列文件和问题; 跑真命令, 颜色已剥

// 各种毛病的说法, 前面的字段名另写
const REQUIRED = t("common.json.required");
const NOT_STRING = t("common.json.shouldBe", { type: t("common.json.type.string") });

/** 结果列表里的一行 */
const line = (id: string, result: "ok" | "failed" | "notFound") =>
  `| ${id} (${t(`common.lint.result.${result}`)})`;

/** 整个 stdout: 标题、空一行, 再一行一行往下排 */
const output = (...lines: string[]) => [t("common.resultHeading"), "", ...lines, ""].join("\n");

describe("lint", () => {
  let fakeProject: FakeProject;
  let root: string;

  // C1 下面挂 T1, C2 是已废弃的卡, 版本 V1 带一个检查点
  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    createCard(db, root, { type: "story", title: "过期提醒推送" });
    createCard(db, root, { type: "bug", title: "扫码识别不到" });
    db.prepare("UPDATE cards SET state = 'dropped' WHERE id = 'C2'").run();
    createTask(db, root, { cardId: "C1", title: "推送时间计算" }, "en");
    createVersion(db, root, { type: "y", goal: "首版", gates: ["手动回归"] });
    db.close();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  /** .cairn/ 下每个文件的哈希, 按相对路径排好 (cairn.db 也在里面) */
  function snapshot(): Record<string, string> {
    const dir = join(root, ".cairn");
    const files = (readdirSync(dir, { recursive: true }) as string[])
      .filter((path) => statSync(join(dir, path)).isFile())
      .sort();
    return Object.fromEntries(
      files.map((path) => [
        path,
        createHash("sha256")
          .update(readFileSync(join(dir, path)))
          .digest("hex"),
      ]),
    );
  }

  it("prints ok for a card, a task and a version, exit code 0", async () => {
    const { stdout, status } = await cairn(root, "lint", "C1", "T1", "V1");
    expect(stdout).toBe(output(line("C1", "ok"), line("T1", "ok"), line("V1", "ok")));
    expect(status).toBe(0);
  });

  it("lists the card.json path and its problems when a field is wrong, exit code non-zero", async () => {
    writeFileSync(cardPaths(root, "C1").json, JSON.stringify({ title: 1 }));
    const { stdout, status } = await cairn(root, "lint", "C1");
    expect(stdout).toBe(
      output(line("C1", "failed"), `│   ${cardPaths(root, "C1").json}`, `│   title: ${NOT_STRING}`),
    );
    expect(status).toBe(1);
  });

  // 资料写错 (旧写法也算) 只报一条, 指出是第几项
  it("names the material that is not { source, description, tag }, in card.json, task.json and version.json", async () => {
    const problem = `materials ${t("common.json.item", { number: 1 })}: ${t("common.json.invalidMaterial")}`;
    const card = cardPaths(root, "C1").json;
    const task = taskPaths(root, "C1", "T1").json;
    const version = versionPaths(root, "V1").json;
    writeFileSync(
      card,
      JSON.stringify({ title: "x", materials: [{ tag: "原型", text: "/tmp/a.md" }] }),
    );
    writeFileSync(task, JSON.stringify({ title: "x", materials: ["/tmp/a.md"] }));
    writeFileSync(version, JSON.stringify({ materials: ["/tmp/a.md"] }));
    const { stdout, status } = await cairn(root, "lint", "C1", "T1", "V1");
    expect(stdout).toBe(
      output(
        ...[
          { id: "C1", file: card },
          { id: "T1", file: task },
          { id: "V1", file: version },
        ].flatMap(({ id, file }) => [line(id, "failed"), `│   ${file}`, `│   ${problem}`]),
      ),
    );
    expect(status).toBe(1);
    writeFileSync(card, JSON.stringify({ title: "x", materials: [{ source: "/tmp/a.md" }] }));
    expect((await cairn(root, "lint", "C1")).stdout).toBe(output(line("C1", "ok")));
  });

  it("lists version.json and gates.json separately when both are broken", async () => {
    const vp = versionPaths(root, "V1");
    writeFileSync(vp.json, JSON.stringify({ goal: 1, extra: true }));
    writeFileSync(vp.gates, JSON.stringify({ gates: [{ item: "手动回归" }] }));
    const { stdout, status } = await cairn(root, "lint", "V1");
    expect(stdout).toBe(
      output(
        line("V1", "failed"),
        `│   ${vp.json}`,
        `│   goal: ${NOT_STRING}`,
        `│   ${t("common.json.unknownField", { keys: "extra" })}`,
        `│   ${vp.gates}`,
        `│   gates ${t("common.json.item", { number: 1 })} check: ${REQUIRED}`,
      ),
    );
    expect(status).toBe(1);
  });

  it("reports a missing gates.json as file not found", async () => {
    const vp = versionPaths(root, "V1");
    rmSync(vp.gates);
    const { stdout, status } = await cairn(root, "lint", "V1");
    expect(stdout).toBe(
      output(line("V1", "failed"), `│   ${vp.gates}`, `│   ${t("common.json.fileNotFound")}`),
    );
    expect(status).toBe(1);
  });

  it("C999, foo and c5 are not found, c1 is C1; a failed one does not change the others", async () => {
    writeFileSync(taskPaths(root, "C1", "T1").json, JSON.stringify({}));
    const { stdout, status } = await cairn(
      root,
      "lint",
      "C999",
      "C1",
      "foo",
      "T1",
      "c5",
      "c1",
      "V1",
    );
    expect(stdout).toBe(
      output(
        line("C999", "notFound"),
        line("C1", "ok"),
        line("foo", "notFound"),
        line("T1", "failed"),
        `│   ${taskPaths(root, "C1", "T1").json}`,
        `│   title: ${REQUIRED}`,
        line("C5", "notFound"),
        line("C1", "ok"),
        line("V1", "ok"),
      ),
    );
    expect(status).toBe(1);
  });

  it("exits non-zero when every id is not found", async () => {
    const { stdout, status } = await cairn(root, "lint", "C999");
    expect(stdout).toBe(output(line("C999", "notFound")));
    expect(status).toBe(1);
  });

  it("checks only card.json for a card, and checks dropped cards too", async () => {
    writeFileSync(taskPaths(root, "C1", "T1").json, "{");
    writeFileSync(cardPaths(root, "C2").json, JSON.stringify({ title: "" }));
    const { stdout, status } = await cairn(root, "lint", "C1", "C2");
    expect(stdout).toBe(
      output(
        line("C1", "ok"),
        line("C2", "failed"),
        `│   ${cardPaths(root, "C2").json}`,
        `│   title: ${t("common.json.empty")}`,
      ),
    );
    expect(status).toBe(1);
  });

  it("errors without ids, and leaves every file in .cairn/ untouched", async () => {
    writeFileSync(cardPaths(root, "C2").json, JSON.stringify({ title: 1 }));
    const before = snapshot();
    const none = await cairn(root, "lint");
    expect(none.stdout).toBe("");
    expect(none.stderr).toBe("error: missing required argument 'ids'\n");
    expect(none.status).not.toBe(0);
    await cairn(root, "lint", "C1", "C2", "T1", "V1", "C999");
    expect(snapshot()).toEqual(before);
  });

  // 编号形状的输入规范化成大写, 之后查文件、拼路径、结果都用大写; 版本号和 foo 原样
  it("lowercase ids report in uppercase, with the uppercase file path; c999 is C999 (not found)", async () => {
    writeFileSync(taskPaths(root, "C1", "T1").json, JSON.stringify({}));
    writeFileSync(cardPaths(root, "C1").json, JSON.stringify({ title: 1 }));
    const { stdout, status } = await cairn(root, "lint", "c1", "t1", "c999", "t999", "foo");
    expect(stdout).toBe(
      output(
        line("C1", "failed"),
        `│   ${cardPaths(root, "C1").json}`,
        `│   title: ${NOT_STRING}`,
        line("T1", "failed"),
        `│   ${taskPaths(root, "C1", "T1").json}`,
        `│   title: ${REQUIRED}`,
        line("C999", "notFound"),
        line("T999", "notFound"),
        line("foo", "notFound"),
      ),
    );
    expect(status).toBe(1);
  });
});
