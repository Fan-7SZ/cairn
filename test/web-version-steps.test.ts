import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { Assignment } from "../src/domain/assignee.ts";
import type { CardState } from "../src/domain/card.ts";
import { openProjectAt, type ProjectContext } from "../src/services/context.ts";
import { type Seen, seenOf } from "../src/services/unchanged.ts";
import {
  addVersionGate,
  assignVersion,
  changeVersionCriteria,
  commitRelease,
  deleteVersion,
  getVersion,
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
import { readVersion } from "../src/store/schemas/version.ts";
import { initI18n } from "../src/utils/i18n.ts";
import {
  VersionActions,
  type VersionStep,
  type VersionView,
  versionNotAllowed,
  versionNotDone,
  versionSteps,
} from "../src/web/app/components/version-actions.tsx";
import {
  asksBeforeUnverify,
  asksBeforeVerify,
  versionChangedText,
} from "../src/web/app/components/version-step-dialogs.tsx";
import { action, loader } from "../src/web/app/routes/version.tsx";
import type { VersionRequest } from "../src/web/app/version-request.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 版本页推进版本: 每种情况的按钮和用例层对得上, 点不了的原因, 点了写了什么, 页面旧了不执行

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
  initI18n("en");
  ctx[Symbol.dispose]();
  fake.cleanup();
});

const agent: Assignment = { assignee: "agent", result: null };
const subagent: Assignment = { assignee: "subagent", result: null };
const user = (result: Assignment["result"]): Assignment => ({ assignee: "user", result });

/** 造一个版本, 里面每个状态一张卡片 */
function versionWith(...states: CardState[]): string {
  const { id } = createVersion(ctx.db, ctx.root, {
    type: "y",
    goal: "旧目标",
    gates: ["手动回归"],
  });
  for (const state of states) addCard(id, state);
  return id;
}

function addCard(version: string, state: CardState): void {
  const id = createCard(ctx.db, ctx.root, { type: "debt", title: "登录页改版" });
  ctx.db.prepare("UPDATE cards SET state = ?, version = ? WHERE id = ?").run(state, version, id);
}

const release = (id: string) =>
  commitRelease(ctx, prepareRelease(ctx, id), { message: "能登录了" });
const seen = (id: string) => seenOf(ctx, "version", id);
const moves = (id: string) => listHistory(ctx.db, "version", id).map(({ to_state }) => to_state);

/** 造好以后照着做一件事, 返回编号 */
function prepared(id: string, ...steps: ((id: string) => unknown)[]): string {
  for (const step of steps) step(id);
  return id;
}

const marked = (assignment: Assignment) => (id: string) => assignVersion(ctx, id, assignment);
const verified = (id: string) => verifyVersion(ctx, id);

