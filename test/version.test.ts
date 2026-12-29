import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderReleased } from "../src/cli/render/version.ts";
import { cardStateName } from "../src/domain/card.ts";
import { type ChangelogCard, formatChangelog } from "../src/domain/version.ts";
import { preparePick } from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import {
  addVersionGate,
  assignVersion,
  buildChangelog,
  changeVersionCriteria,
  changeVersionMaterials,
  checkVersionGate,
  commitEditVersion,
  commitRelease,
  createNewVersion,
  deleteVersion,
  gatesToCheck,
  mergeOptions,
  mergeVersion,
  prepareEditVersion,
  prepareRelease,
  renameVersionGate,
  setVersion,
  unverifyVersion,
  verifyVersion,
  versionDetail,
} from "../src/services/versions.ts";
import { nextCheckRecord } from "../src/store/check-records.ts";
import { createCard, createTask } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { NotFoundError } from "../src/store/db/ids.ts";
import { releaseVersion, sealVersion } from "../src/store/db/versions.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnPaths, globalDataPaths, versionPaths } from "../src/store/paths.ts";
import { readGates, writeGates, writeGateTemplate } from "../src/store/schemas/gates.ts";
import { readVersion, writeVersion } from "../src/store/schemas/version.ts";
import { fixedT, initI18n, t } from "../src/utils/i18n.ts";
import {
  cairn,
  cairnInHome,
  cairnInTty,
  cairnWithEnv,
  cairnWithInput,
  type Run,
} from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { refusalOf } from "./utils/refused.ts";
import { errorLine, failed, ok, success, successLine } from "./utils/result.ts";

// 测 version release、version check 用到的部件和 set / ls -r / 已发布的 show; version check 没有要勾的时候用 cairnInTty, 它的交互勾选、version new 的交互分支、version release 拒绝已发布的版本用伪终端跑 (utils/pty.ts); version release 的提问走通在 task-text.test.ts

// release.md 的段标题按项目语言写, 不跟着输出语言
const en = fixedT("en");
const zh = fixedT("zh-CN");

/** .cairn/ 下每个文件 (含 cairn.db) 的内容, 用来证明 "什么都没改" */
function snapshot(root: string): Record<string, string> {
  return filesIn(cairnPaths(root).dir);
}

/** 读出目录下每个文件的内容, 键是相对路径 */
function filesIn(dir: string): Record<string, string> {
  const files = (readdirSync(dir, { recursive: true }) as string[])
    .filter((path) => statSync(join(dir, path)).isFile())
    .sort();
  return Object.fromEntries(
    files.map((path) => [path, readFileSync(join(dir, path)).toString("base64")]),
  );
}

// version 这一组的三个版本: V1 已发布成 0.1.0, V2 (Z) 和 V3 (Y) 进行中
const V3_HEAD = `V3  ${t("version.type.y")}`;

