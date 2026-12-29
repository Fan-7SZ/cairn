import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type {
  ActionFunctionArgs,
  LoaderFunctionArgs,
  ShouldRevalidateFunctionArgs,
} from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { CardState, CardType } from "../src/domain/card.ts";
import type { VersionType } from "../src/domain/version.ts";
import { openProjectAt, type ProjectContext } from "../src/services/context.ts";
import { type Seen, seenOf } from "../src/services/unchanged.ts";
import {
  assignVersion,
  commitRelease,
  deleteVersion,
  mergeVersion,
  prepareRelease,
  setVersion,
  unverifyVersion,
  verifyVersion,
} from "../src/services/versions.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createVersion } from "../src/store/create.ts";
import { listHistory } from "../src/store/db/history.ts";
import { globalDataPaths, versionPaths } from "../src/store/paths.ts";
import { readGates, writeGates } from "../src/store/schemas/gates.ts";
import { readVersion } from "../src/store/schemas/version.ts";
import { t } from "../src/utils/i18n.ts";
import { versionStateName } from "../src/web/app/components/state-badge.tsx";
import { type VersionStep, versionNotAllowed } from "../src/web/app/components/version-actions.tsx";
import { versionChangedText } from "../src/web/app/components/version-step-dialogs.tsx";
import { action, loader, shouldRevalidate } from "../src/web/app/routes/version.tsx";
import type { VersionRequest } from "../src/web/app/version-request.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 版本页发布、合并、删除的弹框: 提交后写进库和目录的结果, 页面旧了、目标版本收不了时不执行

let fake: FakeProject;
let ctx: ProjectContext;
const realHome = process.env.HOME;

beforeEach(() => {
  fake = fakeInit();
  const home = join(fake.base, "home");
  process.env.HOME = home;
  mkdirSync(globalDataPaths(home).dir, { recursive: true });
  rememberProject(home, fake.root);
  ctx = openProjectAt(fake.root, home);
});

afterEach(() => {
  process.env.HOME = realHome;
  ctx[Symbol.dispose]();
  fake.cleanup();
});

/** 造一个版本, 里面每个状态一张技术债 */
function versionWith(states: CardState[], type: VersionType = "y"): string {
  const { id } = createVersion(ctx.db, ctx.root, { type, goal: "旧目标", gates: ["回归", "提审"] });
  for (const state of states) addCard(id, state);
  return id;
}

function addCard(version: string, state: CardState, type: CardType = "debt"): string {
  const id = createCard(ctx.db, ctx.root, { type, title: "登录页改版" });
  ctx.db.prepare("UPDATE cards SET state = ?, version = ? WHERE id = ?").run(state, version, id);
  return id;
}

/** 造一个已确认的版本 */
function verified(...states: CardState[]): string {
  const id = versionWith(states);
  verifyVersion(ctx, id);
  return id;
}

const seen = (id: string) => seenOf(ctx, "version", id);
const paths = (id: string) => versionPaths(ctx.root, id);
const cardsIn = (version: string) =>
  ctx.db.prepare("SELECT id FROM cards WHERE version = ? ORDER BY id").pluck().all(version);
const exists = (id: string) => ({
  row: ctx.db.prepare("SELECT 1 FROM versions WHERE id = ?").get(id) !== undefined,
  dir: existsSync(paths(id).dir),
});
const releaseInCli = (id: string) =>
  commitRelease(ctx, prepareRelease(ctx, id), { message: "能登录了" });

/** 描述发布会写的几样 */
const written = (id: string) => {
  const { build, tag } = readVersion(paths(id).json);
  return {
    state: seen(id).state,
    number: ctx.db.prepare("SELECT number FROM versions WHERE id = ?").pluck().get(id),
    history: listHistory(ctx.db, "version", id).map(({ to_state, message }) =>
      message === null ? to_state : `${to_state}: ${message}`,
    ),
    gates: readGates(paths(id).gates).map(({ check }) => check),
    record: { build, tag },
    changelog: existsSync(paths(id).release),
  };
};

