import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { rememberProject } from "../src/services/web.ts";
import { createEpic } from "../src/store/create.ts";
import { getRowById, listCards } from "../src/store/db/cards.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { deleteEpic, listEpics } from "../src/store/db/epics.ts";
import { cairnPaths, cardPaths, globalDataPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import type { FilledCard } from "../src/web/app/components/card-dialogs.tsx";
import { action, loader } from "../src/web/app/routes/new-card.tsx";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 网页上新建卡片: 弹框打开时读什么, 提交以后写了什么

describe("the new card route", () => {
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

  /** 提交弹框, 没给的照弹框打开时的样子 */
  const submit = (filled: Partial<FilledCard>) => {
    const card: FilledCard = {
      title: "登录页改版",
      type: null,
      epic: { kind: "none" },
      description: "",
      state: "inbox",
      ...filled,
    };
    const request = new Request(`http://127.0.0.1/${FAKE_ID}/new-card`, {
      method: "POST",
      body: JSON.stringify(card),
    });
    return action({ request, params } as unknown as ActionFunctionArgs);
  };

  const json = (id: string) => cardPaths(fake.root, id).json;
  const read = (id: string) => JSON.parse(readFileSync(json(id), "utf8"));

  /** 返回建好以后的结果 */
  const created = (id: string) => ({
    kind: "done",
    value: { id, json: json(id), relations: { blockedBy: [], links: [] } },
  });

  /** 列出分组的编号、名称和描述 */
  const epics = () => listEpics(db).map(({ id, name, description }) => ({ id, name, description }));

  it("lists every epic, in the order of the IDs", async () => {
    const options = async () => (await loader({ params } as unknown as LoaderFunctionArgs)).epics;
    expect(await options()).toEqual([]);
    createEpic(db, "视图", "看板和表格");
    createEpic(db, "存储");
    expect(await options()).toEqual([
      { id: "E1", name: "视图" },
      { id: "E2", name: "存储" },
    ]);
  });

  it("puts a card with only a title in the inbox, without a type", async () => {
    expect(await submit({ title: "  登录页改版 " })).toEqual(created("C1"));
    expect(getRowById(db, "C1")).toMatchObject({ state: "inbox", type: null, epic_id: null });
    expect(read("C1")).toEqual({ title: "登录页改版" });
  });

  it("puts a card with its type in the pool", async () => {
    expect(await submit({ type: "debt", state: "pool" })).toEqual(created("C1"));
    expect(getRowById(db, "C1")).toMatchObject({ state: "pool", type: "debt" });
  });

  it("keeps the line breaks of the description, and does not write a blank one", async () => {
    await submit({ description: "第一行\n\n第三行" });
    await submit({ description: " \n" });
    expect(read("C1")).toEqual({ title: "登录页改版", description: "第一行\n\n第三行" });
    expect(read("C2")).toEqual({ title: "登录页改版" });
  });

  it("puts the card in an epic that is already there, leaving the epic as it was", async () => {
    createEpic(db, "视图", "看板和表格");
    expect(await submit({ epic: { kind: "found", id: "E1" } })).toEqual(created("C1"));
    expect(getRowById(db, "C1").epic_id).toBe("E1");
    expect(epics()).toEqual([{ id: "E1", name: "视图", description: "看板和表格" }]);
  });

  it("creates nothing when the chosen epic has been removed", async () => {
    deleteEpic(db, createEpic(db, "视图"));
    expect(await submit({ epic: { kind: "found", id: "E1" } })).toEqual({
      kind: "refused",
      reason: t("epic.notFound", { id: "E1" }),
    });
    expect(listCards(db)).toEqual([]);
  });

  it("creates the epic and puts the card in it", async () => {
    createEpic(db, "存储");
    const epic = { kind: "new", name: " 视图 ", description: "看板和表格" } as const;
    expect(await submit({ epic, type: "story", state: "pool" })).toEqual(created("C1"));
    expect(epics()).toEqual([
      { id: "E1", name: "存储", description: null },
      { id: "E2", name: "视图", description: "看板和表格" },
    ]);
    expect(getRowById(db, "C1")).toMatchObject({ epic_id: "E2", type: "story", state: "pool" });
  });

  it("trims the description of the new epic, and does not write a blank one", async () => {
    await submit({ epic: { kind: "new", name: "视图", description: "  看板和表格\n" } });
    await submit({ epic: { kind: "new", name: "存储", description: " \n" } });
    expect(epics()).toEqual([
      { id: "E1", name: "视图", description: "看板和表格" },
      { id: "E2", name: "存储", description: null },
    ]);
  });

  it("keeps the spaces around the description of the card", async () => {
    await submit({ description: "  第一行\n" });
    expect(read("C1")).toEqual({ title: "登录页改版", description: "  第一行\n" });
  });

  it("creates nothing when the name of the new epic is taken, keeping its description", async () => {
    createEpic(db, "视图", "看板和表格");
    expect(await submit({ epic: { kind: "new", name: "视图 ", description: "别的" } })).toEqual({
      kind: "refused",
      reason: t("epic.alreadyExists", { name: "视图" }),
    });
    expect(epics()).toEqual([{ id: "E1", name: "视图", description: "看板和表格" }]);
    expect(listCards(db)).toEqual([]);
    expect(existsSync(cardPaths(fake.root, "C1").dir)).toBe(false);
  });

  it("creates nothing when the name of the new epic looks like an ID", async () => {
    expect(await submit({ epic: { kind: "new", name: "E99", description: "" } })).toEqual({
      kind: "refused",
      reason: t("epic.nameLooksLikeId", { name: "E99" }),
    });
    expect(epics()).toEqual([]);
    expect(listCards(db)).toEqual([]);
  });

  it("leaves no epic behind when the card cannot be created", async () => {
    const { cards } = cairnPaths(fake.root);
    rmSync(cards, { recursive: true });
    const epic = { kind: "new", name: "视图", description: "" } as const;
    expect(await submit({ epic })).toEqual({
      kind: "refused",
      reason: `ENOENT: no such file or directory, mkdir '${cardPaths(fake.root, "C1").dir}'`,
    });
    expect(epics()).toEqual([]);
    expect(listCards(db)).toEqual([]);

    mkdirSync(cards);
    expect(await submit({ epic })).toEqual(created("C1"));
    expect(epics()).toEqual([{ id: "E1", name: "视图", description: null }]);
  });

  it("gives the reason instead of an error page when the database is broken", async () => {
    db.close();
    writeFileSync(cairnPaths(fake.root).db, "not a database\n".repeat(100));
    expect(await submit({})).toEqual({ kind: "refused", reason: "file is not a database" });
  });
});