describe("version", () => {
  let fakeProject: FakeProject;
  let root: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "y", "首版");
    createNewVersion({ db, root, home: fakeProject.base }, "z", "扫码修复");
    createNewVersion({ db, root, home: fakeProject.base }, "y", "食材过期提醒");
    createCard(db, root, { type: "bug", title: "扫码识别不到", description: "灯光暗时扫不出" });
    createCard(db, root, { type: "story", title: "过期提醒推送" });
    createCard(db, root, { type: "debt", title: "滚动卡顿" });
    db.prepare("UPDATE cards SET version = 'V2', state = 'done' WHERE id = 'C1'").run();
    db.prepare("UPDATE cards SET version = 'V3', state = 'done' WHERE id = 'C2'").run();
    db.prepare("UPDATE cards SET version = 'V3', state = 'dropped' WHERE id = 'C3'").run();
    createTask(db, root, { cardId: "C1", title: "补偿曝光" }, "en");
    createTask(db, root, { cardId: "C2", title: "推送时间计算" }, "en");
    createTask(db, root, { cardId: "C2", title: "没做完就废弃了" }, "en");
    db.prepare("UPDATE tasks SET state = 'done' WHERE id IN ('T1', 'T2')").run();
    db.prepare("UPDATE tasks SET state = 'dropped' WHERE id = 'T3'").run();
    releaseVersion(db, "V1", "0.1.0");
    db.close();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  it("prepareRelease gives the number from the largest released one by the type, the version's ID and the base", () => {
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    db.prepare("UPDATE versions SET verified_at = 'x' WHERE id IN ('V2', 'V3')").run();
    try {
      expect(prepareRelease(ctx, "v2")).toEqual({
        id: "V2",
        type: "z",
        base: "0.1.0",
        number: "0.1.1",
        first: false,
      });
      expect(prepareRelease(ctx, "V3")).toEqual({
        id: "V3",
        type: "y",
        base: "0.1.0",
        number: "0.2.0",
        first: false,
      });
      // 谁先发谁先拿号: V3 发成 0.2.0 之后, V2 的基准是 0.2.0
      releaseVersion(db, "V3", "0.2.0");
      expect(prepareRelease(ctx, "V2")).toEqual({
        id: "V2",
        type: "z",
        base: "0.2.0",
        number: "0.2.1",
        first: false,
      });
    } finally {
      db.close();
    }
  });

  it("writes the changelog under the number it is given: the version's done cards by type with their done tasks, dropped ones left out", () => {
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    expect(buildChangelog(ctx, "V3", "0.2.0")).toBe(
      [
        "# 0.2.0",
        "",
        "食材过期提醒",
        "",
        `## ${en("card.type.story")}`,
        "",
        "- C2 过期提醒推送",
        "  - T2 推送时间计算",
        "",
      ].join("\n"),
    );
    expect(buildChangelog(ctx, "V2", "0.1.1")).toBe(
      [
        "# 0.1.1",
        "",
        "扫码修复",
        "",
        `## ${en("card.type.bug")}`,
        "",
        "- C1 扫码识别不到",
        "  - T1 补偿曝光",
        "",
      ].join("\n"),
    );
    db.close();
  });

  it("seals a released version: its cards and their tasks are locked", async () => {
    const db = openDb(cairnPaths(root).db);
    releaseVersion(db, "V3", "0.2.0");
    sealVersion(db, "V3");
    expect(() => releaseVersion(db, "V3", "0.3.0")).toThrow(
      new Error(t("common.store.notUnreleasedVersion", { version: "V3" })),
    );
    db.close();
    expect((await cairn(root, "card", "refine", "C2")).stderr).toBe(
      `${errorLine(t("card.locked", { id: "C2" }))}\n`,
    );
    const check = openDb(cairnPaths(root).db);
    const locked = check.prepare("SELECT id FROM tasks WHERE locked = 1 ORDER BY id").pluck().all();
    check.close();
    expect(locked).toEqual(["T2", "T3"]);
  });

  /** V3 的发布准备: 已发布 0.1.0, Y 版本给 0.2.0 */
  const prepV3 = { id: "V3", type: "y" as const, base: "0.1.0", number: "0.2.0", first: false };

  it("commitRelease writes the number, the database and the files together", () => {
    writeGates(versionPaths(root, "V3").gates, [{ item: "手动回归", check: false }]);
    const db = openDb(cairnPaths(root).db);
    expect(
      commitRelease({ db, root, home: fakeProject.base }, prepV3, {
        message: "快过期时会提醒",
        build: "b1",
      }),
    ).toEqual({
      number: "0.2.0",
      path: versionPaths(root, "V3").release,
    });
    const released = db
      .prepare("SELECT id, number FROM versions WHERE released_at IS NOT NULL ORDER BY id")
      .all();
    const history = db
      .prepare(
        "SELECT object_id, from_state, to_state, message FROM history WHERE kind = 'version'",
      )
      .all();
    db.close();
    expect(released).toEqual([
      { id: "V1", number: "0.1.0" },
      { id: "V3", number: "0.2.0" },
    ]);
    expect(history).toEqual([
      { object_id: "V3", from_state: null, to_state: "released", message: "快过期时会提醒" },
    ]);
    expect(readGates(versionPaths(root, "V3").gates)).toEqual([{ item: "手动回归", check: true }]);
    expect(readFileSync(versionPaths(root, "V3").release, "utf8")).toBe(
      [
        "# 0.2.0",
        "",
        "食材过期提醒",
        "",
        `## ${en("card.type.story")}`,
        "",
        "- C2 过期提醒推送",
        "  - T2 推送时间计算",
        "",
      ].join("\n"),
    );
    expect(readVersion(versionPaths(root, "V3").json).build).toBe("b1");
    // 一次只发一个版本: V2 不动
    expect(existsSync(versionPaths(root, "V2").release)).toBe(false);
  });

  // 卡片上的版本, 没发布写编号, 发布后写版本号; card show、task show、pool ls、task ls 都一样
  it("shows a card's version as its ID until release and as the number after it", async () => {
    const shown = async () => {
      const card = (await cairn(root, "card", "show", "C2")).stdout.split("\n")[1];
      const task = (await cairn(root, "task", "show", "T2")).stdout.split("\n")[1];
      const pool = (await cairn(root, "pool", "ls", "-a")).stdout
        .split("\n")
        .find((line) => line.startsWith("C2 "));
      const board = (await cairn(root, "task", "ls", "-s", "done")).stdout
        .split("\n")
        .find((line) => line.startsWith("C2 "));
      return { card, task, pool: pool?.split(/\s+/).at(-1), board: board?.split(/\s+/).at(-1) };
    };
    const at = (version: string) => ({
      card: [
        `${t("card.show.fact.type")}: ${t("card.type.story")}`,
        `${t("card.show.fact.version")}: ${version}`,
      ].join(" | "),
      task: `${t("task.show.fact.card")}: C2 过期提醒推送 · ${t("task.show.fact.version")}: ${version}`,
      pool: version,
      board: version,
    });
    expect(await shown()).toEqual(at("V3"));
    const db = openDb(cairnPaths(root).db);
    commitRelease({ db, root, home: fakeProject.base }, prepV3, { message: "快过期时会提醒" });
    db.close();
    expect(await shown()).toEqual(at("0.2.0"));
    // 已发布的版本写版本号、写编号都能找到, 头部都是版本号、编号和徽章
    const released = `0.2.0  V3   ${t("version.badge.released")}`;
    expect((await cairn(root, "version", "show", "0.2.0")).stdout.split("\n")[0]).toBe(released);
    expect((await cairn(root, "version", "show", "v3")).stdout.split("\n")[0]).toBe(released);
    expect((await cairn(root, "lint", "0.2.0", "v3")).status).toBe(0);
  }, 40_000);

  it("commitRelease writes no file and rolls the database back when a JSON it reads is malformed", () => {
    const vp = versionPaths(root, "V3");
    writeGates(vp.gates, [{ item: "手动回归", check: false }]);
    // V3 的 version.json 格式不对: 进事务前算 release.md 时读它就失败
    writeFileSync(vp.json, '{ "goal": 1 }\n');
    const gatesBefore = readFileSync(vp.gates, "utf8");
    const jsonBefore = readFileSync(vp.json, "utf8");
    const db = openDb(cairnPaths(root).db);
    let error: unknown;
    try {
      commitRelease({ db, root, home: fakeProject.base }, prepV3, {
        message: "快过期时会提醒",
        build: "b1",
      });
    } catch (caught) {
      error = caught;
    }
    expect(error).toBeInstanceOf(JsonFileError);
    expect((error as JsonFileError).file).toBe(vp.json);
    expect((error as JsonFileError).problems).toEqual([
      `goal: ${t("common.json.shouldBe", { type: t("common.json.type.string") })}`,
    ]);
    const released = db
      .prepare("SELECT number FROM versions WHERE released_at IS NOT NULL")
      .pluck()
      .all();
    const locked = db.prepare("SELECT count(*) FROM cards WHERE locked = 1").pluck().get();
    const history = db.prepare("SELECT count(*) FROM history WHERE kind = 'version'").pluck().get();
    db.close();
    expect(released).toEqual(["0.1.0"]);
    expect(locked).toBe(0);
    expect(history).toBe(0);
    // 文件一个都没写: 没有 release.md, gates.json 和 version.json 都和原来一样
    expect(existsSync(vp.release)).toBe(false);
    expect(readFileSync(vp.gates, "utf8")).toBe(gatesBefore);
    expect(readFileSync(vp.json, "utf8")).toBe(jsonBefore);
  });

  it("commitRelease rolls the database back and keeps the files already written when a write fails; a rerun writes them all", () => {
    const vp = versionPaths(root, "V3");
    writeGates(vp.gates, [{ item: "手动回归", check: false }]);
    // release.md 那里是个目录: gates.json 写完之后, 写它时失败
    mkdirSync(vp.release);
    const jsonBefore = readFileSync(vp.json, "utf8");
    const db = openDb(cairnPaths(root).db);
    let error: unknown;
    try {
      commitRelease({ db, root, home: fakeProject.base }, prepV3, {
        message: "快过期时会提醒",
        build: "b1",
      });
    } catch (caught) {
      error = caught;
    }
    // 报错是 Node 自己的, 文案随 Node 版本变; 只认错误码和出错的路径
    expect(error).toMatchObject({ code: "EISDIR" });
    expect((error as Error).message).toContain(`'${vp.release}'`);
    const released = db
      .prepare("SELECT number FROM versions WHERE released_at IS NOT NULL")
      .pluck()
      .all();
    const lockedCards = db.prepare("SELECT count(*) FROM cards WHERE locked = 1").pluck().get();
    const lockedTasks = db.prepare("SELECT count(*) FROM tasks WHERE locked = 1").pluck().get();
    const history = db.prepare("SELECT count(*) FROM history WHERE kind = 'version'").pluck().get();
    db.close();
    expect(released).toEqual(["0.1.0"]);
    expect(lockedCards).toBe(0);
    expect(lockedTasks).toBe(0);
    expect(history).toBe(0);
    // 库回滚了, 已写的 gates.json 留着; version.json 排在最后, 还没写
    expect(readGates(vp.gates)).toEqual([{ item: "手动回归", check: true }]);
    expect(readFileSync(vp.json, "utf8")).toBe(jsonBefore);
    expect(readdirSync(vp.dir).sort()).toEqual(["gates.json", "release.md", "version.json"]);

    // 去掉障碍, 换一个连接重跑: 全部重写, 结果和一次成功的发布一样
    rmSync(vp.release, { recursive: true });
    const rerun = openDb(cairnPaths(root).db);
    expect(
      commitRelease({ db: rerun, root, home: fakeProject.base }, prepV3, {
        message: "快过期时会提醒",
        build: "b1",
      }),
    ).toEqual({ number: "0.2.0", path: vp.release });
    const releasedAfter = rerun
      .prepare("SELECT number FROM versions WHERE released_at IS NOT NULL ORDER BY number")
      .pluck()
      .all();
    const cardsAfter = rerun
      .prepare("SELECT id FROM cards WHERE locked = 1 ORDER BY id")
      .pluck()
      .all();
    const tasksAfter = rerun
      .prepare("SELECT id FROM tasks WHERE locked = 1 ORDER BY id")
      .pluck()
      .all();
    const historyAfter = rerun
      .prepare(
        "SELECT object_id, from_state, to_state FROM history WHERE kind = 'version' ORDER BY id",
      )
      .all();
    rerun.close();
    expect(releasedAfter).toEqual(["0.1.0", "0.2.0"]);
    expect(cardsAfter).toEqual(["C2", "C3"]);
    expect(tasksAfter).toEqual(["T2", "T3"]);
    expect(historyAfter).toEqual([{ object_id: "V3", from_state: null, to_state: "released" }]);
    expect(readFileSync(vp.release, "utf8")).toBe(
      [
        "# 0.2.0",
        "",
        "食材过期提醒",
        "",
        `## ${en("card.type.story")}`,
        "",
        "- C2 过期提醒推送",
        "  - T2 推送时间计算",
        "",
      ].join("\n"),
    );
    expect(readVersion(vp.json).build).toBe("b1");
  });

  it("set writes build and tag, also on a released version", async () => {
    expect(await cairn(root, "version", "set", "0.1.0", "--build", "2026-10-01.2")).toEqual(
      success(t("version.recordUpdated", { number: "0.1.0", changes: "build 2026-10-01.2" })),
    );
    expect(await cairn(root, "version", "set", "0.1.0", "--tag", "v0.1.0")).toEqual(
      success(t("version.recordUpdated", { number: "0.1.0", changes: "tag v0.1.0" })),
    );
    expect(readVersion(versionPaths(root, "V1").json)).toEqual({
      goal: "首版",
      build: "2026-10-01.2",
      tag: "v0.1.0",
    });
    expect((await cairn(root, "version", "set", "0.1.0")).stderr).toBe(
      `${errorLine(t("version.setNeedsChange"))}\n`,
    );
    expect((await cairn(root, "version", "set", "v9", "--tag", "x")).stderr).toBe(
      `${errorLine(t("version.notFound", { number: "V9" }))}\n`,
    );
  });

  it("commitRelease drops the build and the tag given empty, keeps the ones not given", () => {
    const { json } = versionPaths(root, "V3");
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    writeVersion(json, { goal: "g", build: "b", tag: "t" });
    commitRelease(ctx, prepV3, { message: "快过期时会提醒", build: " " });
    db.close();
    expect(readVersion(json)).toEqual({ goal: "g", tag: "t" });
  });

  it("mergeOptions lists the other unreleased versions, newest first, saying why one takes no cards, as merge itself does", () => {
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    for (const type of ["y", "x", "z"] as const) createNewVersion(ctx, type);
    db.prepare("UPDATE versions SET verified_at = 'x' WHERE id = 'V4'").run();
    db.prepare("UPDATE versions SET assignee = 'subagent' WHERE id = 'V5'").run();
    db.prepare("UPDATE versions SET assignee = 'user' WHERE id = 'V6'").run();
    const version = (id: string, type: "x" | "y" | "z") => ({
      id,
      type,
      verified: false,
      checking: false,
      checked: false,
    });
    const v2 = { ...version("V2", "z"), goal: "扫码修复" };
    const v3 = { ...version("V3", "y"), goal: "食材过期提醒" };
    const v4 = { ...version("V4", "y"), verified: true };
    const v5 = { ...version("V5", "x"), checking: true };
    const v6 = { ...version("V6", "z"), checked: true };
    const blocked = [
      { version: v5, allowed: false, reason: "checking" },
      { version: v4, allowed: false, reason: "verified" },
    ];
    try {
      // V3 里有 Story, V2 里没有
      expect(mergeOptions(ctx, "V3")).toStrictEqual([
        { version: v6, allowed: false, reason: "storyNotInPatch" },
        ...blocked,
        { version: v2, allowed: false, reason: "storyNotInPatch" },
      ]);
      const options = mergeOptions(ctx, "V2");
      expect(options).toStrictEqual([
        { version: v6, allowed: true },
        ...blocked,
        { version: v3, allowed: true },
      ]);
      const hasStories = t("version.hasStories", { number: "V3", cards: "C2" });
      for (const [id, message] of [
        ["V2", hasStories],
        ["V4", t("common.refusalFact.unverifyVersionFirst", { number: "V4" })],
        ["V5", t("common.refusalFact.versionCheckedBySubagent", { number: "V5" })],
        ["V6", hasStories],
      ]) {
        expect(() => mergeVersion(ctx, "V3", id)).toThrow(expect.objectContaining({ message }));
      }
      expect(mergeVersion(ctx, "V2", "V6").into).toBe("V6");
    } finally {
      db.close();
    }
  });

  it("ls lists unreleased ones newest first by default, released ones by number with -r, both with -a", async () => {
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "x");
    createNewVersion({ db, root, home: fakeProject.base }, "y", "导出");
    releaseVersion(db, "V5", "0.10.0");
    db.close();
    const heads = (out: string) => out.split("\n").filter((l) => /^(V\d|\d)/.test(l));
    const unreleased = [`V4  ${t("version.type.x")}`, V3_HEAD, `V2  ${t("version.type.z")}`];
    // 按三段数字比: 0.10.0 比 0.1.0 大
    const released = [
      `0.10.0  V5   ${t("version.badge.released")}`,
      `0.1.0  V1   ${t("version.badge.released")}`,
    ];
    expect(heads((await cairn(root, "version", "ls")).stdout)).toEqual(unreleased);
    expect(heads((await cairn(root, "version", "ls", "-r")).stdout)).toEqual(released);
    expect(heads((await cairn(root, "version", "ls", "-a")).stdout)).toEqual([
      ...unreleased,
      ...released,
    ]);
    expect((await cairn(root, "version", "ls", "-r", "-a")).status).toBe(1);
  });

  it("ls draws a version without a goal as its head line alone", async () => {
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "z", "");
    db.close();
    expect(readVersion(versionPaths(root, "V4").json)).toEqual({});
    expect((await cairn(root, "version", "ls")).stdout.split("\n").slice(0, 2)).toEqual([
      `V4  ${t("version.type.z")}`,
      "-".repeat(40),
    ]);
  });

  it("show lists materials as written before the cards", async () => {
    const vp = versionPaths(root, "V3");
    writeVersion(vp.json, {
      ...readVersion(vp.json),
      materials: [
        { source: "../0.1.0/说明.md" },
        { source: "https://figma.com/x", description: "首页", tag: "设计" },
      ],
    });
    expect((await cairn(root, "version", "show", "V3")).stdout).toBe(
      [
        V3_HEAD,
        "食材过期提醒",
        "",
        t("version.section.materials"),
        "│  ../0.1.0/说明.md",
        "│  [设计] https://figma.com/x 首页",
        "",
        t("version.section.cards"),
        `│  C2 过期提醒推送 (${t("card.state.done")})`,
        `│  C3 滚动卡顿 (${t("card.state.dropped")})`,
        "",
        vp.json,
        "",
      ].join("\n"),
    );
  });

  it("show of a released version shows build, tag and release.md instead of the card list", async () => {
    await cairn(root, "version", "set", "0.1.0", "--build", "b1", "--tag", "v0.1.0");
    writeFileSync(versionPaths(root, "V1").release, "# 0.1.0\n\n首版\n");
    const out = (await cairn(root, "version", "show", "0.1.0")).stdout;
    expect(out).toBe(
      [
        `0.1.0  V1   ${t("version.badge.released")}`,
        "首版",
        `${t("version.fact.build")}: b1 | ${t("version.fact.tag")}: v0.1.0`,
        "",
        t("version.section.changelog"),
        "│  # 0.1.0",
        "│",
        "│  首版",
        "",
        versionPaths(root, "V1").release,
        "",
      ].join("\n"),
    );
  });

  // 核对记录在 checks/ 里一轮一个文件, show 单独一段列出来; 测试名前的编号是验收条目的节和序号
  describe("check records", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    /** 在版本的目录下放文件, 内容随意; 返回绝对路径 */
    function put(id: string, ...names: string[]): string[] {
      return names.map((name) => {
        const path = join(versionPaths(root, id).dir, name);
        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, "{ 不是 json, 也不是表格 |");
        return path;
      });
    }

    const show = async (ref: string) =>
      (await cairn(root, "version", "show", ref)).stdout.split("\n");
    const CARDS = [
      t("version.section.cards"),
      `│  C2 过期提醒推送 (${t("card.state.done")})`,
      `│  C3 滚动卡顿 (${t("card.state.dropped")})`,
      "",
    ];

    it("1.1 / 1.2 / 1.6: show draws them as a section between materials and cards; without records nothing is said, validation.md is ignored", async () => {
      const vp = versionPaths(root, "V3");
      const without = [V3_HEAD, "食材过期提醒", "", ...CARDS, vp.json, ""];
      writeFileSync(join(vp.dir, "validation.md"), "旧的写法");
      expect(await show("V3")).toEqual(without);
      mkdirSync(vp.checks);
      expect(await show("V3")).toEqual(without);

      const [second, first] = put(
        "V3",
        "checks/2026-12-22-round-2.md",
        "checks/2026-12-20-round-1.md",
      );
      writeVersion(vp.json, { ...readVersion(vp.json), materials: [{ source: "/abs/材料.md" }] });
      expect(await show("V3")).toEqual([
        V3_HEAD,
        "食材过期提醒",
        "",
        t("version.section.materials"),
        "│  /abs/材料.md",
        "",
        t("version.section.checkRecords"),
        `│  ${second}`,
        `│  ${first}`,
        "",
        ...CARDS,
        vp.json,
        "",
      ]);
    });

    it("1.8: show lists them on a released version too", async () => {
      const [record] = put("V1", "checks/2026-12-20-round-1.md");
      expect(await show("0.1.0")).toEqual([
        `0.1.0  V1   ${t("version.badge.released")}`,
        "首版",
        "",
        t("version.section.checkRecords"),
        `│  ${record}`,
        "",
        versionPaths(root, "V1").json,
        "",
      ]);
    });

    it("4.1 / 4.2 / 4.5: show lists its own first, then each from-<id> by number with the latest round first, each with its own nested ones; other folders and the old checks/from-<id>/ are left out", async () => {
      // 放的先后和列的先后不一样
      const nested = put("V3", "from-V5/from-V3/checks/2026-12-18-round-1.md");
      const v10 = put("V3", "from-V10/checks/2026-12-01-round-1.md");
      const v9 = put("V3", "from-V9/checks/2026-12-02-round-1.md");
      const v5 = put(
        "V3",
        "from-V5/checks/2026-12-19-round-1.md",
        "from-V5/checks/2026-12-20-round-2.md",
      );
      // 自己没有 checks/, 只有嵌套的
      const v11 = put("V3", "from-V11/from-V2/checks/2026-12-03-round-1.md");
      const own = put("V3", "checks/2026-12-22-round-1.md", "checks/随手记.md");
      put(
        "V3",
        "checks/旧的/2026-12-01-round-1.md",
        "checks/from-V4/2026-12-01-round-1.md",
        "from-V5/范围.md",
        "from-5/checks/a.md",
        "from-V5x/checks/a.md",
        "a-from-V5/checks/a.md",
      );
      const lines = await show("V3");
      const at = lines.indexOf(t("version.section.checkRecords"));
      expect(lines.slice(at + 1, lines.indexOf("", at))).toEqual(
        [...own, ...v5.toReversed(), ...nested, ...v9, ...v10, ...v11].map((path) => `│  ${path}`),
      );
    });

    it("2.2 / 4.3 / 4.4: review prints the next round, counting only its own; same path until it is written", async () => {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(2026, 11, 24, 0, 30) });
      const { checks } = versionPaths(root, "V3");
      const line = async () =>
        (await cairn(root, "version", "review", "V3")).stdout.split("\n").at(-3);
      const next = (round: number) =>
        t("common.checkRecord", { path: join(checks, `2026-12-24-round-${round}.md`) });
      put("V3", "from-V5/checks/2026-12-19-round-1.md", "from-V5/checks/2026-12-20-round-2.md");
      expect(await line()).toBe(next(1));
      expect(await line()).toBe(next(1));
      put("V3", "checks/2026-12-20-round-1.md", "checks/2026-12-21-round-5.md", "checks/随手记.md");
      expect(await line()).toBe(next(6));
    });

    it("4.4: a version with only merged records still gets the section", async () => {
      const [record] = put("V3", "from-V5/checks/2026-12-19-round-1.md");
      const lines = await show("V3");
      const at = lines.indexOf(t("version.section.checkRecords"));
      expect(lines.slice(at + 1, at + 3)).toEqual([`│  ${record}`, ""]);
    });

    it("1.4 / 5.1: lint passes whatever is in checks/, and verify works without records", async () => {
      put("V3", "checks/2026-12-24-round-x.md", "checks/2026-12-24-round-1.md");
      expect((await cairn(root, "lint", "V3")).status).toBe(0);
      rmSync(versionPaths(root, "V3").checks, { recursive: true });
      expect(await cairn(root, "version", "verify", "V3")).toEqual(
        success(t("version.verified", { number: "V3" })),
      );
    });
  });

  it("rm removes a version without cards and says so; refuses one with cards", async () => {
    expect((await cairn(root, "version", "rm", "V3")).stderr).toBe(
      `${errorLine(t("version.removeHasCards", { number: "V3", cards: "C2, C3" }))}\n`,
    );
    const db = openDb(cairnPaths(root).db);
    createNewVersion({ db, root, home: fakeProject.base }, "x", "大改");
    db.close();
    expect((await cairn(root, "version", "rm", "v4")).stdout).toBe(
      `${successLine(t("version.removed", { number: "V4" }))}\n`,
    );
    expect(existsSync(versionPaths(root, "V4").dir)).toBe(false);
    expect((await cairn(root, "version", "rm", "V4")).stderr).toBe(
      `${errorLine(t("version.notFound", { number: "V4" }))}\n`,
    );
  });

  it("review shows the goal and cards; verify needs finished cards; release and pick go by it; unverify takes it back", async () => {
    const vp = versionPaths(root, "V3");
    writeVersion(vp.json, {
      ...readVersion(vp.json),
      materials: [
        { source: "没有的.md" },
        { source: "https://figma.com/x", description: "首页", tag: "设计" },
      ],
    });
    // materials 原样显示: 相对路径不换算, 不检查存在; [tag] 来源 描述
    expect((await cairn(root, "version", "review", "V3")).stdout).toBe(
      [
        V3_HEAD,
        "食材过期提醒",
        "",
        t("version.section.materials"),
        "│  没有的.md",
        "│  [设计] https://figma.com/x 首页",
        "",
        t("version.section.cards"),
        `│  C2 过期提醒推送 (${t("card.state.done")})`,
        `│  C3 滚动卡顿 (${t("card.state.dropped")})`,
        "",
        t("common.checkRecord", { path: nextCheckRecord(versionPaths(root, "V3").checks) }),
        t("version.review.nextVerify", { number: "V3" }),
        "",
      ].join("\n"),
    );
    // 还有没结束的卡: verify 拒绝
    const db = openDb(cairnPaths(root).db);
    const open = createCard(db, root, { type: "story", title: "还在做" });
    db.prepare(`UPDATE cards SET version = 'V3', state = 'developing' WHERE id = '${open}'`).run();
    db.close();
    expect(await cairn(root, "version", "verify", "V3")).toEqual(
      failed(`${t("version.openCards", { number: "V3" })}\n${open} 还在做 (developing)`),
    );
    const db2 = openDb(cairnPaths(root).db);
    db2.prepare(`UPDATE cards SET state = 'done' WHERE id = '${open}'`).run();
    db2.close();
    expect((await cairn(root, "version", "verify", "V3")).stdout).toBe(
      `${successLine(t("version.verified", { number: "V3" }))}\n`,
    );
    expect((await cairn(root, "version", "verify", "V3")).stdout).toBe(
      `${successLine(t("version.alreadyVerified", { number: "V3" }))}\n`,
    );
    expect((await cairn(root, "version", "ls")).stdout).toContain(
      `V3  ${t("version.type.y")}   ${t("version.badge.verified")}`,
    );
    // verified 之后: 能发布, 没确认的 V2 不能; 不能再挑卡进来
    const db3 = openDb(cairnPaths(root).db);
    const ready = createCard(db3, root, { type: "story", title: "等挑" });
    db3.prepare(`UPDATE cards SET state = 'ready' WHERE id = '${ready}'`).run();
    const ctx = { db: db3, root, home: fakeProject.base };
    expect(prepareRelease(ctx, "V3")).toEqual({
      id: "V3",
      type: "y",
      base: "0.1.0",
      number: "0.2.0",
      first: false,
    });
    expect(refusalOf(() => prepareRelease(ctx, "V2"))).toEqual({
      refusal: { kind: "verifyVersionFirst", number: "V2" },
      message: t("common.refusalFact.verifyVersionFirst", { number: "V2" }),
    });
    expect(refusalOf(() => preparePick(ctx, ready, { in: "V3" }))).toEqual({
      refusal: { kind: "unverifyVersionFirst", number: "V3" },
      message: t("common.refusalFact.unverifyVersionFirst", { number: "V3" }),
    });
    // 不给 -i 时的选项: V3 已确认置灰; V2 是修复版本, Story 放不进 (两条原因各中一处); 最后新建
    expect(preparePick(ctx, ready, {}).options).toStrictEqual([
      {
        choice: { kind: "existing", id: "V3" },
        version: {
          id: "V3",
          type: "y",
          goal: "食材过期提醒",
          verified: true,
          checking: false,
          checked: false,
        },
        allowed: false,
        reason: "verified",
      },
      {
        choice: { kind: "existing", id: "V2" },
        version: {
          id: "V2",
          type: "z",
          goal: "扫码修复",
          verified: false,
          checking: false,
          checked: false,
        },
        allowed: false,
        reason: "storyNotInPatch",
      },
      { choice: { kind: "new" }, allowed: true },
    ]);
    db3.close();
    // 撤掉
    expect((await cairn(root, "version", "unverify", "V3")).stdout).toBe(
      `${successLine(t("version.unverified", { number: "V3" }))}\n`,
    );
    expect((await cairn(root, "version", "unverify", "V3")).stderr).toBe(
      `${errorLine(t("version.notVerified", { number: "V3" }))}\n`,
    );
    expect((await cairn(root, "version", "verify", "0.1.0")).stderr).toBe(
      `${errorLine(t("version.isReleased", { number: "0.1.0" }))}\n`,
    );
  }, 40_000);

  it("review shows criteria as its own numbered section before materials; an empty list draws nothing", async () => {
    const vp = versionPaths(root, "V3");
    writeVersion(vp.json, {
      ...readVersion(vp.json),
      criteria: ["连续两周每天都有人打开", { tag: "详细", text: "/abs/怎样算成功.md" }],
      materials: [{ source: "/abs/提审材料.md" }],
    });
    expect((await cairn(root, "version", "review", "V3")).stdout).toBe(
      [
        V3_HEAD,
        "食材过期提醒",
        "",
        t("version.section.criteria"),
        "│  1. 连续两周每天都有人打开",
        "│  2. [详细] /abs/怎样算成功.md",
        "",
        t("version.section.materials"),
        "│  /abs/提审材料.md",
        "",
        t("version.section.cards"),
        `│  C2 过期提醒推送 (${t("card.state.done")})`,
        `│  C3 滚动卡顿 (${t("card.state.dropped")})`,
        "",
        t("common.checkRecord", { path: nextCheckRecord(versionPaths(root, "V3").checks) }),
        t("version.review.nextVerify", { number: "V3" }),
        "",
      ].join("\n"),
    );
    writeVersion(vp.json, { ...readVersion(vp.json), criteria: [], materials: [] });
    expect((await cairn(root, "version", "review", "V3")).stdout).toBe(
      [
        V3_HEAD,
        "食材过期提醒",
        "",
        t("version.section.cards"),
        `│  C2 过期提醒推送 (${t("card.state.done")})`,
        `│  C3 滚动卡顿 (${t("card.state.dropped")})`,
        "",
        t("common.checkRecord", { path: nextCheckRecord(versionPaths(root, "V3").checks) }),
        t("version.review.nextVerify", { number: "V3" }),
        "",
      ].join("\n"),
    );
  }, 40_000);

  it("release refuses without a terminal", async () => {
    expect((await cairn(root, "version", "release", "V3", "-m", "x")).stderr).toBe(
      `${errorLine(t("version.releaseNeedsTerminal"))}\n`,
    );
  });

  it("release refuses without the release notes, before asking for a terminal", async () => {
    const before = snapshot(root);
    expect((await cairn(root, "version", "release", "V3")).stderr).toBe(
      "error: required option '-m, --message <notes>' not specified\n",
    );
    expect(snapshot(root)).toEqual(before);
  });

  describe("review, verify, unverify", () => {
    function sql(statement: string): void {
      const db = openDb(cairnPaths(root).db);
      db.prepare(statement).run();
      db.close();
    }

    function verifiedAt(number: string): string | null {
      const db = openDb(cairnPaths(root).db);
      const value = db
        .prepare("SELECT verified_at FROM versions WHERE id = ?")
        .pluck()
        .get(number) as string | null;
      db.close();
      return value;
    }

    /** 这个版本的 history, 按写入顺序, 去掉时间 */
    function history(number: string): unknown[] {
      const db = openDb(cairnPaths(root).db);
      const rows = db
        .prepare(
          "SELECT kind, object_id, from_state, to_state, message FROM history WHERE object_id = ? ORDER BY id",
        )
        .all(number);
      db.close();
      return rows;
    }

    const row = (from: string | null, to: string) => ({
      kind: "version",
      object_id: "V3",
      from_state: from,
      to_state: to,
      message: null,
    });

    function addOpenCard(): void {
      const db = openDb(cairnPaths(root).db);
      createCard(db, root, { type: "story", title: "还在做" });
      db.prepare("UPDATE cards SET version = 'V3', state = 'developing' WHERE id = 'C4'").run();
      db.close();
    }

    const CARDS = [
      t("version.section.cards"),
      `│  C2 过期提醒推送 (${t("card.state.done")})`,
      `│  C3 滚动卡顿 (${t("card.state.dropped")})`,
    ];

    it("review lists the open cards while some are not finished, and changes nothing", async () => {
      addOpenCard();
      const before = snapshot(root);
      expect(await cairn(root, "version", "review", "V3")).toEqual(
        ok(
          [
            V3_HEAD,
            "食材过期提醒",
            "",
            ...CARDS,
            `│  C4 还在做 (${t("card.state.developing")})`,
            "",
            t("version.openCards", { number: "V3" }),
            "C4 还在做 (developing)",
            "",
          ].join("\n"),
        ),
      );
      expect(snapshot(root)).toEqual(before);
    }, 20_000);

    it("review points at version verify once the cards are finished, and changes nothing", async () => {
      const before = snapshot(root);
      expect(await cairn(root, "version", "review", "V3")).toEqual(
        ok(
          [
            V3_HEAD,
            "食材过期提醒",
            "",
            ...CARDS,
            "",
            t("common.checkRecord", { path: nextCheckRecord(versionPaths(root, "V3").checks) }),
            t("version.review.nextVerify", { number: "V3" }),
            "",
          ].join("\n"),
        ),
      );
      expect(snapshot(root)).toEqual(before);
    }, 20_000);

    it("review points at release and unverify once verified, and changes nothing", async () => {
      sql("UPDATE versions SET verified_at = '2026-11-10' WHERE id = 'V3'");
      const before = snapshot(root);
      expect(await cairn(root, "version", "review", "V3")).toEqual(
        ok(
          [
            `V3  ${t("version.type.y")}   ${t("version.badge.verified")}`,
            "食材过期提醒",
            "",
            ...CARDS,
            "",
            t("common.checkRecord", { path: nextCheckRecord(versionPaths(root, "V3").checks) }),
            t("version.review.nextRelease", { number: "V3" }),
            "",
          ].join("\n"),
        ),
      );
      expect(snapshot(root)).toEqual(before);
    }, 20_000);

    it("review prints no Next line on a released version, verified or not", async () => {
      expect(await cairn(root, "version", "review", "0.1.0")).toEqual(
        ok([`0.1.0  V1   ${t("version.badge.released")}`, "首版", ""].join("\n")),
      );
      sql("UPDATE versions SET released_at = '2026-11-10', number = '0.2.0' WHERE id = 'V3'");
      const unverified = [
        `0.2.0  V3   ${t("version.badge.released")}`,
        "食材过期提醒",
        "",
        ...CARDS,
        "",
      ].join("\n");
      expect((await cairn(root, "version", "review", "V3")).stdout).toBe(unverified);
      sql("UPDATE versions SET verified_at = '2026-11-10' WHERE id = 'V3'");
      expect((await cairn(root, "version", "review", "V3")).stdout).toBe(unverified);
    }, 30_000);

    it("verify refuses while cards are open, listing them, and changes nothing", async () => {
      addOpenCard();
      const before = snapshot(root);
      expect(await cairn(root, "version", "verify", "V3")).toEqual(
        failed(`${t("version.openCards", { number: "V3" })}\nC4 还在做 (developing)`),
      );
      expect(snapshot(root)).toEqual(before);
      expect(verifiedAt("V3")).toBeNull();
    }, 20_000);

    it("verify marks the version and records one history row; again changes nothing", async () => {
      expect(await cairn(root, "version", "verify", "V3")).toEqual(
        success(t("version.verified", { number: "V3" })),
      );
      expect(verifiedAt("V3")).toMatch(/^\d{4}-\d{2}-\d{2}/);
      expect(history("V3")).toEqual([row(null, "verified")]);
      const before = snapshot(root);
      expect(await cairn(root, "version", "verify", "V3")).toEqual(
        success(t("version.alreadyVerified", { number: "V3" })),
      );
      expect(snapshot(root)).toEqual(before);
    }, 20_000);

    it("unverify takes it back and records one history row; refuses when not verified", async () => {
      expect((await cairn(root, "version", "verify", "V3")).status).toBe(0);
      expect(await cairn(root, "version", "unverify", "V3")).toEqual(
        success(t("version.unverified", { number: "V3" })),
      );
      expect(verifiedAt("V3")).toBeNull();
      expect(history("V3")).toEqual([row(null, "verified"), row("verified", "unverified")]);
      const before = snapshot(root);
      expect(await cairn(root, "version", "unverify", "V3")).toEqual(
        failed(t("version.notVerified", { number: "V3" })),
      );
      expect(snapshot(root)).toEqual(before);
    }, 30_000);

    it("verify and unverify refuse a released version, and change nothing", async () => {
      const released = failed(t("version.isReleased", { number: "0.1.0" }));
      const before = snapshot(root);
      expect(await cairn(root, "version", "verify", "0.1.0")).toEqual(released);
      expect(await cairn(root, "version", "unverify", "0.1.0")).toEqual(released);
      expect(snapshot(root)).toEqual(before);
      // 已确认过再发布的: verify 不打 already verified, unverify 也拒绝
      sql("UPDATE versions SET verified_at = '2026-11-10' WHERE id = 'V1'");
      const verified = snapshot(root);
      expect(await cairn(root, "version", "verify", "0.1.0")).toEqual(released);
      expect(await cairn(root, "version", "unverify", "0.1.0")).toEqual(released);
      expect(snapshot(root)).toEqual(verified);
    }, 40_000);

    it.each([
      ["-y", "error: unknown option '-y'\n"],
      ["--yes", "error: unknown option '--yes'\n"],
      ["-n", "error: unknown option '-n'\n"],
      ["--revoke", "error: unknown option '--revoke'\n"],
    ])("verify rejects the old flag %s", async (flag, stderr) => {
      const before = snapshot(root);
      expect(await cairn(root, "version", "verify", "V3", flag)).toEqual({
        stdout: "",
        stderr,
        status: 1,
      });
      expect(snapshot(root)).toEqual(before);
    });

    it.each([
      ["review", t("version.help.review")],
      ["verify", t("version.help.verify")],
      ["unverify", t("version.help.unverify")],
    ])("%s has its own help and takes no flags", async (name, description) => {
      expect((await cairn(root, "version", name, "--help")).stdout).toBe(
        [
          `Usage: cairn version ${name} [options] <version>`,
          "",
          description,
          "",
          "Arguments:",
          `  version     ${t("version.help.versionId")}`,
          "",
          "Options:",
          "  -h, --help  display help for command",
          "",
        ].join("\n"),
      );
    });

    it("verifyVersion and unverifyVersion return what the command prints from", () => {
      const db = openDb(cairnPaths(root).db);
      const ctx = { db, root, home: fakeProject.base };
      try {
        expect(verifyVersion(ctx, "V3")).toEqual({ id: "V3", changed: true });
        expect(verifyVersion(ctx, "V3")).toEqual({ id: "V3", changed: false });
        expect(unverifyVersion(ctx, "V3")).toBe("V3");
      } finally {
        db.close();
      }
    });
  });

  describe("material", () => {
    const json = (number: string) => versionPaths(root, number).json;
    const material = (...args: string[]) => cairn(root, "version", "material", ...args);

    it("ls lists nothing with the hint naming the real version, then add works with and without --tag", async () => {
      expect(await material("ls", "V3")).toEqual(
        ok(`${t("common.material.empty", { command: "version material add V3" })}\n`),
      );
      expect(await material("ls", "V2")).toEqual(
        ok(`${t("common.material.empty", { command: "version material add V2" })}\n`),
      );
      expect(await material("add", "V3", "/abs/docs/backlog.md")).toEqual(
        ok("1  /abs/docs/backlog.md\n"),
      );
      expect(
        (await material("add", "V3", "https://example.com/review/0.2.0", "--tag", "提审")).stdout,
      ).toBe("1  /abs/docs/backlog.md\n2  [提审] https://example.com/review/0.2.0\n");
      expect((await material("ls", "V3")).stdout).toBe(
        "1  /abs/docs/backlog.md\n2  [提审] https://example.com/review/0.2.0\n",
      );
      expect(readVersion(json("V3"))).toEqual({
        goal: "食材过期提醒",
        materials: [
          { source: "/abs/docs/backlog.md" },
          { source: "https://example.com/review/0.2.0", tag: "提审" },
        ],
      });
    }, 40_000);

    it('modify changes the source or the tag, --tag "" clears it, rm removes; removing the last drops the key', async () => {
      writeVersion(json("V3"), {
        ...readVersion(json("V3")),
        materials: [{ source: "a.md", tag: "规范" }, { source: "https://b" }],
      });
      expect((await material("modify", "V3", "1", "../b.md")).stdout).toBe(
        "1  [规范] ../b.md\n2  https://b\n",
      );
      expect((await material("modify", "V3", "2", "--tag", "链接")).stdout).toBe(
        "1  [规范] ../b.md\n2  [链接] https://b\n",
      );
      expect((await material("modify", "V3", "1", "--tag", "")).stdout).toBe(
        "1  ../b.md\n2  [链接] https://b\n",
      );
      expect((await material("modify", "V3", "1", "c.md", "--tag", "c")).stdout).toBe(
        "1  [c] c.md\n2  [链接] https://b\n",
      );
      expect(readVersion(json("V3")).materials).toEqual([
        { source: "c.md", tag: "c" },
        { source: "https://b", tag: "链接" },
      ]);
      expect((await material("rm", "V3", "1")).stdout).toBe("1  [链接] https://b\n");
      expect((await material("rm", "V3", "1")).stdout).toBe(
        `${t("common.material.empty", { command: "version material add V3" })}\n`,
      );
      expect(readVersion(json("V3"))).toEqual({ goal: "食材过期提醒" });
      expect(readFileSync(json("V3"), "utf8")).not.toContain("materials");
    }, 40_000);

    it("mv moves an item so that it ends up at --to, and prints the list", async () => {
      writeVersion(json("V3"), {
        ...readVersion(json("V3")),
        materials: [{ source: "a" }, { source: "b", tag: "t" }, { source: "c" }],
      });
      expect(await material("mv", "V3", "3", "--to", "1")).toEqual(ok("1  c\n2  a\n3  [t] b\n"));
      expect(readVersion(json("V3")).materials).toEqual([
        { source: "c" },
        { source: "a" },
        { source: "b", tag: "t" },
      ]);
    });

    it("all five actions work on a released version, where version gate add and version edit stay refused", async () => {
      expect((await material("ls", "0.1.0")).stdout).toBe(
        `${t("common.material.empty", { command: "version material add 0.1.0" })}\n`,
      );
      expect(
        (await material("add", "0.1.0", "/abs/release-notes.md", "--tag", "发版说明")).stdout,
      ).toBe("1  [发版说明] /abs/release-notes.md\n");
      expect((await material("modify", "0.1.0", "1", "/abs/提审材料.md")).stdout).toBe(
        "1  [发版说明] /abs/提审材料.md\n",
      );
      expect((await material("add", "0.1.0", "x")).stdout).toBe(
        "1  [发版说明] /abs/提审材料.md\n2  x\n",
      );
      expect((await material("mv", "0.1.0", "2", "--to", "1")).stdout).toBe(
        "1  x\n2  [发版说明] /abs/提审材料.md\n",
      );
      expect((await material("rm", "0.1.0", "1")).stdout).toBe("1  [发版说明] /abs/提审材料.md\n");
      expect((await material("ls", "0.1.0")).stdout).toBe("1  [发版说明] /abs/提审材料.md\n");
      expect(readVersion(json("V1")).materials).toEqual([
        { source: "/abs/提审材料.md", tag: "发版说明" },
      ]);
      expect((await cairn(root, "version", "gate", "add", "0.1.0", "x")).stderr).toBe(
        `${errorLine(t("version.isReleased", { number: "0.1.0" }))}\n`,
      );
      // version edit 要交互终端, cairn() 走不到封存检查; 用它的先算部件
      const db = openDb(cairnPaths(root).db);
      try {
        expect(() => prepareEditVersion({ db, root, home: fakeProject.base }, "0.1.0")).toThrow(
          new Error(t("version.isReleased", { number: "0.1.0" })),
        );
      } finally {
        db.close();
      }
    }, 40_000);

    it("changeVersionMaterials checks only that the version exists, and returns the written list", () => {
      const db = openDb(cairnPaths(root).db);
      try {
        const ctx = { db, root, home: fakeProject.base };
        expect(
          changeVersionMaterials(ctx, "0.1.0", { kind: "add", source: "a", tag: "t" }),
        ).toEqual({
          owner: "0.1.0",
          items: [{ source: "a", tag: "t" }],
        });
        expect(changeVersionMaterials(ctx, "0.1.0", { kind: "rm", no: "1" })).toEqual({
          owner: "0.1.0",
          items: [],
        });
        expect(readVersion(json("V1"))).toEqual({ goal: "首版" });
        expect(() => changeVersionMaterials(ctx, "9.9.9", { kind: "add", source: "a" })).toThrow(
          new NotFoundError("9.9.9", t("version.notFound", { number: "9.9.9" })),
        );
      } finally {
        db.close();
      }
    });

    it("refuses a missing version and the argument errors word for word, leaving version.json alone", async () => {
      writeVersion(json("V3"), {
        ...readVersion(json("V3")),
        materials: [{ source: "https://a" }, { source: "https://b" }],
      });
      const before = readFileSync(json("V3"), "utf8");
      expect(await material("ls", "9.9.9")).toEqual(
        failed(t("version.notFound", { number: "9.9.9" })),
      );
      expect(await material("add", "9.9.9", "a")).toEqual(
        failed(t("version.notFound", { number: "9.9.9" })),
      );
      expect(await material("modify", "V3", "1")).toEqual(
        failed(t("common.material.modifyNeedsChange")),
      );
      expect(await material("mv", "V3", "1")).toEqual(
        failed(t("common.list.moveNeedsTo", { shape: "<version> <no>" })),
      );
      expect(await material("mv", "V3", "1", "--to", "x")).toEqual(
        failed(t("common.list.positiveInteger", { flag: "--to", placeholder: "<position>" })),
      );
      expect(await material("mv", "V3", "1", "--to", "9")).toEqual(
        failed(t("common.items.positionOutOfRange", { position: 9, range: "1-2" })),
      );
      expect(await material("mv", "V3", "5", "--to", "1")).toEqual(
        failed(t("common.items.itemNotFound", { number: "5", range: "1-2", total: 2 })),
      );
      expect(await material("rm", "V3", "5")).toEqual(
        failed(t("common.items.itemNotFound", { number: "5", range: "1-2", total: 2 })),
      );
      expect(readFileSync(json("V3"), "utf8")).toBe(before);
    }, 40_000);

    it("refuses the old flags: no aliases", async () => {
      writeVersion(json("V3"), {
        ...readVersion(json("V3")),
        materials: [{ source: "https://a" }],
      });
      const before = readFileSync(json("V3"), "utf8");
      const unknownOption = (flag: string) => ({
        stdout: "",
        stderr: `error: unknown option '${flag}'\n`,
        status: 1,
      });
      expect(await material("--add", "a", "V3")).toEqual(unknownOption("--add"));
      expect(await material("--modify", "1", "V3")).toEqual(unknownOption("--modify"));
      expect(await material("--rm", "1", "V3")).toEqual(unknownOption("--rm"));
      expect((await material("V3", "--add", "a")).status).toBe(1);
      expect((await material("V3", "--add", "a")).stderr).toBe("error: unknown command 'V3'\n");
      expect(readFileSync(json("V3"), "utf8")).toBe(before);
    }, 40_000);

    it("runs for an agent: allow by default", async () => {
      expect(
        await cairnWithEnv(
          { AI_AGENT: "test-agent" },
          root,
          "version",
          "material",
          "add",
          "V3",
          "a",
        ),
      ).toEqual(ok("1  a\n"));
    });

    it("describes material and its five actions in lowercase english, with <version> first", async () => {
      // commander 按 80 列折行, 空白合成一个再比
      const help = async (...args: string[]) =>
        (await material(...args, "--help")).stdout.replace(/\s+/g, " ");
      expect(await help()).toContain(t("version.help.materials"));
      expect(await help("ls")).toContain("Usage: cairn version material ls [options] <version>");
      expect(await help("ls")).toContain(`Arguments: version ${t("version.help.versionId")}`);
      expect(await help("add")).toContain(
        "Usage: cairn version material add [options] <version> <source>",
      );
      expect(await help("modify")).toContain(
        "Usage: cairn version material modify [options] <version> <no> [source]",
      );
      expect(await help("rm")).toContain(
        "Usage: cairn version material rm [options] <version> <no>",
      );
      expect(await help("mv")).toContain(
        "Usage: cairn version material mv [options] <version> <no>",
      );
    }, 40_000);
  });

  describe("check and gate", () => {
    // V3 的清单: 1. ✓ 手动回归  2. ○ 真机回归  3. ○ 提审
    const GATES = [
      { item: "手动回归", check: true },
      { item: "真机回归", check: false },
      { item: "提审", check: false },
    ];
    let gatesFile: string;
    const gatesText = () => readFileSync(gatesFile, "utf8");

    beforeEach(() => {
      gatesFile = versionPaths(root, "V3").gates;
      writeGates(gatesFile, GATES);
    });

    const gate = (...args: string[]) => cairn(root, "version", "gate", ...args);
    /** 改了 V3 的检查点之后的 Success 行, 不带换行 */
    const edited = (text: string) => successLine(`V3: ${text}`);

    it("gate ls prints the numbered list, the no-checkpoints note, and refuses a missing version", async () => {
      expect(await gate("ls", "V3")).toEqual(
        ok(
          [
            t("version.section.gates"),
            "│  1. ✓ 手动回归",
            "│  2. ○ 真机回归",
            "│  3. ○ 提审",
            "",
          ].join("\n"),
        ),
      );
      expect(await gate("ls", "V2")).toEqual(ok(`${t("version.gate.none", { version: "V2" })}\n`));
      expect(await gate("ls", "9.9.9")).toEqual(failed(t("version.notFound", { number: "9.9.9" })));
    });

    it("gate add appends to the end, --at puts it at that position; prints Success and the numbered list", async () => {
      expect((await gate("add", "V3", "  更新截图 ")).stdout).toBe(
        [
          edited(t("version.gate.added", { at: 4, item: "更新截图" })),
          t("version.section.gates"),
          "│  1. ✓ 手动回归",
          "│  2. ○ 真机回归",
          "│  3. ○ 提审",
          "│  4. ○ 更新截图",
          "",
        ].join("\n"),
      );
      expect(readGates(gatesFile)).toEqual([...GATES, { item: "更新截图", check: false }]);
      expect((await gate("add", "V3", "提审", "--at", "2")).stdout).toBe(
        [
          edited(t("version.gate.added", { at: 2, item: "提审" })),
          t("version.section.gates"),
          "│  1. ✓ 手动回归",
          "│  2. ○ 提审",
          "│  3. ○ 真机回归",
          "│  4. ○ 提审",
          "│  5. ○ 更新截图",
          "",
        ].join("\n"),
      );
      expect(readGates(gatesFile)).toEqual([
        GATES[0],
        { item: "提审", check: false },
        GATES[1],
        GATES[2],
        { item: "更新截图", check: false },
      ]);
    });

    it("gate mv --to, modify and rm print Success and the numbered list", async () => {
      expect((await gate("mv", "V3", "3", "--to", "1")).stdout).toBe(
        [
          edited(t("version.gate.moved", { number: 3, to: 1 })),
          t("version.section.gates"),
          "│  1. ○ 提审",
          "│  2. ✓ 手动回归",
          "│  3. ○ 真机回归",
          "",
        ].join("\n"),
      );
      expect(readGates(gatesFile)).toEqual([GATES[2], GATES[0], GATES[1]]);
      expect((await gate("modify", "V3", "2", "手动回归 (iOS)")).stdout).toBe(
        [
          edited(t("version.gate.renamed", { number: 2, from: "手动回归", to: "手动回归 (iOS)" })),
          t("version.section.gates"),
          "│  1. ○ 提审",
          "│  2. ✓ 手动回归 (iOS)",
          "│  3. ○ 真机回归",
          "",
        ].join("\n"),
      );
      expect(readGates(gatesFile)).toEqual([
        GATES[2],
        { item: "手动回归 (iOS)", check: true },
        GATES[1],
      ]);
      expect((await gate("rm", "V3", "1")).stdout).toBe(
        [
          edited(t("version.gate.removed", { number: 1, item: "提审" })),
          t("version.section.gates"),
          "│  1. ✓ 手动回归 (iOS)",
          "│  2. ○ 真机回归",
          "",
        ].join("\n"),
      );
      expect(readGates(gatesFile)).toEqual([{ item: "手动回归 (iOS)", check: true }, GATES[1]]);
    });

    it("version check refuses the old flags with commander's message: no aliases", async () => {
      const before = gatesText();
      for (const [flag, args] of [
        ["--add", ["--add", "x"]],
        ["--at", ["--at", "1"]],
        ["--rm", ["--rm", "1"]],
        ["--mv", ["--mv", "1", "--to", "2"]],
        ["--rename", ["--rename", "1", "--to", "x"]],
        ["--to", ["--to", "1"]],
      ] as const) {
        expect(await cairn(root, "version", "check", "V3", ...args)).toEqual({
          stdout: "",
          stderr: `error: unknown option '${flag}'\n`,
          status: 1,
        });
      }
      expect(gatesText()).toBe(before);
    }, 40_000);

    it("describes check as ticking only, with --all including ticked checkpoints", async () => {
      expect((await cairn(root, "version", "check", "--help")).stdout).toBe(
        [
          "Usage: cairn version check [options] <version>",
          "",
          t("version.help.check"),
          "",
          "Arguments:",
          `  version     ${t("version.help.versionId")}`,
          "",
          "Options:",
          `  --all       ${t("version.help.checkAll")}`,
          "  -h, --help  display help for command",
          "",
        ].join("\n"),
      );
    });

    it("describes gate and its five actions in lowercase english, with <version> first", async () => {
      // commander 按 80 列折行, 空白合成一个再比
      const help = async (...args: string[]) =>
        (await gate(...args, "--help")).stdout.replace(/\s+/g, " ");
      expect(await help()).toContain(t("version.help.gate.description"));
      expect(await help("ls")).toContain("Usage: cairn version gate ls [options] <version>");
      expect(await help("add")).toContain(
        "Usage: cairn version gate add [options] <version> <checkpoint>",
      );
      expect(await help("add")).toContain(`--at <position> ${t("version.help.gate.at")}`);
      expect(await help("modify")).toContain(
        "Usage: cairn version gate modify [options] <version> <no> <checkpoint>",
      );
      expect(await help("rm")).toContain("Usage: cairn version gate rm [options] <version> <no>");
      expect(await help("mv")).toContain("Usage: cairn version gate mv [options] <version> <no>");
      expect(await help("mv")).toContain(`--to <position> ${t("version.help.gate.to")}`);
    }, 40_000);

    it("refuses a blank name, mv without --to and numbers that are not positive integers, before opening the project", async () => {
      const before = gatesText();
      expect(await gate("add", "V3", "  ")).toEqual(
        failed(t("version.gate.nameEmptyIn", { shape: "add <version> <checkpoint>" })),
      );
      expect(await gate("modify", "V3", "1", " ")).toEqual(
        failed(t("version.gate.nameEmptyIn", { shape: "modify <version> <no> <checkpoint>" })),
      );
      expect(await gate("mv", "V3", "1")).toEqual(failed(t("version.gate.moveNeedsTo")));
      expect(await gate("rm", "V3", "0")).toEqual(
        failed(t("version.gate.notPositive", { shape: "rm <version> <no>" })),
      );
      expect(await gate("rm", "V3", "abc")).toEqual(
        failed(t("version.gate.notPositive", { shape: "rm <version> <no>" })),
      );
      expect(await gate("modify", "V3", "x", "y")).toEqual(
        failed(t("version.gate.notPositive", { shape: "modify <version> <no> <checkpoint>" })),
      );
      expect(await gate("mv", "V3", "x", "--to", "1")).toEqual(
        failed(t("version.gate.notPositive", { shape: "mv <version> <no> --to <position>" })),
      );
      expect(await gate("add", "V3", "x", "--at", "1.5")).toEqual(
        failed(t("common.list.positiveInteger", { flag: "--at", placeholder: "<position>" })),
      );
      expect(await gate("mv", "V3", "1", "--to", "-1")).toEqual(
        failed(t("common.list.positiveInteger", { flag: "--to", placeholder: "<position>" })),
      );
      expect(gatesText()).toBe(before);
      // 不是 cairn 项目的目录: 参数检查在 openProject 之前
      expect((await cairn(fakeProject.base, "version", "gate", "add", "V3", " ")).stderr).toBe(
        `${errorLine(t("version.gate.nameEmptyIn", { shape: "add <version> <checkpoint>" }))}\n`,
      );
      expect((await cairn(fakeProject.base, "version", "gate", "rm", "V3", "x")).stderr).toBe(
        `${errorLine(t("version.gate.notPositive", { shape: "rm <version> <no>" }))}\n`,
      );
    }, 40_000);

    it("refuses numbers and positions out of range with the valid range; gates.json stays as it was", async () => {
      const before = gatesText();
      expect(await gate("rm", "V3", "4")).toEqual(
        failed(t("version.gate.notFound", { number: 4, range: "1-3", total: 3 })),
      );
      expect(await gate("mv", "V3", "9", "--to", "1")).toEqual(
        failed(t("version.gate.notFound", { number: 9, range: "1-3", total: 3 })),
      );
      expect(await gate("mv", "V3", "1", "--to", "4")).toEqual(
        failed(t("common.items.positionOutOfRange", { position: 4, range: "1-3" })),
      );
      expect(await gate("modify", "V3", "4", "x")).toEqual(
        failed(t("version.gate.notFound", { number: 4, range: "1-3", total: 3 })),
      );
      expect(await gate("add", "V3", "x", "--at", "5")).toEqual(
        failed(t("common.items.positionOutOfRange", { position: 5, range: "1-4" })),
      );
      expect(gatesText()).toBe(before);
    }, 40_000);

    it("refuses writes on a released version while ls still shows it; a verified one can still be changed", async () => {
      const released = versionPaths(root, "V1").gates;
      writeGates(released, GATES);
      const before = readFileSync(released, "utf8");
      const RELEASED = failed(t("version.isReleased", { number: "0.1.0" }));
      expect(await gate("add", "0.1.0", "x")).toEqual(RELEASED);
      expect(await gate("rm", "0.1.0", "1")).toEqual(RELEASED);
      expect(await gate("mv", "0.1.0", "1", "--to", "2")).toEqual(RELEASED);
      expect(await gate("modify", "0.1.0", "1", "x")).toEqual(RELEASED);
      expect(await gate("ls", "0.1.0")).toEqual(
        ok(
          [
            t("version.section.gates"),
            "│  1. ✓ 手动回归",
            "│  2. ○ 真机回归",
            "│  3. ○ 提审",
            "",
          ].join("\n"),
        ),
      );
      // 参数错误先于状态错误: 名称空白在打开项目之前就拒绝
      expect(await gate("add", "0.1.0", "  ")).toEqual(
        failed(t("version.gate.nameEmptyIn", { shape: "add <version> <checkpoint>" })),
      );
      expect(await gate("modify", "0.1.0", "1", " ")).toEqual(
        failed(t("version.gate.nameEmptyIn", { shape: "modify <version> <no> <checkpoint>" })),
      );
      expect(readFileSync(released, "utf8")).toBe(before);

      expect((await cairn(root, "version", "verify", "V3")).stdout).toBe(
        `${successLine(t("version.verified", { number: "V3" }))}\n`,
      );
      expect((await gate("add", "V3", "x")).status).toBe(0);
      expect((await gate("mv", "V3", "4", "--to", "1")).status).toBe(0);
      expect((await gate("modify", "V3", "1", "y")).status).toBe(0);
      expect((await gate("rm", "V3", "2")).status).toBe(0);
      expect(readGates(gatesFile)).toEqual([{ item: "y", check: false }, GATES[1], GATES[2]]);
    }, 40_000);

    it("every gate action needs <version>; check still needs it and --global is gone", async () => {
      for (const action of ["ls", "add", "modify", "rm", "mv"]) {
        expect(await gate(action)).toEqual({
          stdout: "",
          stderr: "error: missing required argument 'version'\n",
          status: 1,
        });
      }
      expect((await cairn(root, "version", "check")).stderr).toBe(
        "error: missing required argument 'version'\n",
      );
      expect((await cairn(root, "version", "check", "V3", "--global")).stderr).toBe(
        "error: unknown option '--global'\n",
      );
    }, 40_000);

    it("runs for an agent: allow by default", async () => {
      expect(
        (await cairnWithEnv({ AI_AGENT: "test-agent" }, root, "version", "gate", "rm", "V3", "2"))
          .stdout,
      ).toBe(
        [
          edited(t("version.gate.removed", { number: 2, item: "真机回归" })),
          t("version.section.gates"),
          "│  1. ✓ 手动回归",
          "│  2. ○ 提审",
          "",
        ].join("\n"),
      );
    });

    it("gate rm of the last checkpoint prints Success and the no-checkpoints note; version show still has no checkpoint section", async () => {
      writeGates(gatesFile, [{ item: "手动回归", check: true }]);
      expect((await gate("rm", "V3", "1")).stdout).toBe(
        [
          edited(t("version.gate.removed", { number: 1, item: "手动回归" })),
          t("version.gate.none", { version: "V3" }),
          "",
        ].join("\n"),
      );
      expect(readGates(gatesFile)).toEqual([]);
      expect((await cairn(root, "version", "show", "V3")).stdout).not.toContain(
        t("version.section.gates"),
      );
      expect((await cairn(root, "version", "show", "V3")).stdout).not.toContain(
        t("version.gate.none", { version: "V3" }),
      );
    });

    it("ticking one by one and --all need an interactive terminal, checked before the project is opened; gates.json stays as it was", async () => {
      const before = gatesText();
      const TTY = `${errorLine(t("version.checkNeedsTerminal"))}\n`;
      for (const args of [[], ["--all"]]) {
        const run = await cairn(root, "version", "check", "V3", ...args);
        expect(run.stderr).toBe(TTY);
        expect(run.status).toBe(1);
        // 不是 cairn 项目的目录: 终端检查在 openProject 之前
        expect((await cairn(fakeProject.base, "version", "check", "V3", ...args)).stderr).toBe(TTY);
      }
      expect(gatesText()).toBe(before);
    });

    it("check says there are no checkpoints instead of asking", async () => {
      expect(await cairnInTty(root, "version", "check", "V2")).toEqual(
        ok(`${t("version.gate.none", { version: "V2" })}\n`),
      );
    });

    it("check says every checkpoint is ticked instead of asking; gates.json stays as it was", async () => {
      writeGates(
        gatesFile,
        GATES.map((g) => ({ ...g, check: true })),
      );
      const before = gatesText();
      expect(await cairnInTty(root, "version", "check", "V3")).toEqual(
        ok(`${t("version.allTicked")}\n`),
      );
      expect(gatesText()).toBe(before);
    });

    it("gatesToCheck: unticked ones by default, all with all; empty without checkpoints; refuses a released version, a verified one is fine", () => {
      const db = openDb(cairnPaths(root).db);
      const ctx = { db, root, home: fakeProject.base };
      try {
        expect(gatesToCheck(ctx, "V3", false)).toEqual({
          label: "V3",
          gates: GATES,
          questions: [
            { no: 2, item: "真机回归", check: false },
            { no: 3, item: "提审", check: false },
          ],
        });
        expect(gatesToCheck(ctx, "V3", true).questions).toEqual([
          { no: 1, item: "手动回归", check: true },
          { no: 2, item: "真机回归", check: false },
          { no: 3, item: "提审", check: false },
        ]);
        // 全部已勾: 不带 all 时没有要问的, 清单照给
        writeGates(
          gatesFile,
          GATES.map((g) => ({ ...g, check: true })),
        );
        expect(gatesToCheck(ctx, "V3", false).questions).toEqual([]);
        expect(gatesToCheck(ctx, "V3", false).gates).toHaveLength(3);
        // 没有检查点
        expect(gatesToCheck(ctx, "V2", false)).toEqual({
          label: "V2",
          gates: [],
          questions: [],
        });
        expect(gatesToCheck(ctx, "V2", true).questions).toEqual([]);
        // 已发布拒绝, verified 照常
        writeGates(versionPaths(root, "V1").gates, GATES);
        expect(() => gatesToCheck(ctx, "0.1.0", true)).toThrow(
          new Error(t("version.isReleased", { number: "0.1.0" })),
        );
        verifyVersion(ctx, "V3");
        expect(gatesToCheck(ctx, "V3", true).questions).toHaveLength(3);
      } finally {
        db.close();
      }
    });

    it("checkVersionGate writes only that checkpoint, rereading gates.json; refuses a released version", () => {
      const db = openDb(cairnPaths(root).db);
      const ctx = { db, root, home: fakeProject.base };
      try {
        expect(checkVersionGate(ctx, "V3", 3, true)).toEqual({
          label: "V3",
          gates: [GATES[0], GATES[1], { item: "提审", check: true }],
        });
        expect(readGates(gatesFile)).toEqual([GATES[0], GATES[1], { item: "提审", check: true }]);
        // 别处在两次之间改了文件: 以重新读到的为准, 不拿旧数组覆盖
        writeGates(gatesFile, [...readGates(gatesFile), { item: "更新截图", check: false }]);
        checkVersionGate(ctx, "V3", 1, false);
        expect(readGates(gatesFile)).toEqual([
          { item: "手动回归", check: false },
          GATES[1],
          { item: "提审", check: true },
          { item: "更新截图", check: false },
        ]);
        const released = versionPaths(root, "V1").gates;
        writeGates(released, GATES);
        const before = readFileSync(released, "utf8");
        expect(() => checkVersionGate(ctx, "0.1.0", 2, true)).toThrow(
          new Error(t("version.isReleased", { number: "0.1.0" })),
        );
        expect(readFileSync(released, "utf8")).toBe(before);
      } finally {
        db.close();
      }
    });

    it("addVersionGate and renameVersionGate refuse a blank name without command usage; gates.json stays as it was", () => {
      const db = openDb(cairnPaths(root).db);
      const ctx = { db, root, home: fakeProject.base };
      try {
        const before = gatesText();
        expect(() => addVersionGate(ctx, "V3", "  ")).toThrow(
          new Error(t("version.gate.nameEmpty")),
        );
        expect(() => renameVersionGate(ctx, "V3", 1, " ")).toThrow(
          new Error(t("version.gate.nameEmpty")),
        );
        expect(gatesText()).toBe(before);
      } finally {
        db.close();
      }
    });

    it("version show numbers the checkpoints", async () => {
      const out = (await cairn(root, "version", "show", "V3")).stdout;
      expect(out).toBe(
        [
          V3_HEAD,
          "食材过期提醒",
          "",
          t("version.section.cards"),
          `│  C2 过期提醒推送 (${t("card.state.done")})`,
          `│  C3 滚动卡顿 (${t("card.state.dropped")})`,
          "",
          t("version.section.gates"),
          "│  1. ✓ 手动回归",
          "│  2. ○ 真机回归",
          "│  3. ○ 提审",
          "",
          versionPaths(root, "V3").json,
          "",
        ].join("\n"),
      );
    });
  });
});

