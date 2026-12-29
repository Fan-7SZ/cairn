import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createCard, createEpic } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { errorLine, successLine } from "./utils/result.ts";

describe("epic", () => {
  let fakeProject: FakeProject;

  beforeEach(() => {
    fakeProject = fakeInit();
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  it("lists epics with their description and card count, and deletes only empty ones", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const e1 = createEpic(db, "食材库", "冰箱里有什么");
    createEpic(db, "推荐");
    createCard(db, root, { type: "bug", title: "a", epicId: e1 });
    db.close();

    // 表头按列对齐, 文字写死
    expect((await cairn(root, "epic", "ls")).stdout.split("\n")).toEqual([
      "id  name    description   cards",
      "",
      "E1  食材库  冰箱里有什么  1",
      "E2  推荐                  0",
      "",
    ]);
    const refused = await cairn(root, "epic", "rm", "食材库");
    expect(refused.status).toBe(1);
    expect(refused.stderr).toBe(
      `${errorLine(t("epic.stillHasCards", { id: "E1", total: 1, cards: "C1" }))}\n`,
    );
    expect((await cairn(root, "epic", "rm", "e2")).stdout).toBe(
      `${successLine(t("epic.removed", { id: "E2", name: "推荐" }))}\n`,
    );
    expect((await cairn(root, "epic", "rm", "E9")).stderr).toBe(
      `${errorLine(t("epic.notFound", { id: "E9" }))}\n`,
    );
    expect((await cairn(root, "epic", "ls")).stdout).not.toContain("E2");
  }, 30_000);

  it("prints a hint when there are no epics", async () => {
    expect((await cairn(fakeProject.root, "epic", "ls")).stdout).toBe(`${t("epic.empty")}\n`);
  });

  it("add creates an epic with an optional description; names that look like ids and duplicates are refused", async () => {
    const { root } = fakeProject;
    expect((await cairn(root, "epic", "add", "食材库", "-d", "冰箱里有什么")).stdout).toBe(
      `${successLine(t("epic.created", { id: "E1", name: "食材库" }))}\n`,
    );
    expect((await cairn(root, "epic", "add", "推荐")).stdout).toBe(
      `${successLine(t("epic.created", { id: "E2", name: "推荐" }))}\n`,
    );
    expect((await cairn(root, "epic", "add", "食材库")).stderr).toBe(
      `${errorLine(t("epic.alreadyExists", { name: "食材库" }))}\n`,
    );
    expect((await cairn(root, "epic", "add", "E7")).stderr).toBe(
      `${errorLine(t("epic.nameLooksLikeId", { name: "E7" }))}\n`,
    );
    expect((await cairn(root, "epic", "ls")).stdout).toContain("E1  食材库  冰箱里有什么  0");
  }, 30_000);

  it("set renames and/or changes the description, by name or id", async () => {
    const { root } = fakeProject;
    await cairn(root, "epic", "add", "食材库");
    await cairn(root, "epic", "add", "推荐");
    expect(
      (await cairn(root, "epic", "set", "食材库", "-n", "食材", "-d", "录入和过期")).stdout,
    ).toBe(
      `${successLine(t("epic.updated", { id: "E1", changes: "name → 食材, description → 录入和过期" }))}\n`,
    );
    expect((await cairn(root, "epic", "set", "e1")).stderr).toBe(
      `${errorLine(t("epic.setNeedsChange"))}\n`,
    );
    expect((await cairn(root, "epic", "set", "E1", "-n", "推荐")).stderr).toBe(
      `${errorLine(t("epic.alreadyExists", { name: "推荐" }))}\n`,
    );
    expect((await cairn(root, "epic", "set", "没有的", "-d", "x")).stderr).toBe(
      `${errorLine(t("epic.notFound", { id: "没有的" }))}\n`,
    );
    expect((await cairn(root, "epic", "ls")).stdout).toContain("E1  食材  录入和过期   0");
  }, 30_000);

  it("attach moves cards into an epic (from another or from none) and detach takes them out; all or nothing", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    const e1 = createEpic(db, "食材库");
    createEpic(db, "推荐");
    createCard(db, root, { type: "bug", title: "a", epicId: e1 }); // C1
    createCard(db, root, { type: "bug", title: "b" }); // C2
    db.close();
    const epicOf = (id: string) => {
      const d = openDb(cairnPaths(root).db);
      try {
        return d.prepare("SELECT epic_id FROM cards WHERE id = ?").pluck().get(id);
      } finally {
        d.close();
      }
    };
    expect((await cairn(root, "epic", "attach", "推荐", "C1", "C2")).stdout).toBe(
      [
        successLine(t("epic.attachedFrom", { card: "C1", epic: "E2", from: "E1" })),
        successLine(t("epic.attached", { card: "C2", epic: "E2" })),
        "",
      ].join("\n"),
    );
    expect(epicOf("C1")).toBe("E2");
    expect((await cairn(root, "epic", "attach", "E2", "C1")).stderr).toBe(
      `${errorLine(t("epic.alreadyIn", { card: "C1", epic: "E2" }))}\n`,
    );
    expect((await cairn(root, "epic", "detach", "食材库", "C1")).stderr).toBe(
      `${errorLine(t("epic.notIn", { card: "C1", epic: "E1" }))}\n`,
    );
    // 一张不合格整条拒绝
    expect((await cairn(root, "epic", "detach", "E2", "C1", "C9")).status).toBe(1);
    expect(epicOf("C1")).toBe("E2");
    expect((await cairn(root, "epic", "detach", "E2", "C1", "C2")).stdout).toBe(
      [
        successLine(t("epic.detached", { card: "C1", epic: "E2" })),
        successLine(t("epic.detached", { card: "C2", epic: "E2" })),
        "",
      ].join("\n"),
    );
    expect(epicOf("C1")).toBeNull();
    // 空了的分组还在
    expect((await cairn(root, "epic", "ls")).stdout).toContain("E1");
    // 封存的卡也能挪: 分组归属不算修改卡片本身
    const d = openDb(cairnPaths(root).db);
    d.prepare("UPDATE cards SET locked = 1 WHERE id = 'C1'").run();
    d.close();
    expect((await cairn(root, "epic", "attach", "E1", "C1")).stdout).toBe(
      `${successLine(t("epic.attached", { card: "C1", epic: "E1" }))}\n`,
    );
    expect((await cairn(root, "epic", "detach", "E1", "C1")).stdout).toBe(
      `${successLine(t("epic.detached", { card: "C1", epic: "E1" }))}\n`,
    );
    expect((await cairn(root, "epic", "attach", "没有的", "C1")).stderr).toBe(
      `${errorLine(t("epic.notFound", { id: "没有的" }))}\n`,
    );
  }, 30_000);

  // 分组编号和卡片编号都认小写, 输出大写
  it("attach and detach take lowercase epic and card ids and answer with uppercase ones", async () => {
    const { root } = fakeProject;
    const db = openDb(cairnPaths(root).db);
    createEpic(db, "食材库");
    createCard(db, root, { type: "bug", title: "a" });
    db.close();

    expect((await cairn(root, "epic", "attach", "e1", "c1")).stdout).toBe(
      `${successLine(t("epic.attached", { card: "C1", epic: "E1" }))}\n`,
    );
    expect((await cairn(root, "epic", "detach", "e1", "c1")).stdout).toBe(
      `${successLine(t("epic.detached", { card: "C1", epic: "E1" }))}\n`,
    );
    expect((await cairn(root, "epic", "attach", "e1", "c9")).stderr).toBe(
      `${errorLine(t("common.store.cardNotFound", { id: "C9" }))}\n`,
    );
  }, 30_000);
});
