import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rememberProject } from "../src/services/web.ts";
import { createVersion } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { findVersion } from "../src/store/db/versions.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnPaths, globalDataPaths, versionPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { FilledVersion } from "../src/web/app/components/version-dialogs.tsx";
import { action, loader } from "../src/web/app/routes/new-version.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 网页上新建版本: 弹框打开时读什么, 提交以后写了什么

describe("the new version route", () => {
  let fake: FakeProject;
  let db: Db;
  const realHome = process.env.HOME;

  beforeEach(() => {
    fake = fakeInit();
    const home = join(fake.base, "home");
    process.env.HOME = home;
    mkdirSync(globalDataPaths(home).dir, { recursive: true });
    rememberProject(home, fake.root);
    db = openDb(cairnPaths(fake.root).db);
  });

  afterEach(() => {
    process.env.HOME = realHome;
    db.close();
    fake.cleanup();
  });

  const params = { project: FAKE_ID };

  const submit = (version: FilledVersion) => {
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/new-version`, {
      method: "POST",
      body: JSON.stringify(version),
    });
    return action({ request, params } as unknown as ActionFunctionArgs);
  };

  const read = (file: string) => JSON.parse(readFileSync(file, "utf8"));

  it("says whether 1.0.0 has been released", async () => {
    const hasMajor = async () =>
      (await loader({ params } as unknown as LoaderFunctionArgs)).hasMajor;
    const release = (id: string, number: string) =>
      db
        .prepare("UPDATE versions SET number = ?, released_at = ? WHERE id = ?")
        .run(number, "2026-12-24T01:00:00.000Z", id);
    for (const type of ["y", "x", "y"] as const) {
      createVersion(db, fake.root, { type, gates: [] });
    }
    expect(await hasMajor()).toBe(false);
    release("V1", "0.9.0");
    expect(await hasMajor()).toBe(false);
    release("V2", "1.0.0");
    expect(await hasMajor()).toBe(true);
    release("V3", "1.1.0");
    expect(await hasMajor()).toBe(true);
  });

  it("creates the version with its type and goal, and the gates of the template", async () => {
    writeFileSync(
      cairnPaths(fake.root).gateTemplate,
      JSON.stringify({ global: ["手动回归", "更新截图"] }),
    );
    const paths = versionPaths(fake.root, "V1");
    expect(await submit({ type: "x", goal: "能给别人用" })).toEqual({
      kind: "done",
      value: { id: "V1", json: paths.json },
    });
    expect(findVersion(db, "V1")).toMatchObject({ type: "x", number: null, released_at: null });
    expect(read(paths.json)).toEqual({ goal: "能给别人用" });
    expect(read(paths.gates)).toEqual({
      gates: [
        { item: "手动回归", check: false },
        { item: "更新截图", check: false },
      ],
    });
  });

  it("does not write an empty goal, and gives the next number", async () => {
    await submit({ type: "y", goal: "" });
    expect(await submit({ type: "z", goal: " \n" })).toMatchObject({ value: { id: "V2" } });
    expect(read(versionPaths(fake.root, "V1").json)).toEqual({});
    expect(read(versionPaths(fake.root, "V2").json)).toEqual({});
  });

  it("creates nothing and gives the reason when the gate template is broken", async () => {
    const file = cairnPaths(fake.root).gateTemplate;
    writeFileSync(file, "{}");
    expect(await submit({ type: "y", goal: "" })).toEqual({
      kind: "refused",
      reason: new JsonFileError(file, [{ field: "global", message: t("common.json.required") }])
        .message,
    });
    expect(findVersion(db, "V1")).toBeUndefined();
    expect(existsSync(versionPaths(fake.root, "V1").dir)).toBe(false);
  });

  it("gives the reason instead of an error page when the database is broken", async () => {
    db.close();
    writeFileSync(cairnPaths(fake.root).db, "not a database\n".repeat(100));
    expect(await submit({ type: "y", goal: "" })).toEqual({
      kind: "refused",
      reason: "file is not a database",
    });
  });
});