// 已确认 (verified) 后改目标、怎样算达成要先 version unverify, 检查点、materials、构建号、标签照旧;
// 已发布的只剩 materials、构建号、标签, version rm 也拒绝。先查发布再查确认: 发布前一定 verify 过, 已发布的报 released
// 测试名前的编号是验收条目的序号; version check 要交互终端, 用伪终端跑 (utils/pty.ts); version edit 的伪终端在 edit-commands.test.ts
describe("verified and released versions", () => {
  let fakeProject: FakeProject;
  let root: string;
  const unverifyFirst = (n: string) =>
    failed(t("common.refusal.unverifyVersionFirst", { number: n }));
  const GATES = [{ item: "手动回归", check: false }];
  const text = (n: string) => readFileSync(versionPaths(root, n).json, "utf8");
  const gatesText = (n: string) => readFileSync(versionPaths(root, n).gates, "utf8");

  // V1 发布成 0.1.1、没有卡片; V2 发布成 0.2.0、有一张完成的卡; V3 (Y)、V4 (X) 已确认; 发布的两个发布前也确认过
  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    createNewVersion(ctx, "z", "扫码修复");
    createNewVersion(ctx, "y", "食材过期提醒");
    createNewVersion(ctx, "y", "分享清单");
    createNewVersion(ctx, "x", "大改版");
    const card = createCard(db, root, { type: "story", title: "过期提醒推送" });
    db.prepare(`UPDATE cards SET version = 'V2', state = 'done' WHERE id = '${card}'`).run();
    for (const n of ["V1", "V2", "V3", "V4"]) {
      writeGates(versionPaths(root, n).gates, GATES);
      verifyVersion(ctx, n);
    }
    releaseVersion(db, "V1", "0.1.1");
    releaseVersion(db, "V2", "0.2.0");
    sealVersion(db, "V2");
    db.close();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  it("1: version set -g on a verified version (V3) is refused, writing nothing, until version unverify", async () => {
    const before = text("V3");
    const refused = unverifyFirst("V3");
    expect(await cairn(root, "version", "set", "V3", "-g", "新目标")).toEqual(refused);
    expect(await cairn(root, "version", "set", "V3", "-g", "")).toEqual(refused);
    expect(await cairn(root, "version", "set", "V3", "-g", "新目标", "--build", "b")).toEqual(
      refused,
    );
    expect(text("V3")).toBe(before);
    expect(await cairn(root, "version", "unverify", "V3")).toEqual(
      success(t("version.unverified", { number: "V3" })),
    );
    expect(await cairn(root, "version", "set", "V3", "-g", "新目标")).toEqual(
      success(t("version.recordUpdated", { number: "V3", changes: "goal 新目标" })),
    );
    expect(readVersion(versionPaths(root, "V3").json)).toEqual({ goal: "新目标" });
  }, 40_000);

  it("2: version criteria add on a verified X version (V4) is refused, writing nothing; ls still works", async () => {
    const json = versionPaths(root, "V4").json;
    writeVersion(json, { ...readVersion(json), criteria: ["老用户一周内迁移过半"] });
    const before = text("V4");
    expect(await cairn(root, "version", "criteria", "add", "V4", "新用户次日留存过半")).toEqual(
      unverifyFirst("V4"),
    );
    expect(text("V4")).toBe(before);
    expect(await cairn(root, "version", "criteria", "ls", "V4")).toEqual(
      ok("1  老用户一周内迁移过半\n"),
    );
  }, 40_000);

  it("3: gate add, material add and set --build still work on a verified version (V3), which stays verified", async () => {
    expect(await cairn(root, "version", "gate", "add", "V3", "真机回归")).toEqual(
      ok(
        [
          successLine(`V3: ${t("version.gate.added", { at: 2, item: "真机回归" })}`),
          t("version.section.gates"),
          "│  1. ○ 手动回归",
          "│  2. ○ 真机回归",
          "",
        ].join("\n"),
      ),
    );
    expect(await cairn(root, "version", "material", "add", "V3", "/abs/提审材料.md")).toEqual(
      ok("1  /abs/提审材料.md\n"),
    );
    expect(await cairn(root, "version", "set", "V3", "--build", "b1")).toEqual(
      success(t("version.recordUpdated", { number: "V3", changes: "build b1" })),
    );
    expect(readVersion(versionPaths(root, "V3").json)).toEqual({
      goal: "分享清单",
      build: "b1",
      materials: [{ source: "/abs/提审材料.md" }],
    });
    expect(readGates(versionPaths(root, "V3").gates)).toEqual([
      { item: "手动回归", check: false },
      { item: "真机回归", check: false },
    ]);
    expect((await cairn(root, "version", "ls")).stdout).toContain(
      `V3  ${t("version.type.y")}   ${t("version.badge.verified")}`,
    );
  }, 40_000);

  it("4: on a released version (0.2.0, V2) set -g, criteria add and gate add are refused; material add and set --build --tag work", async () => {
    const before = text("V2");
    const gatesBefore = gatesText("V2");
    const refused = failed(t("version.isReleased", { number: "0.2.0" }));
    expect(await cairn(root, "version", "set", "0.2.0", "-g", "新目标")).toEqual(refused);
    expect(await cairn(root, "version", "criteria", "add", "0.2.0", "x")).toEqual(refused);
    expect(await cairn(root, "version", "gate", "add", "0.2.0", "x")).toEqual(refused);
    expect(text("V2")).toBe(before);
    expect(gatesText("V2")).toBe(gatesBefore);
    expect(await cairn(root, "version", "material", "add", "0.2.0", "/abs/发版说明.md")).toEqual(
      ok("1  /abs/发版说明.md\n"),
    );
    expect(
      await cairn(root, "version", "set", "0.2.0", "--build", "b2", "--tag", "v0.2.0"),
    ).toEqual(
      success(t("version.recordUpdated", { number: "0.2.0", changes: "build b2, tag v0.2.0" })),
    );
    expect(readVersion(versionPaths(root, "V2").json)).toEqual({
      goal: "食材过期提醒",
      build: "b2",
      tag: "v0.2.0",
      materials: [{ source: "/abs/发版说明.md" }],
    });
    expect(gatesText("V2")).toBe(gatesBefore);
  }, 40_000);

  it("5: version rm refuses a released version without cards (0.1.1, V1), keeping its row and directory", async () => {
    expect(await cairn(root, "version", "rm", "0.1.1")).toEqual(
      failed(t("version.isReleased", { number: "0.1.1" })),
    );
    expect(existsSync(versionPaths(root, "V1").json)).toBe(true);
    expect((await cairn(root, "version", "ls", "-r")).stdout).toContain(
      `0.1.1  V1   ${t("version.badge.released")}`,
    );
    // 有卡片的已发布版本也先报已发布
    expect(await cairn(root, "version", "rm", "0.2.0")).toEqual(
      failed(t("version.isReleased", { number: "0.2.0" })),
    );
    // 已确认没发布、没有卡片的照旧能删: 删除只看发布和卡片
    expect(await cairn(root, "version", "rm", "V3")).toEqual(
      success(t("version.removed", { number: "V3" })),
    );
    expect(existsSync(versionPaths(root, "V3").dir)).toBe(false);
  }, 40_000);

  describe("version check and release in a real terminal", () => {
    let term: PtyTerminal;

    beforeEach(() => {
      term = openPty(100, 24);
    });

    afterEach(() => {
      term.dispose();
    });

    it("3: ticks a checkpoint of a verified version (V3)", async () => {
      term.run(root, "version", "check", "V3");
      await term.waitFor(t("version.prompt.gateCheckQuestion", { number: "1.", item: "手动回归" }));
      await term.press("y");
      expect(await term.exited()).toBe(0);
      expect(term.buffer()).toContain("│  1. ✓ 手动回归");
      expect(readGates(versionPaths(root, "V3").gates)).toEqual([
        { item: "手动回归", check: true },
      ]);
    });

    it("4: refuses a released version (0.2.0, V2) before asking; gates.json stays", async () => {
      const before = gatesText("V2");
      term.run(root, "version", "check", "0.2.0");
      expect(await term.exited()).toBe(1);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        errorLine(t("version.isReleased", { number: "0.2.0" })),
      ]);
      expect(gatesText("V2")).toBe(before);
    });

    it("version release refuses a released version (0.2.0, V2) before asking; .cairn/ stays", async () => {
      const before = snapshot(root);
      term.run(root, "version", "release", "0.2.0", "-m", "能扫码了");
      expect(await term.exited()).toBe(1);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        errorLine(t("version.isReleased", { number: "0.2.0" })),
      ]);
      expect(snapshot(root)).toEqual(before);
    });
  });

  it("services refuse a verified version with unverifyVersionFirst, a released one as released", () => {
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    try {
      const refusal = { refusal: { kind: "unverifyVersionFirst", number: "V3" } };
      const message = t("common.refusalFact.unverifyVersionFirst", { number: "V3" });
      expect(refusalOf(() => setVersion(ctx, "V3", { goal: "x" }))).toEqual({
        ...refusal,
        message,
      });
      for (const change of [
        { kind: "add", text: "x" },
        { kind: "rm", no: "9" },
      ] as const) {
        expect(refusalOf(() => changeVersionCriteria(ctx, "V3", change))).toEqual({
          ...refusal,
          message,
        });
      }
      expect(() => setVersion(ctx, "V2", { goal: "x" })).toThrow(
        new Error(t("version.isReleased", { number: "0.2.0" })),
      );
      expect(() => changeVersionCriteria(ctx, "0.2.0", { kind: "add", text: "x" })).toThrow(
        new Error(t("version.isReleased", { number: "0.2.0" })),
      );
      expect(() => deleteVersion(ctx, "0.1.1")).toThrow(
        new Error(t("version.isReleased", { number: "0.1.1" })),
      );
    } finally {
      db.close();
    }
  });
});

