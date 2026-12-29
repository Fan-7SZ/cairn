import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeCardMaterials, finishCard, listCardMaterials } from "../src/services/cards.ts";
import type { Ctx } from "../src/services/context.ts";
import { editItemIfUnchanged, runIfUnchanged, seenOf } from "../src/services/unchanged.ts";
import { createCard } from "../src/store/create.ts";
import { type Db, openDb } from "../src/store/db/db.ts";
import { cairnPaths, cardPaths } from "../src/store/paths.ts";
import { readCard, writeCard } from "../src/store/schemas/card.ts";
import { t } from "../src/utils/i18n.ts";
import { submitResult } from "../src/web/app/submit.server.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 用例的结果、抛出的错转成页面认得的几种

describe("submitResult", () => {
  let fakeProject: FakeProject;
  let db: Db;
  let ctx: Ctx;
  let card: string;

  beforeEach(() => {
    fakeProject = fakeInit();
    db = openDb(cairnPaths(fakeProject.root).db);
    ctx = { db, root: fakeProject.root, home: fakeProject.base };
    card = createCard(db, ctx.root, { type: "story", title: "登录页改版" });
    setState("validating");
  });

  afterEach(() => {
    db.close();
    fakeProject.cleanup();
  });

  const setState = (state: string) =>
    db.prepare("UPDATE cards SET state = ? WHERE id = ?").run(state, card);

  const finish = (seen = seenOf(ctx, "card", card)) =>
    submitResult(() =>
      runIfUnchanged(ctx, "card", card, seen, () => finishCard(ctx, card, { message: "都对" })),
    );

  it("done: carries what the action returned", () => {
    expect(finish()).toEqual({
      kind: "done",
      value: { move: { id: card, from: "validating", to: "done" }, sealed: false },
    });
  });

  it("changed: carries the current state", () => {
    const seen = seenOf(ctx, "card", card);
    setState("developing");
    const result = finish(seen);
    expect(result).toEqual({ kind: "changed", now: seenOf(ctx, "card", card) });
    expect(result).toMatchObject({ now: { state: "developing" } });
  });

  it("gone: the edited item is no longer in the list", () => {
    const path = cardPaths(ctx.root, card).json;
    writeCard(path, { ...readCard(path), materials: [{ source: "/docs/a.md" }] });
    const read = () => listCardMaterials(ctx, card).items;
    const seen = [{ source: "/docs/a.md" }, { source: "/docs/b.md" }];
    const result = submitResult(() =>
      editItemIfUnchanged(read, seen, { source: "/docs/b.md" }, (no) =>
        changeCardMaterials(ctx, card, { kind: "rm", no: `${no}` }),
      ),
    );
    expect(result).toEqual({ kind: "gone" });
  });

  it("gone: the whole card is deleted, says which one", () => {
    const seen = seenOf(ctx, "card", card);
    db.prepare("DELETE FROM cards WHERE id = ?").run(card);
    expect(finish(seen)).toEqual({ kind: "gone", id: card });
  });

  it("refused: carries the reason", () => {
    setState("developing");
    expect(finish()).toEqual({
      kind: "refused",
      reason: t("common.refusalFact.validateCardFirst", { card }),
    });
  });
});