describe("the steps of every case", () => {
  /** 执行每一步对应的用例, 返回有没有做成 */
  function run(step: VersionStep, id: string, other: string): boolean {
    switch (step) {
      case "check":
        assignVersion(ctx, id, user("passed"));
        return seen(id).assignment?.result === "passed";
      case "verify":
        return verifyVersion(ctx, id).changed;
      case "unverify":
        unverifyVersion(ctx, id);
        return seen(id).state === "open";
      case "release":
        release(id);
        return seen(id).state === "released";
      case "merge":
        return mergeVersion(ctx, id, other).into === other;
      case "remove":
        return deleteVersion(ctx, id) === id;
    }
  }

  const STEPS: VersionStep[] = ["check", "verify", "unverify", "release", "merge", "remove"];

  const works = (step: VersionStep, make: () => string): boolean => {
    try {
      return run(step, make(), versionWith());
    } catch {
      return false;
    }
  };

  // onlyInCli: 命令行放行、网页不给点的, 两边不一样是定好的
  const cases: {
    name: string;
    make: () => string;
    shown: string;
    off: VersionStep[];
    onlyInCli?: VersionStep[];
  }[] = [
    {
      name: "no cards",
      make: () => versionWith(),
      shown: "check verify | merge remove",
      off: ["check", "verify"],
      onlyInCli: ["verify"],
    },
    {
      name: "a card still open",
      make: () => versionWith("done", "developing"),
      shown: "check verify | merge remove",
      off: ["check", "verify", "remove"],
    },
    {
      name: "every card ended, never marked",
      make: () => versionWith("done", "dropped"),
      shown: "check verify | merge remove",
      off: ["remove"],
    },
    ...(["passed", "failed", null] as const).map((result) => ({
      name: `marked by the user, ${result}`,
      make: () => prepared(versionWith("done"), marked(user(result))),
      shown: "check verify | merge remove",
      off: ["remove"] as VersionStep[],
    })),
    ...[agent, subagent].map((assignment) => ({
      name: `being checked by ${assignment.assignee}`,
      make: () => prepared(versionWith("done"), marked(assignment)),
      shown: "check verify | merge remove",
      off: ["remove"] as VersionStep[],
    })),
    {
      name: "verified",
      make: () => prepared(versionWith("done"), verified),
      shown: "unverify release | merge remove",
      off: ["remove"],
      onlyInCli: ["check"],
    },
    {
      name: "verified and being checked",
      make: () => prepared(versionWith("done"), verified, marked(agent)),
      shown: "unverify release | merge remove",
      off: ["remove"],
      onlyInCli: ["check"],
    },
    {
      name: "released",
      make: () => prepared(versionWith("done"), verified, release),
      shown: " | ",
      off: [],
    },
  ];

  it.each(cases)("$name: exactly these are there, and really work", (each) => {
    const id = each.make();
    const now = seen(id);
    const { buttons, menu } = versionSteps((now as VersionView).state);
    expect(`${buttons.join(" ")} | ${menu.join(" ")}`).toBe(each.shown);
    const allowed = STEPS.filter(
      (step) => versionNotAllowed({ id, hasOthers: true }, step, now) === undefined,
    );
    expect(allowed).toEqual(
      STEPS.filter((step) => [...buttons, ...menu].includes(step) && !each.off.includes(step)),
    );
    expect(STEPS.filter((step) => works(step, each.make))).toEqual(
      STEPS.filter((step) => allowed.includes(step) || each.onlyInCli?.includes(step)),
    );
  });
});

describe("why a button cannot be used", () => {
  /** 画出页头右边的几样: 原因, 每个按钮和能不能点 */
  const drawn = (id: string) => {
    const html = renderToStaticMarkup(
      createElement(VersionActions, {
        view: seen(id) as VersionView,
        hasOthers: true,
        onStep: () => {},
        onCheck: () => {},
      }),
    );
    return {
      reason: html.match(/<p[^>]*>(.*?)<\/p>/)?.[1],
      buttons: [...html.matchAll(/<button([^>]*)>([^<]+)<\/button>/g)].map(
        ([, attributes, name]) => `${name}${/ disabled=""/.test(attributes ?? "") ? " (off)" : ""}`,
      ),
    };
  };

  it.each([
    [
      "en",
      ["Start checking (off)", "Verify (off)"],
      ["No cards", "1 card is still open", "2 cards are still open"],
    ],
    [
      "zh-CN",
      ["开始核对 (off)", "确认达成 (off)"],
      ["暂无卡片", "还有 1 张卡片未结束", "还有 2 张卡片未结束"],
    ],
  ] as const)("is written next to the buttons, in %s", (language, buttons, reasons) => {
    initI18n(language);
    const versions = [
      versionWith(),
      versionWith("done", "developing"),
      versionWith("done", "developing", "discussing"),
    ];
    expect(versions.map(drawn)).toEqual(reasons.map((reason) => ({ reason, buttons })));
  });

  it("is gone once every card ended", () => {
    initI18n("zh-CN");
    const id = versionWith("done", "dropped");
    expect(drawn(id)).toEqual({ reason: undefined, buttons: ["开始核对", "确认达成"] });
    assignVersion(ctx, id, subagent);
    expect(drawn(id)).toEqual({ reason: undefined, buttons: ["提交核对结果", "确认达成"] });
    verifyVersion(ctx, id);
    expect(drawn(id)).toEqual({ reason: undefined, buttons: ["撤掉确认", "发布"] });
    release(id);
    expect(drawn(id)).toEqual({ reason: undefined, buttons: [] });
  });

  it("says there is no other version to merge into", async () => {
    initI18n("zh-CN");
    const id = versionWith();
    const released = prepared(versionWith("done"), verified, release);
    const why = async () => {
      const { mergeOptions } = await onPage(id);
      return versionNotAllowed({ id, hasOthers: mergeOptions.length > 0 }, "merge", seen(id));
    };
    expect([released, await why()]).toEqual(["V2", "暂无其他版本"]);
    // 收不下的也算有, 点开能看到原因
    prepared(versionWith("done"), verified);
    expect(await why()).toBeUndefined();
  });
});