// 第一次发布先问起始版本号; 已经发布过版本的不问, 带了也不收
describe("starting version number", () => {
  let fakeProject: FakeProject;
  let root: string;

  // V1、V2 都是 Y 版本, 都已确认, 各有一张完成的卡片; 还没发布过版本
  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    withCtx((ctx) => {
      for (const title of ["扫码录入", "过期提醒"]) {
        const { id } = createNewVersion(ctx, "y", title, ["手动回归"]);
        const card = createCard(ctx.db, root, { type: "story", title });
        ctx.db.prepare("UPDATE cards SET version = ?, state = 'done' WHERE id = ?").run(id, card);
        verifyVersion(ctx, id);
        checkVersionGate(ctx, id, 1, true);
      }
    });
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  function withCtx<T>(run: (ctx: Ctx) => T): T {
    const db = openDb(cairnPaths(root).db);
    try {
      return run({ db, root, home: fakeProject.base });
    } finally {
      db.close();
    }
  }

  const release = (id: string, startNumber?: string) =>
    withCtx((ctx) =>
      commitRelease(ctx, prepareRelease(ctx, id), { message: "能扫码了", startNumber }),
    );
  /** 编号、版本号、版本说明, 和 release.md 的第一行 */
  const released = (id: string) =>
    withCtx((ctx) => {
      const { row, notes, changelog } = versionDetail(ctx, id);
      return [row.number, notes, changelog[0]];
    });

  it("commitRelease takes it for the first release; the next one goes on from it", () => {
    expect(withCtx((ctx) => prepareRelease(ctx, "V1"))).toMatchObject({
      number: "0.1.0",
      first: true,
    });
    expect(release("V1", "1.2.0").number).toBe("1.2.0");
    expect(released("V1")).toEqual(["1.2.0", "能扫码了", "# 1.2.0"]);
    expect(withCtx((ctx) => prepareRelease(ctx, "V2"))).toMatchObject({
      base: "1.2.0",
      number: "1.3.0",
      first: false,
    });
  });

  it("is asked for once even when it was 0.0.0", () => {
    release("V1", "0.0.0");
    expect(withCtx((ctx) => prepareRelease(ctx, "V2"))).toMatchObject({
      number: "0.1.0",
      first: false,
    });
  });

  it("commitRelease refuses one that is not X.Y.Z, writing nothing", () => {
    const before = snapshot(root);
    for (const wrong of ["1.2", "v1.2.0", "1.2.0-beta.1", ""]) {
      expect(() => release("V1", wrong)).toThrow(
        new Error(t("version.invalidNumber", { number: wrong })),
      );
    }
    expect(released("V1")).toEqual([null, null, undefined]);
    expect(existsSync(versionPaths(root, "V1").release)).toBe(false);
    expect(snapshot(root)).toEqual(before);
  });

  it("commitRelease refuses one once a version is released, writing nothing", () => {
    release("V1");
    const before = snapshot(root);
    expect(() => release("V2", "1.2.0")).toThrow(new Error(t("version.startNumberNotFirst")));
    expect(released("V2")).toEqual([null, null, undefined]);
    expect(existsSync(versionPaths(root, "V2").release)).toBe(false);
    expect(snapshot(root)).toEqual(before);
  });

  describe("in a real terminal", () => {
    let term: PtyTerminal;
    const question = t("version.prompt.startNumber");
    const run = (id: string) => term.run(root, "version", "release", id, "-m", "能扫码了");

    beforeEach(() => {
      term = openPty(100, 40);
    });

    afterEach(() => {
      term.dispose();
    });

    it("says the format and stays until it is X.Y.Z; the summary and the result show it", async () => {
      run("V1");
      await term.waitFor(question);
      expect(term.buffer()).not.toContain(t("version.release.summary"));
      await term.press("\x7f\x7f\r"); // 0.1.0 → 0.1
      await term.waitFor(t("version.prompt.numberFormat"));
      await term.press("\x15v1.2.0\r");
      await term.waitFor("v1.2.0");
      expect(term.buffer().join("\n")).toContain(t("version.prompt.numberFormat"));
      await term.press("\x15\r");
      expect(term.buffer().join("\n")).toContain(t("version.prompt.numberFormat"));
      await term.press("1.2.0\r");
      await term.waitFor(t("version.prompt.releaseQuestion", { id: "V1", number: "1.2.0" }));
      expect(term.buffer()).toContain(
        `│  ${t("version.release.firstHead", { id: "V1", number: "1.2.0", type: t("version.type.y") })}`,
      );
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(term.buffer()).toContain(
        successLine(t("version.released", { id: "V1", number: "1.2.0" })),
      );
      expect(released("V1")).toEqual(["1.2.0", "能扫码了", "# 1.2.0"]);
    });

    it("spaces around the number are left out", async () => {
      run("V1");
      await term.waitFor(question);
      await term.press("\x15 1.2 \r");
      await term.waitFor(t("version.prompt.numberFormat"));
      await term.press("\x15 1.2.0 \r");
      await term.waitFor(t("version.prompt.releaseQuestion", { id: "V1", number: "1.2.0" }));
      expect(term.buffer()).toContain(
        `│  ${t("version.release.firstHead", { id: "V1", number: "1.2.0", type: t("version.type.y") })}`,
      );
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(released("V1")).toEqual(["1.2.0", "能扫码了", "# 1.2.0"]);
    });

    it("Esc cancels, writing nothing", async () => {
      const before = snapshot(root);
      run("V1");
      await term.waitFor(question);
      await term.press("\x1b");
      expect(await term.exited()).toBe(0);
      expect(term.buffer()).not.toContain(t("version.release.summary"));
      // 取消时直接退出, 数据库旁边留着空的 -wal、-shm; 再开关一次才收掉
      expect(released("V1")).toEqual([null, null, undefined]);
      expect(snapshot(root)).toEqual(before);
    });

    it("is not asked for once a version is released", async () => {
      release("V1", "1.2.0");
      run("V2");
      await term.waitFor(t("version.prompt.releaseQuestion", { id: "V2", number: "1.3.0" }));
      expect(term.buffer().join("\n")).not.toContain(question);
      expect(term.buffer()).toContain(
        `│  ${t("version.release.head", { id: "V2", number: "1.3.0", type: t("version.type.y"), base: "1.2.0" })}`,
      );
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      expect(released("V2")).toEqual(["1.3.0", "能扫码了", "# 1.3.0"]);
    });
  });
});

