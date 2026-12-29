import { readFileSync, writeFileSync } from "node:fs";
import { createElement as h } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cardEdit } from "../src/cli/render/views/card.tsx";
import { EditApp } from "../src/cli/render/views/edit/board.tsx";
import { projectEdit } from "../src/cli/render/views/project.tsx";
import { cardAccess, commitEditCard, prepareEditCard } from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { commitEditProject, prepareEditProject } from "../src/services/project.ts";
import { commitEditTask, prepareEditTask, taskAccess } from "../src/services/tasks.ts";
import { commitEditVersion, prepareEditVersion, versionAccess } from "../src/services/versions.ts";
import { createCard, createTask, createVersion } from "../src/store/create.ts";
import { getRowById } from "../src/store/db/cards.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { NotFoundError } from "../src/store/db/ids.ts";
import { getTaskById } from "../src/store/db/tasks.ts";
import { findVersion, type VersionRow } from "../src/store/db/versions.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnPaths, cardPaths, taskPaths, versionPaths } from "../src/store/paths.ts";
import { CardSchema } from "../src/store/schemas/card.ts";
import { ProjectEditSchema, ProjectSchema } from "../src/store/schemas/project.ts";
import { t } from "../src/utils/i18n.ts";
import { captured } from "./utils/captured.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { BACKSPACE, DOWN, ENTER, renderInk } from "./utils/ink.ts";
import { refusalOf } from "./utils/refused.ts";

// card / task / version edit 的用例层: prepareEdit* 先查存在、封存、JSON 格式, 返回 { id, data, jsonPath };
// commitEdit* 写盘前再查一次, 整个覆盖 JSON (写前按 schema 校验)

/** 值是空的时的报错, 前面的字段名另写 */
const EMPTY = t("common.json.empty");
/** 值不是字符串时的报错 */
const NOT_STRING = t("common.json.shouldBe", { type: t("common.json.type.string") });

/** 写出的文件: writeJson 的格式, 两空格缩进、末尾换行 */
const fileOf = (data: object) => `${JSON.stringify(data, null, 2)}\n`;