const argsOf = (id: string) => ({ params: { project: FAKE_ID, version: id } });
/** 页面打开时带着的 */
const pageOf = (id: string) => loader(argsOf(id) as unknown as LoaderFunctionArgs);
const submit = (id: string, body: VersionRequest) => {
  const request = new Request(`http://127.0.0.1/${FAKE_ID}/versions/${id}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return action({ request, ...argsOf(id) } as unknown as ActionFunctionArgs);
};

/** 页面照现在的样子怎么说做不了, 还能做时是 undefined */
const saysNow = (id: string, step: VersionStep) =>
  versionNotAllowed({ id, hasOthers: true }, step, seen(id));
/** 弹框留着时最上面写哪一句 */
const warns = (before: Seen, now: Seen) =>
  versionChangedText({ now } as Parameters<typeof versionChangedText>[0], before);

describe("release", () => {
  const release = (id: string, from: Seen, build = "", tag = "") =>
    submit(id, { what: "release", seen: from, message: "能登录了", build, tag });
  const releaseAs = (id: string, from: Seen, startNumber: string) =>
    submit(id, {
      what: "release",
      seen: from,
      message: "能登录了",
      startNumber,
      build: "",
      tag: "",
    });

  it("writes the number, the checkpoints, the record, the release notes and the changelog, and locks the cards", async () => {
    const id = verified("done", "dropped");
    const { seen: before } = await pageOf(id);
    expect(await release(id, before, "128", "v0.1.0")).toEqual({ kind: "done", value: "0.1.0" });
    expect(written(id)).toEqual({
      state: "released",
      number: "0.1.0",
      history: ["verified", "released: 能登录了"],
      gates: [true, true],
      record: { build: "128", tag: "v0.1.0" },
      changelog: true,
    });
    expect(ctx.db.prepare("SELECT locked FROM cards WHERE version = ?").pluck().all(id)).toEqual([
      1, 1,
    ]);
  });

  it("releases under the starting number, comparing the page with the number worked out", async () => {
    const [first, second] = [verified("done"), verified("done")];
    const { seen: before } = await pageOf(first);
    expect(before.number).toBe("0.1.0");
    expect(await releaseAs(first, before, "1.2.0")).toEqual({ kind: "done", value: "1.2.0" });
    expect(written(first).number).toBe("1.2.0");
    expect((await pageOf(second)).seen.number).toBe("1.3.0");
  });

  it("refuses a starting number that is not X.Y.Z, or once a version is released; writes nothing", async () => {
    const [id, other] = [verified("done"), verified("done")];
    const untouched = written(id);
    expect(await releaseAs(id, (await pageOf(id)).seen, "1.2")).toEqual({
      kind: "refused",
      reason: t("version.invalidNumber", { number: "1.2" }),
    });
    expect(written(id)).toEqual(untouched);
    releaseInCli(other);
    expect(await releaseAs(id, (await pageOf(id)).seen, "1.2.0")).toEqual({
      kind: "refused",
      reason: t("version.startNumberNotFirst"),
    });
    expect(written(id)).toEqual(untouched);
  });

  it("writes no build and tag when left empty, and takes away one that was cleared", async () => {
    const id = verified("done");
    setVersion(ctx, id, { build: "127", tag: "v0.1.0" });
    const { seen: before } = await pageOf(id);
    expect((await release(id, before, "", "v0.1.0")).kind).toBe("done");
    expect(JSON.parse(readFileSync(paths(id).json, "utf8"))).toEqual({
      goal: "旧目标",
      tag: "v0.1.0",
    });
  });

  it("shows the number it will really get, and the previous one once there is one", async () => {
    const [first, second] = [verified("done"), verified("done")];
    const shown = async (id: string) => {
      const page = await pageOf(id);
      return [page.seen.number, page.previous];
    };
    expect(await shown(first)).toEqual(["0.1.0", null]);
    releaseInCli(first);
    expect(await shown(second)).toEqual(["0.2.0", "0.1.0"]);
    expect(await release(second, (await pageOf(second)).seen)).toEqual({
      kind: "done",
      value: "0.2.0",
    });
  });

  it.each<[string, (id: string, other: string) => unknown, Partial<Seen>]>([
    ["the number", (_, other) => releaseInCli(other), { number: "0.2.0", firstRelease: false }],
    [
      "a checkpoint",
      (id) =>
        writeGates(paths(id).gates, [
          { item: "回归", check: false },
          { item: "提审", check: true },
        ]),
      { uncheckedGates: ["回归"] },
    ],
    ["the build", (id) => setVersion(ctx, id, { build: "128" }), { build: "128" }],
    ["the tag", (id) => setVersion(ctx, id, { tag: "v9" }), { tag: "v9" }],
  ])("asks again when %s has changed, and writes nothing", async (_, change, changed) => {
    const [id, other] = [verified("done"), verified("done")];
    writeGates(paths(id).gates, [
      { item: "回归", check: true },
      { item: "提审", check: true },
    ]);
    const { seen: before } = await pageOf(id);
    change(id, other);
    const untouched = written(id);
    const now = { ...before, ...changed };
    expect(await release(id, before, "1", "t")).toEqual({ kind: "changed", now });
    expect(written(id)).toEqual(untouched);
    expect(untouched.state).toBe("verified");
    expect(saysNow(id, "release")).toBeUndefined();
    expect(warns(before, now)).toBe(t("web.text.changed"));
    // 换成新的以后再点一次就执行
    expect(await release(id, (await pageOf(id)).seen, "1", "t")).toEqual({
      kind: "done",
      value: now.number,
    });
  });

  it("closes with the state when the version was unverified", async () => {
    const id = verified("done");
    const { seen: before } = await pageOf(id);
    unverifyVersion(ctx, id);
    expect((await release(id, before)).kind).toBe("changed");
    expect(written(id)).toMatchObject({ state: "open", number: null, changelog: false });
    expect(saysNow(id, "release")).toBe(
      t("web.toast.now", { id, state: versionStateName("open") }),
    );
  });
});

describe("merge", () => {
  const merge = (id: string, from: Seen, into: string) =>
    submit(id, { what: "merge", seen: from, into });

  it("moves the cards and the directory, and clears the mark of the target", async () => {
    const [into, from] = [versionWith(["done"]), versionWith(["done", "dropped"])];
    assignVersion(ctx, into, { assignee: "user", result: "passed" });
    writeFileSync(join(paths(from).dir, "讨论.md"), "V2 的讨论\n");
    const { seen: before } = await pageOf(from);
    const result = await merge(from, before, into);
    expect(result).toMatchObject({ kind: "done", value: { from, into } });
    expect(cardsIn(into)).toEqual(["C1", "C2", "C3"]);
    expect(exists(from)).toEqual({ row: false, dir: false });
    expect(readFileSync(join(paths(into).dir, `from-${from}`, "讨论.md"), "utf8")).toBe(
      "V2 的讨论\n",
    );
    expect(seen(into).assignment).toBeNull();
  });

  it.each<[string, (into: string) => unknown, (into: string) => string]>([
    [
      "verified",
      (into) => verifyVersion(ctx, into),
      (into) => t("common.refusalFact.unverifyVersionFirst", { number: into }),
    ],
    [
      "being checked",
      (into) => assignVersion(ctx, into, { assignee: "agent", result: null }),
      (into) => t("common.refusalFact.versionCheckedByAgent", { number: into }),
    ],
    [
      "released",
      (into) => {
        verifyVersion(ctx, into);
        releaseInCli(into);
      },
      () => t("version.isReleased", { number: "0.1.0" }),
    ],
    [
      "gone",
      (into) => mergeVersion(ctx, into, versionWith([])),
      (into) => t("version.notFound", { number: into }),
    ],
  ])("is refused with the reason when the target is %s", async (_, change, reason) => {
    const [into, from] = [versionWith(["done"]), versionWith(["done"])];
    const { seen: before } = await pageOf(from);
    change(into);
    expect(await merge(from, before, into)).toEqual({ kind: "refused", reason: reason(into) });
    expect(exists(from)).toEqual({ row: true, dir: true });
    expect(cardsIn(from)).toEqual(["C2"]);
    // 弹框里的选项跟着换: 收不了的置灰, 没了的不列
    const { mergeOptions } = await pageOf(from);
    expect(mergeOptions.some(({ version, allowed }) => version.id === into && allowed)).toBe(false);
  });

  it("is refused into a patch version when there is a story", async () => {
    const [into, from] = [versionWith([], "z"), versionWith([])];
    const story = addCard(from, "done", "story");
    const { seen: before, mergeOptions } = await pageOf(from);
    expect(await merge(from, before, into)).toEqual({
      kind: "refused",
      reason: t("version.hasStories", { number: from, cards: story }),
    });
    expect(mergeOptions).toMatchObject([
      { version: { id: into }, allowed: false, reason: "storyNotInPatch" },
    ]);
  });

  it("asks again when a card was added, and moves nothing", async () => {
    const [into, from] = [versionWith([]), versionWith(["done"])];
    const { seen: before } = await pageOf(from);
    addCard(from, "developing");
    const now = seen(from);
    expect(await merge(from, before, into)).toEqual({ kind: "changed", now });
    expect([cardsIn(into), cardsIn(from)]).toEqual([[], ["C1", "C2"]]);
    expect(saysNow(from, "merge")).toBeUndefined();
    expect(warns(before, now)).toBe(t("web.text.changed"));
    expect((await merge(from, (await pageOf(from)).seen, into)).kind).toBe("done");
  });

  it("says so when the version itself is gone", async () => {
    const [into, from] = [versionWith([]), versionWith([])];
    const { seen: before } = await pageOf(from);
    deleteVersion(ctx, from);
    expect(await merge(from, before, into)).toEqual({ kind: "gone", id: from });
  });
});

describe("remove", () => {
  it("deletes the version and its whole directory", async () => {
    const [kept, id] = [versionWith([]), versionWith([])];
    const { seen: before } = await pageOf(id);
    expect(await submit(id, { what: "remove", seen: before })).toEqual({ kind: "done", value: id });
    expect(exists(id)).toEqual({ row: false, dir: false });
    expect(readdirSync(join(paths(kept).dir, ".."))).toEqual([kept]);
  });

  it("closes with the reason when a card was picked into it", async () => {
    const id = versionWith([]);
    const { seen: before } = await pageOf(id);
    addCard(id, "discussing");
    expect((await submit(id, { what: "remove", seen: before })).kind).toBe("changed");
    expect(exists(id)).toEqual({ row: true, dir: true });
    expect(saysNow(id, "remove")).toBe(t("web.gap.versionHasCards"));
  });
});

describe("reading the page again after a submit", () => {
  const reads = (json: unknown, actionResult?: unknown) =>
    shouldRevalidate({
      json,
      actionResult,
      defaultShouldRevalidate: true,
    } as ShouldRevalidateFunctionArgs);

  it.each<[string, (from: Seen, into: string) => VersionRequest]>([
    ["merged", (from, into) => ({ what: "merge", seen: from, into })],
    ["removed", (from) => ({ what: "remove", seen: from })],
  ])("is skipped only once the version has been %s", async (_, requestOf) => {
    const [into, id] = [versionWith([]), versionWith([])];
    const old = requestOf((await pageOf(id)).seen, into);
    setVersion(ctx, id, { goal: "新目标" });
    // 没做成的照常重读
    expect(reads(old, await submit(id, old))).toBe(true);
    const request = requestOf((await pageOf(id)).seen, into);
    expect(reads(request, await submit(id, request))).toBe(false);
  });

  it("goes on after a release, and when nothing was submitted", async () => {
    const id = verified("done");
    const request: VersionRequest = {
      what: "release",
      seen: (await pageOf(id)).seen,
      message: "能登录了",
      build: "",
      tag: "",
    };
    expect(reads(request, await submit(id, request))).toBe(true);
    expect(reads(undefined)).toBe(true);
  });
});