// version merge 改卡片的归属, 把被并入版本的目录移进目标版本; 不提问, 内容不自动并
// 测试名前的编号是验收条目的序号
describe("version merge", () => {
  let fakeProject: FakeProject;
  let root: string;
  const v2Files = () => {
    const { json, gates, checks } = versionPaths(root, "V2");
    return [json, gates, join(checks, "2026-12-22-round-1.md")].map((f) => readFileSync(f, "utf8"));
  };
  const movedDir = (from: string, into: string) =>
    join(versionPaths(root, into).dir, `from-${from}`);
  const moved = (from: string, into: string) =>
    t("version.mergedMoved", { path: movedDir(from, into) });

  // V1 发布成 0.1.0, V5 发布成 1.0.0; V2 (Y) 是目标, 有内容; V3 (Y) 有技术讨论的 Story C1、开发中的 Bug C2 (T1 实现中, T2 待开始),
  // V3 确认过又撤掉, 留下两条状态历史; V4 (Z) 空着; V6 (Y) 空着、已确认
  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    createNewVersion(ctx, "y", "首版");
    createNewVersion(ctx, "y", "食材过期提醒");
    createNewVersion(ctx, "y", "扫码修复");
    createNewVersion(ctx, "z", "热修复");
    createNewVersion(ctx, "x", "大改版");
    createNewVersion(ctx, "y", "分享清单");
    const v2 = versionPaths(root, "V2");
    writeVersion(v2.json, { goal: "食材过期提醒", criteria: ["推送当天到达"] });
    writeGates(v2.gates, [{ item: "手动回归", check: true }]);
    mkdirSync(v2.checks);
    writeFileSync(join(v2.checks, "2026-12-22-round-1.md"), "# 第 1 轮\n");
    verifyVersion(ctx, "V3");
    unverifyVersion(ctx, "V3");
    verifyVersion(ctx, "V6");
    createCard(db, root, { type: "story", title: "过期提醒推送" });
    createCard(db, root, { type: "bug", title: "扫码识别不到" });
    db.prepare("UPDATE cards SET version = 'V3', state = 'discussing' WHERE id = 'C1'").run();
    db.prepare("UPDATE cards SET version = 'V3', state = 'developing' WHERE id = 'C2'").run();
    createTask(db, root, { cardId: "C2", title: "补光" }, "en");
    createTask(db, root, { cardId: "C2", title: "换识别库" }, "en");
    db.prepare("UPDATE tasks SET state = 'doing', assignee = 'subagent' WHERE id = 'T1'").run();
    releaseVersion(db, "V1", "0.1.0");
    releaseVersion(db, "V5", "1.0.0");
    db.close();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  /** 读出卡片、Task 和 V3 的状态历史, 用来比合并前后 */
  function rows() {
    const db = openDb(cairnPaths(root).db);
    try {
      return {
        cards: db.prepare("SELECT id, state, version FROM cards ORDER BY id").all(),
        tasks: db.prepare("SELECT * FROM tasks ORDER BY id").all(),
        history: db
          .prepare("SELECT * FROM history WHERE kind = 'version' AND object_id = 'V3' ORDER BY id")
          .all(),
      };
    } finally {
      db.close();
    }
  }

  it("1, 2: moves V3's cards to V2 with their states and tasks, moves V3's directory into V2's from-V3/ unchanged, asks nothing in a pipe and leaves V2's files alone", async () => {
    // 目标、检查点, 两轮核对记录, 一份文档, 和 V3 自己以前并进来的 V9
    const v3 = versionPaths(root, "V3");
    writeVersion(v3.json, { goal: "扫码修复", criteria: ["暗光下能扫"] });
    writeGates(v3.gates, [{ item: "提审", check: true }]);
    const nested = join(v3.dir, "from-V9", "checks");
    mkdirSync(v3.checks);
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(v3.checks, "2026-12-20-round-1.md"), "# V3 第 1 轮  \n\n");
    writeFileSync(join(v3.checks, "2026-12-21-round-2.md"), "# V3 第 2 轮");
    writeFileSync(join(v3.dir, "范围.md"), "只修扫码\n");
    writeFileSync(join(nested, "2026-12-18-round-1.md"), "# V9 第 1 轮\n");
    const before = rows();
    const files = v2Files();
    const v3Files = filesIn(v3.dir);
    expect(cairnWithInput("", root, "version", "merge", "V3", "--into", "V2")).toEqual(
      ok(
        [
          successLine(t("version.merged", { from: "V3", into: "V2" })),
          t("version.section.cards"),
          `│  C1 过期提醒推送 (${cardStateName("discussing")})`,
          `│  C2 扫码识别不到 (${cardStateName("developing")})`,
          moved("V3", "V2"),
          "",
        ].join("\n"),
      ),
    );
    expect(rows()).toEqual({
      ...before,
      cards: [
        { id: "C1", state: "discussing", version: "V2" },
        { id: "C2", state: "developing", version: "V2" },
      ],
    });
    expect(v2Files()).toEqual(files);
    expect(existsSync(v3.dir)).toBe(false);
    expect(Object.keys(v3Files)).toHaveLength(6);
    expect(filesIn(movedDir("V3", "V2"))).toEqual(v3Files);
    expect(await cairn(root, "version", "show", "V3")).toEqual(
      failed(t("version.notFound", { number: "V3" })),
    );
    const shown = (await cairn(root, "version", "show", "V2")).stdout.split("\n");
    const at = shown.indexOf(t("version.section.checkRecords"));
    expect(shown.slice(at + 1, shown.indexOf("", at))).toEqual(
      [
        "checks/2026-12-22-round-1.md",
        "from-V3/checks/2026-12-21-round-2.md",
        "from-V3/checks/2026-12-20-round-1.md",
        "from-V3/from-V9/checks/2026-12-18-round-1.md",
      ].map((name) => `│  ${join(versionPaths(root, "V2").dir, name)}`),
    );
    expect((await cairn(root, "card", "show", "C2")).stdout.split("\n")[1]).toBe(
      [
        `${t("card.show.fact.type")}: ${t("card.type.bug")}`,
        `${t("card.show.fact.version")}: V2`,
      ].join(" | "),
    );
    expect((await cairn(root, "lint", "V2", "C1", "C2")).status).toBe(0);
  }, 40_000);

  it("merges an empty version without checks/ and without a cards section, also a verified one into a patch (Z)", async () => {
    const v6Files = filesIn(versionPaths(root, "V6").dir);
    expect(Object.keys(v6Files)).toEqual(["gates.json", "version.json"]);
    expect(await cairn(root, "version", "merge", "v6", "--into", "v4")).toEqual(
      ok(
        [successLine(t("version.merged", { from: "V6", into: "V4" })), moved("V6", "V4"), ""].join(
          "\n",
        ),
      ),
    );
    expect(filesIn(movedDir("V6", "V4"))).toEqual(v6Files);
    expect(existsSync(versionPaths(root, "V6").dir)).toBe(false);
    expect((await cairn(root, "version", "ls")).stdout).not.toContain("V6");
  });

  it("3: refuses each failed check with one line, in order, changing nothing", async () => {
    const db = openDb(cairnPaths(root).db);
    verifyVersion({ db, root, home: fakeProject.base }, "V2");
    db.close();
    const before = snapshot(root);
    const cases: [string[], Run][] = [
      // 先查两个都存在, 再查发布: 被并入的先查
      [["V9", "--into", "V2"], failed(t("version.notFound", { number: "V9" }))],
      [["0.1.0", "--into", "V9"], failed(t("version.notFound", { number: "V9" }))],
      [["0.1.0", "--into", "1.0.0"], failed(t("version.isReleased", { number: "0.1.0" }))],
      [["V1", "--into", "V2"], failed(t("version.isReleased", { number: "0.1.0" }))],
      [["V3", "--into", "V5"], failed(t("version.isReleased", { number: "1.0.0" }))],
      [["V2", "--into", "1.0.0"], failed(t("version.isReleased", { number: "1.0.0" }))],
      // 同一个先于目标已确认
      [["V2", "--into", "v2"], failed(t("version.mergeSelf", { number: "V2" }))],
      [["V3", "--into", "V2"], failed(t("common.refusal.unverifyVersionFirst", { number: "V2" }))],
      [["V3", "--into", "V4"], failed(t("version.hasStories", { number: "V3", cards: "C1" }))],
    ];
    for (const [args, result] of cases) {
      expect(await cairn(root, "version", "merge", ...args)).toEqual(result);
    }
    expect(snapshot(root)).toEqual(before);
  }, 40_000);

  it("needs --into", async () => {
    expect(await cairn(root, "version", "merge", "V3")).toEqual({
      stdout: "",
      stderr: "error: required option '--into <version>' not specified\n",
      status: 1,
    });
  });

  it("writes nothing when a card.json it reads is malformed: V3 and its cards stay", () => {
    writeFileSync(join(root, ".cairn/cards/C2/card.json"), "{");
    const before = snapshot(root);
    const db = openDb(cairnPaths(root).db);
    try {
      expect(() => mergeVersion({ db, root, home: fakeProject.base }, "V3", "V2")).toThrow(
        JsonFileError,
      );
    } finally {
      db.close();
    }
    expect(snapshot(root)).toEqual(before);
  });

  it("fails when V2 already has a from-V3/ with files in it: cards, rows and both directories stay", async () => {
    const taken = movedDir("V3", "V2");
    mkdirSync(taken);
    writeFileSync(join(taken, "a.md"), "手工放的\n");
    const before = snapshot(root);
    const run = await cairn(root, "version", "merge", "V3", "--into", "V2");
    expect({ stdout: run.stdout, status: run.status }).toEqual({ stdout: "", status: 1 });
    expect(run.stderr).toContain("ENOTEMPTY");
    expect(snapshot(root)).toEqual(before);
  });

  it("4: says in --help that it moves the directory and does not merge its content", async () => {
    const help = (await cairn(root, "version", "merge", "--help")).stdout;
    expect(help).toContain("Usage: cairn version merge [options] <version>");
    expect(help.replace(/\s+/g, " ")).toContain(t("version.help.merge"));
    expect(help.replace(/\s+/g, " ")).toContain(`--into <version> ${t("version.help.into")}`);
  });

  it("mergeVersion returns what the command prints from", () => {
    const db = openDb(cairnPaths(root).db);
    try {
      expect(mergeVersion({ db, root, home: fakeProject.base }, "V3", "V2")).toEqual({
        from: "V3",
        into: "V2",
        cards: [
          { id: "C1", title: "过期提醒推送", state: "discussing", type: "story" },
          { id: "C2", title: "扫码识别不到", state: "developing", type: "bug" },
        ],
        dir: movedDir("V3", "V2"),
      });
    } finally {
      db.close();
    }
  });
});