const argsOf = (id: string) => ({ params: { project: FAKE_ID, version: id } });
/** 页面打开时带着的 */
const onPage = (id: string) => loader(argsOf(id) as unknown as LoaderFunctionArgs);
const submit = (id: string, body: VersionRequest) => {
  const request = new Request(`http://127.0.0.1/${FAKE_ID}/versions/${id}`, {
    method: "POST",
    body: JSON.stringify(body),
  });
  return action({ request, ...argsOf(id) } as unknown as ActionFunctionArgs);
};

describe("what a step writes", () => {
  it("verify verifies the version once, and keeps the mark", async () => {
    const id = prepared(versionWith("done"), marked(user("passed")));
    const before = await onPage(id);
    expect(await submit(id, { what: "verify", seen: before.seen })).toEqual({
      kind: "done",
      value: { id, changed: true },
    });
    expect([seen(id).state, moves(id)]).toEqual(["verified", ["verified"]]);
    expect(seen(id).assignment).toEqual({ ...user("passed"), worktree: null });
    // 终端里再确认一次, 历史还是一条
    verifyVersion(ctx, id);
    expect(moves(id)).toEqual(["verified"]);
  });

  it.each([
    [user(null), null],
    [user("failed"), { ...user("failed"), worktree: null }],
    [agent, { ...agent, worktree: null }],
  ])("verify clears only what is left to do by hand: %o", async (mark, left) => {
    const id = prepared(versionWith("done"), marked(mark));
    const before = await onPage(id);
    await submit(id, { what: "verify", seen: before.seen });
    expect([seen(id).state, seen(id).assignment]).toEqual(["verified", left]);
  });

  it("unverify takes the mark away too", async () => {
    const id = prepared(versionWith("done"), marked(user("passed")), verified);
    const before = await onPage(id);
    expect(await submit(id, { what: "unverify", seen: before.seen })).toEqual({
      kind: "done",
      value: id,
    });
    expect([seen(id).state, moves(id)]).toEqual(["open", ["verified", "unverified"]]);
    expect(seen(id).assignment).toBeNull();
  });

  it.each(["passed", "failed", null] as const)(
    "check marks the version as %s by the user, over an agent and once verified too",
    async (result) => {
      const versions = [
        versionWith("done"),
        prepared(versionWith("done"), marked(subagent)),
        prepared(versionWith("done"), verified),
      ];
      for (const id of versions) {
        const before = await onPage(id);
        expect(await submit(id, { what: "check", seen: before.seen, result })).toEqual({
          kind: "done",
          value: id,
        });
        expect(seen(id)).toEqual({
          ...before.seen,
          assignment: { ...user(result), worktree: null },
        });
      }
    },
  );

  it("carries the reason when the rules do not allow it", async () => {
    const id = versionWith("done", "developing");
    const { kind, ...rest } = await submit(id, { what: "verify", seen: seen(id) });
    let reason: string | undefined;
    try {
      verifyVersion(ctx, id);
    } catch (error) {
      reason = (error as Error).message;
    }
    expect({ kind, ...rest }).toEqual({ kind: "refused", reason });
    expect([seen(id).state, moves(id)]).toEqual(["open", []]);
  });

  it("says so when the version is gone", async () => {
    const id = versionWith("done");
    const before = await onPage(id);
    mergeVersion(ctx, id, versionWith());
    expect(await submit(id, { what: "verify", seen: before.seen })).toEqual({ kind: "gone", id });
  });
});

