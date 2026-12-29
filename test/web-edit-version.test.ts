import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { GateItem } from "../src/domain/gates.ts";
import { openProjectAt, type ProjectContext } from "../src/services/context.ts";
import {
  addVersionGate,
  checkVersionGate,
  commitRelease,
  prepareRelease,
  renameVersionGate,
  setVersion,
  verifyVersion,
} from "../src/services/versions.ts";
import { rememberProject } from "../src/services/web.ts";
import { createCard, createVersion } from "../src/store/create.ts";
import { globalDataPaths, versionPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { EditRequest, FilledCheckpoint, ListEdit } from "../src/web/app/edit-request.ts";
import { action } from "../src/web/app/routes/edit.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 版本页改内容: 类型、构建号、git 标签、检查点, 提交以后写进库和文件的样子

describe("editing a version", () => {
  let fake: FakeProject;
  let project: ProjectContext;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    const home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    project = openProjectAt(fake.root, home);
    createVersion(project.db, fake.root, { type: "y", goal: "目标", gates: ["一", "二", "三"] });
  });

  afterEach(() => {
    process.env.HOME = realHome;
    project[Symbol.dispose]();
    fake.cleanup();
  });

  const submit = (body: EditRequest) => {
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/edit`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    return action({ request, params: { project: FAKE_ID } } as unknown as ActionFunctionArgs);
  };

  const paths = () => versionPaths(fake.root, "V1");
  const saved = () => JSON.parse(readFileSync(paths().json, "utf8"));
  const gates = (): GateItem[] => JSON.parse(readFileSync(paths().gates, "utf8")).gates;
  const typeInDb = () => project.db.prepare("SELECT type FROM versions").pluck().get();
  const verify = () => verifyVersion(project, "V1");
  const release = () =>
    commitRelease(project, prepareRelease(project, "V1"), { message: "能登录了" });
  const released = { kind: "refused", reason: t("version.isReleased", { number: "0.1.0" }) };

  describe("type", () => {
    const change = (seen: "x" | "y" | "z", type: "x" | "y" | "z") =>
      submit({ what: "versionType", version: "V1", seen, type });

    it("changes the type, also once verified", async () => {
      expect(await change("y", "x")).toMatchObject({ kind: "done" });
      expect(typeInDb()).toBe("x");
      verify();
      expect(await change("x", "z")).toMatchObject({ kind: "done" });
      expect(typeInDb()).toBe("z");
    });

    it("does not write when it was changed elsewhere", async () => {
      setVersion(project, "V1", { type: "x" });
      expect(await change("y", "z")).toEqual({ kind: "changed", now: "x" });
      expect(typeInDb()).toBe("x");
    });

    it("ignores what else was changed elsewhere", async () => {
      setVersion(project, "V1", { goal: "新目标", build: "1" });
      expect(await change("y", "x")).toMatchObject({ kind: "done" });
    });

    it("is refused with a story in it, and after the release", async () => {
      const id = createCard(project.db, fake.root, { type: "story", title: "登录" });
      project.db.prepare("UPDATE cards SET version = 'V1', state = 'done'").run();
      expect(await change("y", "z")).toEqual({
        kind: "refused",
        reason: t("version.hasStories", { number: "V1", cards: id }),
      });
      verify();
      release();
      expect(await change("y", "x")).toEqual(released);
      expect(typeInDb()).toBe("y");
    });
  });

  describe("build and Git tag", () => {
    const change = (field: "build" | "tag", seen: string, value: string) =>
      submit({ what: "text", target: { kind: "version", id: "V1", field }, seen, value });

    it.each(["build", "tag"] as const)(
      "writes the %s, and drops the key once cleared",
      async (field) => {
        const before = saved();
        expect(await change(field, "", "128")).toMatchObject({ kind: "done" });
        expect(saved()).toEqual({ ...before, [field]: "128" });
        expect(await change(field, "128", "")).toMatchObject({ kind: "done" });
        expect(saved()).toEqual(before);
        expect(saved()).not.toHaveProperty(field);
      },
    );

    it("still writes them once verified and once released", async () => {
      verify();
      expect(await change("build", "", "1")).toMatchObject({ kind: "done" });
      release();
      expect(await change("build", "1", "2")).toMatchObject({ kind: "done" });
      expect(await change("tag", "", "v0.1.0")).toMatchObject({ kind: "done" });
      expect(saved()).toMatchObject({ build: "2", tag: "v0.1.0" });
    });

    it("compares only the one being changed", async () => {
      setVersion(project, "V1", { build: "99" });
      expect(await change("build", "", "1")).toEqual({ kind: "changed", now: "99" });
      expect(saved().build).toBe("99");
      expect(await change("tag", "", "v1")).toMatchObject({ kind: "done" });
      expect(saved()).toMatchObject({ build: "99", tag: "v1" });
    });
  });

  describe("checking one checkpoint", () => {
    const check = (seen: GateItem, next: boolean) =>
      submit({ what: "checkpoint", version: "V1", seen, check: next });
    const two = { item: "二", check: false };

    it("checks and unchecks it", async () => {
      expect(await check(two, true)).toMatchObject({ kind: "done" });
      expect(gates().map((gate) => gate.check)).toEqual([false, true, false]);
      await check({ ...two, check: true }, false);
      expect(gates().map((gate) => gate.check)).toEqual([false, false, false]);
    });

    it("still finds it when the others were changed elsewhere", async () => {
      checkVersionGate(project, "V1", 1, true);
      addVersionGate(project, "V1", "新加的", 1);
      expect(await check(two, true)).toMatchObject({ kind: "done" });
      expect(gates()).toEqual([
        { item: "新加的", check: false },
        { item: "一", check: true },
        { item: "二", check: true },
        { item: "三", check: false },
      ]);
    });

    it("does nothing when it was renamed or checked elsewhere", async () => {
      renameVersionGate(project, "V1", 2, "改了名");
      checkVersionGate(project, "V1", 3, true);
      const before = gates();
      expect(await check(two, true)).toEqual({ kind: "gone" });
      expect(await check({ item: "三", check: false }, true)).toEqual({ kind: "gone" });
      expect(gates()).toEqual(before);
    });

    it("is refused after the release", async () => {
      for (const no of [1, 2, 3]) checkVersionGate(project, "V1", no, true);
      verify();
      release();
      expect(await check({ item: "二", check: true }, false)).toEqual(released);
      expect(gates().every((gate) => gate.check)).toBe(true);
    });
  });

  describe("the list of checkpoints", () => {
    const edit = (change: ListEdit<GateItem, FilledCheckpoint>) =>
      submit({ what: "checkpoints", version: "V1", edit: change });
    const names = () => gates().map(({ item, check }) => `${item}${check ? " ✓" : ""}`);

    it("adds, renames, moves and removes one, the check follows it", async () => {
      checkVersionGate(project, "V1", 2, true);
      await edit({ kind: "add", filled: { name: " 四 " } });
      expect(names()).toEqual(["一", "二 ✓", "三", "四"]);
      const old = { item: "二", check: true };
      await edit({ kind: "modify", seen: gates(), old, filled: { name: "贰" } });
      expect(names()).toEqual(["一", "贰 ✓", "三", "四"]);
      await edit({ kind: "mv", seen: gates(), from: 1, to: 3 });
      expect(names()).toEqual(["一", "三", "四", "贰 ✓"]);
      await edit({ kind: "rm", seen: gates(), old: { item: "三", check: false } });
      expect(names()).toEqual(["一", "四", "贰 ✓"]);
    });

    it("does not write when any of them was changed elsewhere", async () => {
      const seen = gates();
      const old = { item: "二", check: false };
      checkVersionGate(project, "V1", 1, true);
      const now = gates();
      const stale: ListEdit<GateItem, FilledCheckpoint>[] = [
        { kind: "modify", seen, old, filled: { name: "贰" } },
        { kind: "rm", seen, old },
        { kind: "mv", seen, from: 0, to: 1 },
      ];
      for (const change of stale) expect(await edit(change)).toEqual({ kind: "changed", now });
      expect(gates()).toEqual(now);
    });

    it("adds to the end of the current list when it was changed elsewhere", async () => {
      checkVersionGate(project, "V1", 1, true);
      addVersionGate(project, "V1", "别处加的");
      expect(await edit({ kind: "add", filled: { name: "四" } })).toMatchObject({ kind: "done" });
      expect(names()).toEqual(["一 ✓", "二", "三", "别处加的", "四"]);
    });

    it("is refused after the release", async () => {
      for (const no of [1, 2, 3]) checkVersionGate(project, "V1", no, true);
      verify();
      release();
      const before = gates();
      expect(await edit({ kind: "add", filled: { name: "四" } })).toEqual(released);
      expect(gates()).toEqual(before);
    });
  });
});