// 标记版本谁在核; 测试名前的编号是验收条目的节和序号
describe.each(["en", "zh-CN"] as const)("version reviewer in %s", (language) => {
  let fakeProject: FakeProject;
  let root: string;
  let home: string;

  // V1 已发布; V2 (Y) 有完成的 C1、废弃的 C2; V3 (Y) 有完成的 C3、开发中的 C4 和它没完成的 T1; V4 (Z) 没有卡片
  beforeEach(() => {
    initI18n(language);
    fakeProject = fakeInit();
    root = fakeProject.root;
    home = join(fakeProject.base, "home");
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    writeFileSync(globalDataPaths(home).configure, JSON.stringify({ language }));
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    createNewVersion(ctx, "y", "首版");
    createNewVersion(ctx, "y", "食材过期提醒");
    createNewVersion(ctx, "y", "导出和分享");
    createNewVersion(ctx, "z");
    createCard(db, root, { type: "story", title: "过期提醒推送" });
    createCard(db, root, { type: "debt", title: "滚动卡顿" });
    createCard(db, root, { type: "bug", title: "扫码识别不到" });
    createCard(db, root, { type: "story", title: "导出购物清单" });
    db.prepare("UPDATE cards SET version = 'V2', state = 'done' WHERE id = 'C1'").run();
    db.prepare("UPDATE cards SET version = 'V2', state = 'dropped' WHERE id = 'C2'").run();
    db.prepare("UPDATE cards SET version = 'V3', state = 'done' WHERE id = 'C3'").run();
    db.prepare("UPDATE cards SET version = 'V3', state = 'developing' WHERE id = 'C4'").run();
    createTask(db, root, { cardId: "C4", title: "生成 CSV" }, "en");
    releaseVersion(db, "V1", "0.1.0");
    db.close();
  });

  afterEach(() => {
    fakeProject.cleanup();
    initI18n("en");
  });

  const version = (...args: string[]) => cairnInHome(home, {}, root, "version", ...args);

  function sql(statement: string): void {
    const db = openDb(cairnPaths(root).db);
    db.prepare(statement).run();
    db.close();
  }

  /** 库里记的谁在核和结果 */
  function stored(id: string): unknown {
    const db = openDb(cairnPaths(root).db);
    try {
      return db.prepare("SELECT assignee, check_result FROM versions WHERE id = ?").get(id);
    } finally {
      db.close();
    }
  }
  const none = { assignee: null, check_result: null };

  /** version ls -a、show、review 里这个版本的版本行 */
  async function heads(id: string): Promise<(string | undefined)[]> {
    const list = (await version("ls", "-a")).stdout.split("\n");
    return [
      list.find((line) => line.startsWith(`${id}  `) || line.includes(`  ${id} `)),
      (await version("show", id)).stdout.split("\n")[0],
      (await version("review", id)).stdout.split("\n")[0],
    ];
  }
  const three = (line: string) => [line, line, line];
  const v2 = () => `V2  ${t("version.type.y")}`;
  const verified = () => `${v2()}   ${t("version.badge.verified")}`;

  it("1.1–1.4: each mark replaces the last one, with the same label in ls, show and review; no result outlives its mark", async () => {
    expect(await heads("V2")).toEqual(three(v2()));
    const steps = [
      [["agent"], "agent", null, t("version.checking.agent")],
      [["subagent"], "subagent", null, t("version.checking.subagent")],
      [["user", "--failed"], "failed", "failed", t("common.assignee.failed")],
      [["user", "--passed"], "passed", "passed", t("common.assignee.passed")],
      [["agent"], "agent", null, t("version.checking.agent")],
      [["user"], "user", null, t("common.assignee.user")],
    ] as const;
    for (const [args, key, result, label] of steps) {
      // 编号小写也认
      expect(await version("reviewer", "v2", ...args)).toEqual(
        success(t(`version.assigned.${key}`, { id: "V2" })),
      );
      expect(stored("V2")).toEqual({ assignee: args[0], check_result: result });
      expect(await heads("V2")).toEqual(three(`${v2()}   ${label}`));
    }
  });

  it("1.5: refuses a version without cards, with open cards, released or missing, in that order, changing nothing", async () => {
    sql("UPDATE versions SET assignee = 'user', check_result = 'failed' WHERE released_at IS NULL");
    const before = snapshot(root);
    const cases: [string, string][] = [
      ["V4", t("version.noCards", { number: "V4" })],
      [
        "V3",
        `${t("version.openCards", { number: "V3" })}\nC4 导出购物清单 (developing): T1 (todo)`,
      ],
      ["0.1.0", t("version.isReleased", { number: "0.1.0" })],
      ["V1", t("version.isReleased", { number: "0.1.0" })],
      ["V9", t("version.notFound", { number: "V9" })],
    ];
    for (const [ref, text] of cases) {
      expect(await version("reviewer", ref, "agent")).toEqual(failed(text));
    }
    // 没结束的卡片和 version verify 列的一样
    expect(await version("verify", "V3")).toEqual(await version("reviewer", "V3", "agent"));
    expect(snapshot(root)).toEqual(before);
  });

  it("1.5 / 4.4: refuses any other <who>, a result without user and both results, before looking for a project", async () => {
    sql("UPDATE versions SET assignee = 'subagent' WHERE id = 'V2'");
    const before = snapshot(root);
    expect(await version("reviewer", "V2", "abc")).toEqual({
      stdout: "",
      stderr:
        "error: command-argument value 'abc' is invalid for argument 'who'. Allowed choices are agent, subagent, user.\n",
      status: 1,
    });
    const refused = failed(t("common.checkResult.needsUser"));
    expect(await version("reviewer", "V2", "agent", "--passed")).toEqual(refused);
    expect(await version("reviewer", "V2", "subagent", "--failed")).toEqual(refused);
    expect(
      await cairnInHome(
        home,
        {},
        fakeProject.base,
        "version",
        "reviewer",
        "V2",
        "agent",
        "--passed",
      ),
    ).toEqual(refused);
    expect(await version("reviewer", "V2", "user", "--passed", "--failed")).toEqual({
      stdout: "",
      stderr: "error: option '--passed' cannot be used with option '--failed'\n",
      status: 1,
    });
    expect(snapshot(root)).toEqual(before);
  });

  it("1.7 / 3.1–3.3: verify keeps the label beside verified, a verified version can be marked, unverify clears both; marking writes no history", async () => {
    expect((await version("reviewer", "V2", "user", "--passed")).status).toBe(0);
    expect((await version("verify", "V2")).status).toBe(0);
    expect(await heads("V2")).toEqual(three(`${verified()}    ${t("common.assignee.passed")}`));
    expect((await version("reviewer", "V2", "agent")).status).toBe(0);
    expect(await heads("V2")).toEqual(three(`${verified()}    ${t("version.checking.agent")}`));
    expect((await version("unverify", "V2")).status).toBe(0);
    expect(stored("V2")).toEqual(none);
    expect(await heads("V2")).toEqual(three(v2()));
    const db = openDb(cairnPaths(root).db);
    const states = db.prepare("SELECT to_state FROM history WHERE kind = 'version'").pluck().all();
    db.close();
    expect(states).toEqual(["verified", "unverified"]);
  });

  it("verify clears only what is left to do by hand, which can be marked again afterwards", async () => {
    const labelled = async (label: string) =>
      expect(await heads("V2")).toEqual(three(`${verified()}    ${label}`));
    const user = t("common.assignee.user");
    expect((await version("reviewer", "V2", "user")).status).toBe(0);
    expect(await heads("V2")).toEqual(three(`${v2()}   ${user}`));
    expect((await version("verify", "V2")).status).toBe(0);
    expect(stored("V2")).toEqual(none);
    expect(await heads("V2")).toEqual(three(verified()));
    expect((await version("reviewer", "V2", "user")).status).toBe(0);
    await labelled(user);
    // 已经确认的再确认一次什么都不做, 标记也留着
    expect((await version("verify", "V2")).status).toBe(0);
    await labelled(user);

    for (const [marks, label] of [
      [["user", "--failed"], t("common.assignee.failed")],
      [["agent"], t("version.checking.agent")],
      [["subagent"], t("version.checking.subagent")],
    ] as const) {
      expect((await version("unverify", "V2")).status).toBe(0);
      expect((await version("reviewer", "V2", ...marks)).status).toBe(0);
      expect((await version("verify", "V2")).status).toBe(0);
      await labelled(label);
    }
  });

  it("3.4: release clears the mark; the released version shows no label", async () => {
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    try {
      assignVersion(ctx, "V2", { assignee: "user", result: "passed" });
      verifyVersion(ctx, "V2");
      commitRelease(ctx, prepareRelease(ctx, "V2"), { message: "能扫码了" });
    } finally {
      db.close();
    }
    expect(stored("V2")).toEqual(none);
    expect(await heads("V2")).toEqual(three(`0.2.0  V2   ${t("version.badge.released")}`));
  });

  it("2.3 / 2.6: merge refuses a target an agent or a subagent is checking, changing nothing; one left to the user takes the cards and loses the label", async () => {
    for (const [who, key] of [
      ["agent", "common.refusal.versionCheckedByAgent"],
      ["subagent", "common.refusal.versionCheckedBySubagent"],
    ] as const) {
      sql(`UPDATE versions SET assignee = '${who}' WHERE id = 'V2'`);
      const before = snapshot(root);
      expect(await version("merge", "V3", "--into", "V2")).toEqual(
        failed(t(key, { number: "V2" })),
      );
      expect(snapshot(root)).toEqual(before);
    }
    // 已确认的先报已确认; 正在核的先于 Story 进不了 Z
    sql("UPDATE versions SET verified_at = 'x' WHERE id = 'V2'");
    expect(await version("merge", "V3", "--into", "V2")).toEqual(
      failed(t("common.refusal.unverifyVersionFirst", { number: "V2" })),
    );
    sql("UPDATE versions SET verified_at = NULL, type = 'z' WHERE id = 'V2'");
    expect(await version("merge", "V3", "--into", "V2")).toEqual(
      failed(t("common.refusal.versionCheckedBySubagent", { number: "V2" })),
    );
    sql(
      "UPDATE versions SET type = 'y', assignee = 'user', check_result = 'failed' WHERE id = 'V2'",
    );
    // 被并入的版本正在核不挡
    sql("UPDATE versions SET assignee = 'agent' WHERE id = 'V3'");
    expect((await version("merge", "V3", "--into", "V2")).status).toBe(0);
    expect(stored("V2")).toEqual(none);
    expect(await heads("V2")).toEqual(three(v2()));
  });

  it("the goal and the criteria can still be changed while an agent is checking, and the label stays", async () => {
    expect((await version("reviewer", "V2", "agent")).status).toBe(0);
    expect(await version("criteria", "add", "V2", "推送当天到达")).toEqual(ok("1  推送当天到达\n"));
    expect((await version("set", "V2", "-g", "新目标")).status).toBe(0);
    const { json } = versionPaths(root, "V2");
    expect(readVersion(json)).toEqual({ goal: "新目标", criteria: ["推送当天到达"] });
    const db = openDb(cairnPaths(root).db);
    const ctx = { db, root, home: fakeProject.base };
    try {
      expect(prepareEditVersion(ctx, "V2").id).toBe("V2");
      expect(commitEditVersion(ctx, "V2", { goal: "看板改的" })).toBe(json);
    } finally {
      db.close();
    }
    expect(stored("V2")).toEqual({ assignee: "agent", check_result: null });
  });

  it("--help says what it marks, who and the two results", async () => {
    const help = (await version("reviewer", "--help")).stdout.replace(/\s+/g, " ");
    expect(help).toContain("Usage: cairn version reviewer [options] <version> <who>");
    for (const text of [
      t("version.help.reviewer"),
      `version ${t("version.help.versionId")}`,
      `who ${t("version.help.who")} (choices: "agent", "subagent", "user")`,
      `--passed ${t("common.checkResult.help.passed")}`,
      `--failed ${t("common.checkResult.help.failed")}`,
    ]) {
      expect(help).toContain(text);
    }
  });
});