describe("when the page is out of date", () => {
  /** 页面打开以后做 change, 再交上去: 什么都不写, 返回提示和弹框里各怎么说 */
  const submitAfter = async (id: string, what: "verify" | "unverify", change: () => unknown) => {
    const { seen: before } = await onPage(id);
    change();
    const now = seen(id);
    expect(await submit(id, { what, seen: before })).toEqual({ kind: "changed", now });
    expect(seen(id)).toEqual(now);
    const version = { id, hasOthers: false };
    return {
      toast: versionNotDone(version, what, before, now),
      closes: versionNotAllowed(version, what, now) !== undefined,
      dialog: versionChangedText(
        { now } as unknown as Parameters<typeof versionChangedText>[0],
        before,
      ),
    };
  };

  beforeEach(() => initI18n("zh-CN"));

  it("says where the version is now, when the button is gone", async () => {
    const id = versionWith("done");
    expect(await submitAfter(id, "verify", () => verifyVersion(ctx, id))).toMatchObject({
      toast: `${id} 当前为已确认`,
      closes: true,
    });
    expect(await submitAfter(id, "unverify", () => unverifyVersion(ctx, id))).toMatchObject({
      toast: `${id} 当前为进行中`,
      closes: true,
    });
    verifyVersion(ctx, id);
    expect(await submitAfter(id, "unverify", () => release(id))).toMatchObject({
      toast: `${id} 当前为已发布`,
      closes: true,
    });
  });

  it("says why, when the button is there but cannot be used", async () => {
    const id = versionWith("done");
    expect(await submitAfter(id, "verify", () => addCard(id, "discussing"))).toMatchObject({
      toast: "还有 1 张卡片未结束",
      closes: true,
    });
  });

  const stateChanged = {
    toast: "状态已更新，请重新操作",
    closes: false,
    dialog: "状态已更新，请重新确认",
  };
  const contentChanged = {
    toast: "内容已更新，请重新操作",
    closes: false,
    dialog: "内容已更新，请重新确认",
  };

  it("says the state changed, when the mark or the history did", async () => {
    const id = versionWith("done");
    const changes = [
      () => assignVersion(ctx, id, subagent),
      () => assignVersion(ctx, id, agent),
      () => assignVersion(ctx, id, user("failed")),
      () => assignVersion(ctx, id, user("passed")),
      // 确认了又撤掉, 状态一样, 历史多两条
      () => {
        verifyVersion(ctx, id);
        unverifyVersion(ctx, id);
        assignVersion(ctx, id, user("passed"));
      },
    ];
    for (const change of changes) {
      expect(await submitAfter(id, "verify", change)).toEqual(stateChanged);
    }
    // 两样都变了, 先说状态
    const both = () => {
      assignVersion(ctx, id, agent);
      setVersion(ctx, id, { goal: "新目标" });
    };
    expect(await submitAfter(id, "verify", both)).toEqual(stateChanged);
  });

  it("says the content changed, when only the goal, criteria, cards, gates or number did", async () => {
    const id = versionWith("done");
    const gates = versionPaths(ctx.root, id).gates;
    for (const change of [
      () => setVersion(ctx, id, { goal: "新目标" }),
      () => changeVersionCriteria(ctx, id, { kind: "add", text: "多一条" }),
      () => mergeVersion(ctx, versionWith("done"), id),
    ]) {
      expect(await submitAfter(id, "verify", change)).toEqual(contentChanged);
    }
    const other = prepared(versionWith("done"), verified);
    verifyVersion(ctx, id);
    for (const change of [
      () => addVersionGate(ctx, id, "再加一项"),
      () => writeFileSync(gates, JSON.stringify({ gates: [] })),
      () => setVersion(ctx, id, { build: "128" }),
      () => release(other),
    ]) {
      expect(await submitAfter(id, "unverify", change)).toEqual(contentChanged);
    }
  });

  it("goes ahead once asked again with what is there now", async () => {
    const id = versionWith("done");
    const { seen: before } = await onPage(id);
    setVersion(ctx, id, { goal: "新目标" });
    expect((await submit(id, { what: "verify", seen: before })).kind).toBe("changed");
    expect((await submit(id, { what: "verify", seen: (await onPage(id)).seen })).kind).toBe("done");
    expect(readVersion(versionPaths(ctx.root, id).json).goal).toBe("新目标");
    expect(getVersion(ctx, id).verified_at).not.toBeNull();
  });

  it("does not set a check result over one the page has not seen", async () => {
    const id = versionWith("done");
    const { seen: before } = await onPage(id);
    assignVersion(ctx, id, user("failed"));
    const now: Seen = seen(id);
    expect(await submit(id, { what: "check", seen: before, result: "passed" })).toEqual({
      kind: "changed",
      now,
    });
    expect(seen(id)).toEqual(now);
    expect(versionNotDone({ id, hasOthers: false }, "check", before, now)).toBe(stateChanged.toast);
  });
});

it("asks first when an agent may still be checking, and to verify after a failed check", () => {
  const marks = [null, agent, subagent, user("passed"), user("failed"), user(null)];
  expect(marks.map(asksBeforeVerify)).toEqual([false, true, true, false, true, false]);
  expect(marks.map(asksBeforeUnverify)).toEqual([false, true, true, false, false, false]);
});
