import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  addTemplateGate,
  listTemplateGates,
  moveTemplateGate,
  removeTemplateGate,
  renameTemplateGate,
} from "../src/services/gate-template.ts";
import { cairnPaths } from "../src/store/paths.ts";
import { writeGateTemplate } from "../src/store/schemas/gates.ts";
import { t } from "../src/utils/i18n.ts";
import { type FakeProject, fakeInit } from "./utils/fake-init.ts";

// 改检查点模板, 写回的文件里只有名称

let fake: FakeProject;

beforeEach(() => {
  fake = fakeInit();
  writeGateTemplate(cairnPaths(fake.root).gateTemplate, ["a", "b", "c"]);
});

afterEach(() => fake.cleanup());

const saved = () => JSON.parse(readFileSync(cairnPaths(fake.root).gateTemplate, "utf8"));

describe("the checkpoint template", () => {
  it("lists the names in the file", () => {
    expect(listTemplateGates(fake)).toEqual(["a", "b", "c"]);
  });

  it("adds at the end, renames, removes and moves, writing nothing but the names", () => {
    expect(addTemplateGate(fake, "d")).toEqual(["a", "b", "c", "d"]);
    expect(saved()).toEqual({ global: ["a", "b", "c", "d"] });
    expect(renameTemplateGate(fake, 2, "B")).toEqual(["a", "B", "c", "d"]);
    expect(saved()).toEqual({ global: ["a", "B", "c", "d"] });
    expect(moveTemplateGate(fake, 4, 1)).toEqual(["d", "a", "B", "c"]);
    expect(saved()).toEqual({ global: ["d", "a", "B", "c"] });
    expect(removeTemplateGate(fake, 2)).toEqual(["d", "B", "c"]);
    expect(saved()).toEqual({ global: ["d", "B", "c"] });
  });

  it("trims the name and refuses an empty one", () => {
    addTemplateGate(fake, "  d ");
    renameTemplateGate(fake, 1, " A  ");
    expect(saved()).toEqual({ global: ["A", "b", "c", "d"] });
    const empty = new Error(t("version.gate.nameEmpty"));
    expect(() => addTemplateGate(fake, "  ")).toThrow(empty);
    expect(() => renameTemplateGate(fake, 1, "")).toThrow(empty);
    expect(saved()).toEqual({ global: ["A", "b", "c", "d"] });
  });

  it("refuses a number or a position out of range", () => {
    const notFound = (number: number) =>
      new Error(t("version.gate.notFound", { number, range: "1-3", total: 3 }));
    expect(() => renameTemplateGate(fake, 4, "x")).toThrow(notFound(4));
    expect(() => removeTemplateGate(fake, 0)).toThrow(notFound(0));
    expect(() => moveTemplateGate(fake, 4, 1)).toThrow(notFound(4));
    expect(() => moveTemplateGate(fake, 1, 4)).toThrow(
      new Error(t("common.items.positionOutOfRange", { position: 4, range: "1-3" })),
    );
    expect(saved()).toEqual({ global: ["a", "b", "c"] });
  });
});