describe("edit services", () => {
  let fakeProject: FakeProject;
  let root: string;
  let db: Db;
  let ctx: Ctx;

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    db = openDb(cairnPaths(root).db);
    ctx = { db, root, home: fakeProject.base };
  });

  afterEach(() => {
    db.close();
    fakeProject.cleanup();
  });

  const set = (table: string, id: string, sql: string) =>
    db.prepare(`UPDATE ${table} SET ${sql} WHERE id = ?`).run(id);

  describe("card", () => {
    const full = {
      title: "登录页改版",
      description: "支持手机号登录",
      materials: [{ source: "讨论.md", tag: "讨论" }, { source: "https://x.y/z" }],
      acceptance: ["能登录"],
    };
    let id: string;
    let json: string;

    beforeEach(() => {
      id = createCard(db, root, { type: "story", title: "登录页改版" });
      json = cardPaths(root, id).json;
      writeFileSync(json, fileOf(full));
    });

    it("prepare returns the id, the data and the absolute path of card.json", () => {
      const target = prepareEditCard(ctx, id);
      expect(target).toEqual({ id, data: full, jsonPath: json });
    });

    it("prepare refuses a missing card, a locked card and a malformed card.json", () => {
      expect(() => prepareEditCard(ctx, "C9")).toThrow(
        new NotFoundError("C9", t("common.store.cardNotFound", { id: "C9" })),
      );
      set("cards", id, "locked = 1");
      expect(() => prepareEditCard(ctx, id)).toThrow(new Error(t("card.locked", { id })));
      set("cards", id, "locked = 0");
      writeFileSync(json, `${JSON.stringify({ title: 1, extra: true })}\n`);
      const error = captured(() => prepareEditCard(ctx, id));
      expect(error).toBeInstanceOf(JsonFileError);
      expect((error as JsonFileError).problems).toEqual([
        `title: ${NOT_STRING}`,
        t("common.json.unknownField", { keys: "extra" }),
      ]);
    });

    it("commit overwrites card.json with exactly the new data: keys left out are gone", () => {
      expect(
        commitEditCard(ctx, id, { title: "新标题", materials: [{ source: "https://a.b/c" }] }),
      ).toBe(json);
      expect(readFileSync(json, "utf8")).toBe(
        fileOf({ title: "新标题", materials: [{ source: "https://a.b/c" }] }),
      );
    });

    it("commit checks the lock again, and refuses data that fails the schema, leaving the file alone", () => {
      prepareEditCard(ctx, id);
      set("cards", id, "locked = 1");
      expect(() => commitEditCard(ctx, id, { title: "新标题" })).toThrow(
        new Error(t("card.locked", { id })),
      );
      set("cards", id, "locked = 0");
      const error = captured(() => commitEditCard(ctx, id, { title: "" }));
      expect((error as JsonFileError).problems).toEqual([`title: ${EMPTY}`]);
      expect(readFileSync(json, "utf8")).toBe(fileOf(full));
      expect(() => commitEditCard(ctx, "C9", { title: "x" })).toThrow(
        new NotFoundError("C9", t("common.store.cardNotFound", { id: "C9" })),
      );
    });

    // 已结束的整个拒绝, 补资料用 card material add; 封存先于已结束查
    it("prepare and commit refuse a finished card; a sealed finished card still says locked", () => {
      for (const state of ["done", "dropped"] as const) {
        set("cards", id, `state = '${state}'`);
        const refusal = { kind: "onlyMaterialAdd", label: "Card", id, state };
        expect(refusalOf(() => prepareEditCard(ctx, id))).toEqual({
          refusal,
          message: t("common.refusalFact.onlyMaterialAdd", {
            object: t("common.object.card"),
            id,
            state,
          }),
        });
        expect(refusalOf(() => commitEditCard(ctx, id, { title: "新标题" })).refusal).toEqual(
          refusal,
        );
      }
      set("cards", id, "locked = 1");
      expect(() => prepareEditCard(ctx, id)).toThrow(new Error(t("card.locked", { id })));
      expect(() => commitEditCard(ctx, id, { title: "新标题" })).toThrow(
        new Error(t("card.locked", { id })),
      );
      expect(readFileSync(json, "utf8")).toBe(fileOf(full));
    });

    it("commit checks again: a card finished while the board was open is refused, the file stays", () => {
      set("cards", id, "state = 'developing'");
      prepareEditCard(ctx, id);
      set("cards", id, "state = 'done'");
      expect(refusalOf(() => commitEditCard(ctx, id, { title: "新标题" })).refusal).toEqual({
        kind: "onlyMaterialAdd",
        label: "Card",
        id,
        state: "done",
      });
      expect(readFileSync(json, "utf8")).toBe(fileOf(full));
    });

    it("prepare → board → commit: cleared fields and emptied lists are not written", async () => {
      const target = prepareEditCard(ctx, id);
      // 行: 0 title, 1 description, 2 materials 标题, 3 materials 1, 4 materials 2, 5 + add, 6 acceptance 标题, 7 acceptance 1
      // description 退格删光, materials 的两项都删掉, 保存
      const keys = [
        DOWN,
        ENTER,
        ...Array<string>(full.description.length).fill(BACKSPACE),
        ENTER,
        DOWN,
        DOWN,
        "d",
        "d",
        "s",
        ENTER,
      ];
      const onDone = vi.fn();
      const board = await renderInk(
        h(EditApp, { target: { ...target, schema: CardSchema }, viewInfo: cardEdit(), onDone }),
        { columns: 120, rows: 40 },
      );
      await board.press(...keys);
      board.unmount();
      const card = onDone.mock.lastCall?.[0];
      expect(card).toBeTruthy();
      commitEditCard(ctx, target.id, card as NonNullable<typeof target.data>);
      expect(readFileSync(json, "utf8")).toBe(
        fileOf({ title: "登录页改版", acceptance: ["能登录"] }),
      );
    });
  });

  describe("task", () => {
    let cardId: string;
    let id: string;
    let json: string;
    const full = {
      title: "接上命令",
      description: "三条",
      materials: [{ source: "https://x.y/z" }],
      verification: [{ tag: "样例", text: "v.md" }],
    };

    beforeEach(() => {
      cardId = createCard(db, root, { type: "story", title: "c" });
      id = createTask(db, root, { cardId, title: "接上命令" }, "en");
      json = taskPaths(root, cardId, id).json;
      writeFileSync(json, fileOf(full));
    });

    it("prepare returns the id, the data and the absolute path of task.json", () => {
      const target = prepareEditTask(ctx, id.toLowerCase());
      expect(target).toEqual({ id, data: full, jsonPath: json });
    });

    it("prepare refuses a missing task, a locked task and a malformed task.json", () => {
      expect(() => prepareEditTask(ctx, "T9")).toThrow(
        new NotFoundError("T9", t("common.store.taskNotFound", { id: "T9" })),
      );
      set("tasks", id, "locked = 1");
      expect(() => prepareEditTask(ctx, id)).toThrow(new Error(t("task.locked", { id })));
      set("tasks", id, "locked = 0");
      writeFileSync(json, "{");
      const error = captured(() => prepareEditTask(ctx, id));
      expect(error).toBeInstanceOf(JsonFileError);
      expect((error as JsonFileError).file).toBe(json);
    });

    it("commit overwrites task.json, checks the lock again and refuses data that fails the schema", () => {
      expect(commitEditTask(ctx, id, { title: "新标题" })).toBe(json);
      expect(readFileSync(json, "utf8")).toBe(fileOf({ title: "新标题" }));
      set("tasks", id, "locked = 1");
      expect(() => commitEditTask(ctx, id, { title: "再改" })).toThrow(
        new Error(t("task.locked", { id })),
      );
      set("tasks", id, "locked = 0");
      const error = captured(() => commitEditTask(ctx, id, { title: "x", verification: [""] }));
      expect((error as JsonFileError).problems).toEqual([
        `verification ${t("common.json.item", { number: 1 })}: ${EMPTY}`,
      ]);
      expect(readFileSync(json, "utf8")).toBe(fileOf({ title: "新标题" }));
    });

    // 看 Task 自己, 已结束的整个拒绝, 补资料用 task material add; 封存先于已结束查
    it("prepare and commit refuse a finished task; a sealed finished task still says locked", () => {
      for (const state of ["done", "dropped"] as const) {
        set("tasks", id, `state = '${state}'`);
        const refusal = { kind: "onlyMaterialAdd", label: "Task", id, state };
        expect(refusalOf(() => prepareEditTask(ctx, id))).toEqual({
          refusal,
          message: t("common.refusalFact.onlyMaterialAdd", {
            object: t("common.object.task"),
            id,
            state,
          }),
        });
        expect(refusalOf(() => commitEditTask(ctx, id, { title: "新标题" })).refusal).toEqual(
          refusal,
        );
      }
      set("tasks", id, "locked = 1");
      expect(() => prepareEditTask(ctx, id)).toThrow(new Error(t("task.locked", { id })));
      expect(() => commitEditTask(ctx, id, { title: "新标题" })).toThrow(
        new Error(t("task.locked", { id })),
      );
      expect(readFileSync(json, "utf8")).toBe(fileOf(full));
    });

    it("commit checks again: a task finished while the board was open is refused, the file stays", () => {
      set("tasks", id, "state = 'verifying'");
      prepareEditTask(ctx, id);
      set("tasks", id, "state = 'done'");
      expect(refusalOf(() => commitEditTask(ctx, id, { title: "新标题" })).refusal).toEqual({
        kind: "onlyMaterialAdd",
        label: "Task",
        id,
        state: "done",
      });
      expect(readFileSync(json, "utf8")).toBe(fileOf(full));
    });
  });

  describe("version", () => {
    const full = { goal: "能用", build: "42", materials: [{ source: "https://x.y/z" }] };
    let json: string;

    beforeEach(() => {
      createVersion(db, root, { type: "y", goal: "能用", gates: [] });
      json = versionPaths(root, "V1").json;
      writeFileSync(json, fileOf(full));
    });

    it("prepare returns the id, the data and the absolute path of version.json", () => {
      const target = prepareEditVersion(ctx, "V1");
      expect(target).toEqual({ id: "V1", data: full, jsonPath: json });
    });

    it("prepare refuses a missing version, a released version and a malformed version.json", () => {
      expect(() => prepareEditVersion(ctx, "V9")).toThrow(
        new NotFoundError("V9", t("version.notFound", { number: "V9" })),
      );
      set("versions", "V1", "released_at = '2026-11-02T00:00:00Z', number = '0.1.0'");
      expect(() => prepareEditVersion(ctx, "V1")).toThrow(
        new Error(t("version.isReleased", { number: "0.1.0" })),
      );
      set("versions", "V1", "released_at = NULL, number = NULL");
      writeFileSync(json, fileOf({ goal: ["能用"] }));
      const error = captured(() => prepareEditVersion(ctx, "V1"));
      expect((error as JsonFileError).problems).toEqual([`goal: ${NOT_STRING}`]);
    });

    it("commit overwrites version.json, checks release again and refuses data that fails the schema", () => {
      expect(commitEditVersion(ctx, "V1", { criteria: ["上线"] })).toBe(json);
      expect(readFileSync(json, "utf8")).toBe(fileOf({ criteria: ["上线"] }));
      set("versions", "V1", "released_at = '2026-11-02T00:00:00Z', number = '0.1.0'");
      expect(() => commitEditVersion(ctx, "V1", { goal: "再改" })).toThrow(
        new Error(t("version.isReleased", { number: "0.1.0" })),
      );
      set("versions", "V1", "released_at = NULL, number = NULL");
      const error = captured(() => commitEditVersion(ctx, "V1", { criteria: [""] }));
      expect((error as JsonFileError).problems).toEqual([
        `criteria ${t("common.json.item", { number: 1 })}: ${EMPTY}`,
      ]);
      expect(readFileSync(json, "utf8")).toBe(fileOf({ criteria: ["上线"] }));
    });

    // 已确认的整个拒绝, 先 unverify; 发布前一定 verify 过, 已发布又已确认的先报已发布
    it("prepare and commit refuse a verified version; a released one that was verified still says released", () => {
      set("versions", "V1", "verified_at = '2026-11-27T00:00:00Z'");
      const refused = {
        refusal: { kind: "unverifyVersionFirst", number: "V1" },
        message: t("common.refusalFact.unverifyVersionFirst", { number: "V1" }),
      };
      expect(refusalOf(() => prepareEditVersion(ctx, "V1"))).toEqual(refused);
      expect(refusalOf(() => commitEditVersion(ctx, "V1", { goal: "再改" }))).toEqual(refused);
      set("versions", "V1", "released_at = '2026-11-28T00:00:00Z', number = '0.1.0'");
      expect(() => prepareEditVersion(ctx, "V1")).toThrow(
        new Error(t("version.isReleased", { number: "0.1.0" })),
      );
      expect(() => commitEditVersion(ctx, "V1", { goal: "再改" })).toThrow(
        new Error(t("version.isReleased", { number: "0.1.0" })),
      );
      expect(readFileSync(json, "utf8")).toBe(fileOf(full));
    });

    it("commit checks again: a version verified while the board was open is refused, the file stays", () => {
      const target = prepareEditVersion(ctx, "V1");
      set("versions", "V1", "verified_at = '2026-11-27T00:00:00Z'");
      expect(refusalOf(() => commitEditVersion(ctx, target.id, { goal: "再改" })).refusal).toEqual({
        kind: "unverifyVersionFirst",
        number: "V1",
      });
      expect(readFileSync(json, "utf8")).toBe(fileOf(full));
    });
  });

  // project edit: id 不上看板, 提交时补回去; project 不会封存
  describe("access", () => {
    beforeEach(() => {
      createCard(db, root, { type: "story", title: "登录页改版" });
      createTask(db, root, { cardId: "C1", title: "第一步" }, "en");
      createVersion(db, root, { type: "y", gates: [] });
    });

    it("says how far a card or a task can be edited and why; locked comes before finished", () => {
      const at = (sql: string) => {
        set("cards", "C1", sql);
        set("tasks", "T1", sql);
        const card = cardAccess(getRowById(db, "C1"));
        expect(taskAccess(getTaskById(db, "T1"))).toEqual(card);
        return card;
      };
      expect(cardAccess(getRowById(db, "C1"))).toEqual({ can: "all" });
      expect(taskAccess(getTaskById(db, "T1"))).toEqual({ can: "all" });
      expect(at("state = 'done'")).toEqual({ can: "add", lock: "done" });
      expect(at("locked = 1")).toEqual({ can: "none", lock: "locked" });
      expect(at("state = 'dropped'")).toEqual({ can: "none", lock: "locked" });
      expect(at("locked = 0")).toEqual({ can: "add", lock: "dropped" });
    });

    it("says whether a version can be edited and why, the same as prepare; released comes before verified", () => {
      const access = () => versionAccess(findVersion(db, "V1") as VersionRow);
      expect(access()).toEqual({ can: "all" });
      expect(() => prepareEditVersion(ctx, "V1")).not.toThrow();
      const time = "'2026-11-02T00:00:00Z'";
      set("versions", "V1", `verified_at = ${time}`);
      expect(access()).toEqual({ can: "none", lock: "verified" });
      expect(refusalOf(() => prepareEditVersion(ctx, "V1")).refusal.kind).toBe(
        "unverifyVersionFirst",
      );
      set("versions", "V1", `released_at = ${time}, number = '0.1.0'`);
      expect(access()).toEqual({ can: "none", lock: "released" });
      expect(() => prepareEditVersion(ctx, "V1")).toThrow(
        new Error(t("version.isReleased", { number: "0.1.0" })),
      );
      set("versions", "V1", "verified_at = NULL");
      expect(access()).toEqual({ can: "none", lock: "released" });
    });
  });

  describe("project", () => {
    const full = {
      id: FAKE_ID,
      title: "cairn",
      description: "项目管理cli软件",
      materials: [{ source: "/abs/spec.md", tag: "规范" }, { source: "https://x.y/z" }],
    };
    let json: string;

    beforeEach(() => {
      json = cairnPaths(root).project;
      writeFileSync(json, fileOf(full));
    });

    it("prepare returns the project id, the data without id and the path; ProjectEditSchema has no id", () => {
      const target = prepareEditProject(ctx);
      const { id: _, ...data } = full;
      expect(target).toEqual({ id: FAKE_ID, data, jsonPath: json });
      expect(Object.keys(ProjectEditSchema.shape)).toEqual(["title", "description", "materials"]);
      expect(ProjectEditSchema.shape.materials).toBe(ProjectSchema.shape.materials);
    });

    it("prepare refuses a malformed project.json", () => {
      writeFileSync(json, fileOf({ ...full, docs: [] }));
      const error = captured(() => prepareEditProject(ctx));
      expect((error as JsonFileError).problems).toEqual([
        t("common.json.unknownField", { keys: "docs" }),
      ]);
    });

    it("commit puts the id back and overwrites project.json with the new data", () => {
      const edit = {
        title: "cairn2",
        description: "新描述",
        materials: [{ source: "a", tag: "t" }],
      };
      expect(commitEditProject(ctx, edit)).toBe(json);
      expect(readFileSync(json, "utf8")).toBe(fileOf({ id: FAKE_ID, ...edit }));
    });

    it("commit refuses data that fails the schema, leaving the file alone", () => {
      const error = captured(() =>
        commitEditProject(ctx, { title: "", description: "d", materials: [] }),
      );
      expect((error as JsonFileError).problems).toEqual([`title: ${EMPTY}`]);
      expect(readFileSync(json, "utf8")).toBe(fileOf(full));
    });

    it("prepare → board → commit: t changes a tag, the rest stays as stored", async () => {
      const target = prepareEditProject(ctx);
      // 行 4 是 materials 第 2 项 (字符串), t 加 tag 后存成 { tag, text }
      const actions = [DOWN, DOWN, DOWN, DOWN, "t", ..."链接", ENTER];
      const all = [...actions, "s", ENTER];
      const onDone = vi.fn();
      const board = await renderInk(
        h(EditApp, {
          target: { ...target, schema: ProjectEditSchema },
          viewInfo: projectEdit(),
          onDone,
        }),
        { columns: 120, rows: 40 },
      );
      await board.press(...all);
      board.unmount();
      const edit = onDone.mock.lastCall?.[0];
      commitEditProject(ctx, edit as Parameters<typeof commitEditProject>[1]);
      expect(readFileSync(json, "utf8")).toBe(
        fileOf({
          ...full,
          materials: [full.materials[0], { source: "https://x.y/z", tag: "链接" }],
        }),
      );
    });

    it("prepare → board → commit: the id survives and an emptied list is written as []", async () => {
      const target = prepareEditProject(ctx);
      // 行: 0 title, 1 description, 2 materials 标题, 3 materials 1, 4 materials 2, 5 + add
      // title 退格删光打 x, materials 第 1 项 t 把 tag 删光打新, 然后两项都删掉, 保存
      const keys = [
        ENTER,
        ...Array<string>(full.title.length).fill(BACKSPACE),
        "x",
        ENTER,
        DOWN,
        DOWN,
        DOWN,
        "t",
        ...Array<string>("规范".length).fill(BACKSPACE),
        "新",
        ENTER,
        "d",
        "d",
        "s",
        ENTER,
      ];
      const onDone = vi.fn();
      const board = await renderInk(
        h(EditApp, {
          target: { ...target, schema: ProjectEditSchema },
          viewInfo: projectEdit(),
          onDone,
        }),
        { columns: 120, rows: 40 },
      );
      await board.press(...keys);
      board.unmount();
      const edit = onDone.mock.lastCall?.[0];
      expect(edit).toEqual({ title: "x", description: "项目管理cli软件" });
      commitEditProject(ctx, edit as Parameters<typeof commitEditProject>[1]);
      expect(readFileSync(json, "utf8")).toBe(
        fileOf({ id: FAKE_ID, title: "x", description: "项目管理cli软件", materials: [] }),
      );
    });
  });
});