// version new 要提问, 没有交互终端时在打开项目之前就拒绝
// 先问类型 (给了 -t 就不问), 再问目标 (给了 -g 就不问, 直接回车跳过); 交互分支用伪终端跑 (utils/pty.ts)
describe("version new", () => {
  let fakeProject: FakeProject;
  let root: string;
  const TTY = failed(t("version.newNeedsTerminal"));

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  /** versions 表里的编号、版本号和类型 */
  function rows(): unknown[] {
    const db = openDb(cairnPaths(root).db);
    const all = db.prepare("SELECT id, number, type FROM versions ORDER BY id").all();
    db.close();
    return all;
  }

  describe("in a real terminal", () => {
    let term: PtyTerminal;

    beforeEach(() => {
      term = openPty(100, 24);
    });

    afterEach(() => {
      term.dispose();
    });

    it("asks the type with Y first, then the goal, and creates V1 with the template's and -c checkpoints", async () => {
      writeGateTemplate(cairnPaths(root).gateTemplate, ["手动回归"]);
      term.run(root, "version", "new", "-c", "真机回归");
      await term.waitFor(t("version.prompt.typeQuestion"));
      expect(term.screen().filter((line) => line !== "")).toEqual([
        "│",
        `◆  ${t("version.prompt.typeQuestion")}`,
        `│  ○ ${t("version.type.x")}  ${t("version.typeHint.x")}`,
        `│  ● ${t("version.type.y")}  ${t("version.typeHint.y")}`,
        `│  ○ ${t("version.type.z")}  ${t("version.typeHint.z")}`,
        "│  ↑/↓ to navigate • Enter: confirm", // clack 自带的按键提示
        "└",
      ]);
      await term.press("\r");
      await term.waitFor(t("version.prompt.goalQuestion", { id: "V1" }));
      await term.press("分享清单");
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      const vp = versionPaths(root, "V1");
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("version.prompt.typeQuestion")}`,
        `│  ${t("version.type.y")}  ${t("version.typeHint.y")}`,
        "│",
        `◇  ${t("version.prompt.goalQuestion", { id: "V1" })}`,
        "│  分享清单",
        successLine(t("version.created", { id: "V1", type: t("version.type.y") })),
        `  ${vp.json}`,
      ]);
      expect(readVersion(vp.json)).toEqual({ goal: "分享清单" });
      expect(readGates(vp.gates)).toEqual([
        { item: "手动回归", check: false },
        { item: "真机回归", check: false },
      ]);
      expect(rows()).toEqual([{ id: "V1", number: null, type: "y" }]);
    });

    it("-t skips the type question; Enter at the goal leaves goal out of version.json", async () => {
      term.run(root, "version", "new", "-t", "z");
      await term.waitFor(t("version.prompt.goalQuestion", { id: "V1" }));
      await term.press("\r");
      expect(await term.exited()).toBe(0);
      const vp = versionPaths(root, "V1");
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        "│",
        `◇  ${t("version.prompt.goalQuestion", { id: "V1" })}`,
        "│",
        successLine(t("version.created", { id: "V1", type: t("version.type.z") })),
        `  ${vp.json}`,
      ]);
      expect(readFileSync(vp.json, "utf8")).not.toContain("goal");
      expect(readVersion(vp.json)).toEqual({});
      expect(rows()).toEqual([{ id: "V1", number: null, type: "z" }]);
    });

    it("-t in capitals and -g ask nothing; three in a row of the same type each get the next ID", async () => {
      for (const [args, id, type] of [
        [["-t", "X", "-g", "大改版"], "V1", "x"],
        [["-t", "y", "-g", "a"], "V2", "y"],
        [["-t", "y", "-g", "a"], "V3", "y"],
        [["-t", "y", "-g", "a"], "V4", "y"],
      ] as const) {
        term.dispose();
        term = openPty(100, 24);
        term.run(root, "version", "new", ...args);
        expect(await term.exited()).toBe(0);
        expect(term.buffer().filter((line) => line !== "")).toEqual([
          successLine(t("version.created", { id, type: t(`version.type.${type}`) })),
          `  ${versionPaths(root, id).json}`,
        ]);
      }
      expect(rows()).toEqual([
        { id: "V1", number: null, type: "x" },
        { id: "V2", number: null, type: "y" },
        { id: "V3", number: null, type: "y" },
        { id: "V4", number: null, type: "y" },
      ]);
      expect(readVersion(versionPaths(root, "V1").json)).toEqual({ goal: "大改版" });
    }, 40_000);

    it("-t with anything but x, y, z is refused before asking; .cairn/ stays", async () => {
      const before = snapshot(root);
      term.run(root, "version", "new", "-t", "w");
      expect(await term.exited()).toBe(1);
      expect(term.buffer().filter((line) => line !== "")).toEqual([
        errorLine(t("version.invalidType", { type: "w" })),
      ]);
      expect(snapshot(root)).toEqual(before);
    });
  });

  it("refuses without a terminal, with or without -t / -g / -c, before opening the project; .cairn/ stays", async () => {
    const before = snapshot(root);
    for (const args of [[], ["-g", "x"], ["-c", "x"], ["-t", "y", "-g", "x"], ["-t", "w"]]) {
      expect(await cairn(root, "version", "new", ...args)).toEqual(TTY);
    }
    // 不是 cairn 项目的目录: 终端检查在 openProject 之前
    expect(await cairn(fakeProject.base, "version", "new")).toEqual(TTY);
    expect(snapshot(root)).toEqual(before);
  }, 40_000);
});

// 一次发布一个版本: release.md 开头是版本号和目标, 没目标只有版本号; 发布后打一行结果
describe("changelog and the released line", () => {
  const card = (
    id: string,
    type: ChangelogCard["type"],
    extra: Partial<ChangelogCard> = {},
  ): ChangelogCard => ({
    id,
    type,
    state: "done",
    title: `${id} 的标题`,
    tasks: [],
    ...extra,
  });
  const version = {
    number: "0.2.0",
    goal: "食材过期提醒",
    cards: [
      card("C2", "debt"),
      card("C3", "story", { state: "dropped" }),
      card("C5", "story", {
        title: "过期提醒推送",
        tasks: [
          { id: "T1", title: "推送时间计算" },
          { id: "T2", title: "点开跳转到食材详情" },
        ],
      }),
      card("C8", "bug", { title: "扫码修复" }),
      card("C9", "spike"),
      card("C12", "bug"),
    ],
  };

  it("writes the number and the goal, then the done cards by type in card order, each with its done tasks", () => {
    expect(formatChangelog(version, "en")).toBe(
      [
        "# 0.2.0",
        "",
        "食材过期提醒",
        "",
        `## ${en("card.type.story")}`,
        "",
        "- C5 过期提醒推送",
        "  - T1 推送时间计算",
        "  - T2 点开跳转到食材详情",
        "",
        `## ${en("card.type.bug")}`,
        "",
        "- C8 扫码修复",
        "- C12 C12 的标题",
        "",
        `## ${en("card.type.debt")}`,
        "",
        "- C2 C2 的标题",
        "",
        `## ${en("card.type.spike")}`,
        "",
        "- C9 C9 的标题",
        "",
      ].join("\n"),
    );
  });

  it("writes only the number when there is no goal, then the cards; only the number without cards", () => {
    expect(formatChangelog({ number: "0.2.1", cards: [card("C8", "bug")] }, "en")).toBe(
      ["# 0.2.1", "", `## ${en("card.type.bug")}`, "", "- C8 C8 的标题", ""].join("\n"),
    );
    expect(formatChangelog({ number: "0.3.0", cards: [] }, "en")).toBe("# 0.3.0\n");
  });

  it("names the sections in the language it is given, whatever the output language", () => {
    const small = { number: "0.1.1", goal: "扫码修复", cards: [card("C8", "bug")] };
    const zhNotes = [
      "# 0.1.1",
      "",
      "扫码修复",
      "",
      `## ${zh("card.type.bug")}`,
      "",
      "- C8 C8 的标题",
      "",
    ].join("\n");
    expect(formatChangelog(small, "zh-CN")).toBe(zhNotes);
    initI18n("zh-CN");
    try {
      expect(formatChangelog(small, "en")).toContain(`\n## ${en("card.type.bug")}\n`);
      expect(formatChangelog(small, "zh-CN")).toBe(zhNotes);
    } finally {
      initI18n("en");
    }
  });

  it("prints the ID and the number it got, the release.md path, and the build hint only without --build", () => {
    const md = "/p/.cairn/versions/V2/release.md";
    expect(renderReleased("V2", "0.2.0", md, { build: "b1" })).toBe(
      [successLine(t("version.released", { id: "V2", number: "0.2.0" })), `  ${md}`].join("\n"),
    );
    expect(renderReleased("V2", "0.2.0", md, {})).toBe(
      [
        successLine(t("version.released", { id: "V2", number: "0.2.0" })),
        `  ${md}`,
        `  ${t("version.addBuildLater", { number: "0.2.0" })}`,
      ].join("\n"),
    );
  });
});
