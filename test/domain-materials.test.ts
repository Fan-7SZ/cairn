import { describe, expect, it } from "vitest";
import { applyMaterialChange, type Material } from "../src/domain/materials.ts";
import { t } from "../src/utils/i18n.ts";

// 资料的增删改: 没给的保留原值, 描述、tag 给了空的就去掉那个键, 键按 source、description、tag 的顺序

const full: Material = { source: "a.md", description: "第 2 节", tag: "原型" };
const plain: Material = { source: "https://b" };
const materials = [full, plain];

/** 按写出的 JSON 比: toEqual 不看键的顺序, 也不区分没有键和值是 undefined */
const json = (value: unknown) => JSON.stringify(value);

describe("applyMaterialChange", () => {
  it("add appends an item with only the keys given, blank ones left out", () => {
    const add = (material: Material) => json(applyMaterialChange([], { kind: "add", ...material }));
    expect(add({ source: "a.md" })).toBe('[{"source":"a.md"}]');
    expect(add({ source: "a.md", description: undefined, tag: undefined })).toBe(
      '[{"source":"a.md"}]',
    );
    expect(add({ source: "a.md", description: "", tag: "  " })).toBe('[{"source":"a.md"}]');
    expect(add({ tag: "原型", description: "第 2 节", source: "a.md" })).toBe(
      '[{"source":"a.md","description":"第 2 节","tag":"原型"}]',
    );
    expect(applyMaterialChange(materials, { kind: "add", source: "c" })).toEqual([
      full,
      plain,
      { source: "c" },
    ]);
    expect(materials).toHaveLength(2);
  });

  it.each([
    { patch: { source: "c.md" }, after: { source: "c.md", description: "第 2 节", tag: "原型" } },
    { patch: { description: "第 3 节" }, after: { ...full, description: "第 3 节" } },
    { patch: { tag: "讨论" }, after: { ...full, tag: "讨论" } },
    { patch: { description: "" }, after: { source: "a.md", tag: "原型" } },
    { patch: { description: "  " }, after: { source: "a.md", tag: "原型" } },
    { patch: { tag: "" }, after: { source: "a.md", description: "第 2 节" } },
    { patch: { tag: " " }, after: { source: "a.md", description: "第 2 节" } },
    {
      patch: { source: "c.md", description: "", tag: "讨论" },
      after: { source: "c.md", tag: "讨论" },
    },
  ])("modify $patch keeps what is not given", ({ patch, after }) => {
    expect(json(applyMaterialChange(materials, { kind: "modify", no: "1", ...patch }))).toBe(
      json([after, plain]),
    );
    expect(materials[0]).toBe(full);
  });

  it("modify adds a missing key where it belongs", () => {
    const tagged = [plain, { source: "a", tag: "t" }];
    expect(json(applyMaterialChange(tagged, { kind: "modify", no: "2", description: "d" }))).toBe(
      '[{"source":"https://b"},{"source":"a","description":"d","tag":"t"}]',
    );
  });

  it("rm and mv take the whole item", () => {
    expect(applyMaterialChange(materials, { kind: "rm", no: "2" })).toEqual([full]);
    expect(applyMaterialChange(materials, { kind: "mv", no: "1", to: 2 })).toEqual([plain, full]);
  });

  it("refuses a number that does not exist before a position out of range", () => {
    const notFound = new Error(
      t("common.items.itemNotFound", { number: "3", range: "1-2", total: 2 }),
    );
    for (const change of [
      { kind: "modify", no: "3", tag: "x" },
      { kind: "rm", no: "3" },
      { kind: "mv", no: "3", to: 9 },
    ] as const) {
      expect(() => applyMaterialChange(materials, change)).toThrow(notFound);
    }
    expect(() => applyMaterialChange(materials, { kind: "mv", no: "1", to: 3 })).toThrow(
      new Error(t("common.items.positionOutOfRange", { position: 3, range: "1-2" })),
    );
  });
});
