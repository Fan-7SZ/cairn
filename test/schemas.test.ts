import { lstatSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, expectTypeOf, it } from "vitest";
import type { z } from "zod";
import type { GateItem } from "../src/domain/gates.ts";
import type { Item } from "../src/domain/items.ts";
import type { Material } from "../src/domain/materials.ts";
import { JsonFileError } from "../src/store/json.ts";
import { readCard, writeCard } from "../src/store/schemas/card.ts";
import type { ItemSchema, MaterialSchema } from "../src/store/schemas/common.ts";
import {
  type Configure,
  type GlobalConfigure,
  readConfigure,
  readGlobalConfigure,
  writeConfigure,
  writeGlobalConfigure,
} from "../src/store/schemas/configure.ts";
import {
  type GateItemSchema,
  readGates,
  readGateTemplate,
  writeGates,
  writeGateTemplate,
} from "../src/store/schemas/gates.ts";
import { readProject, writeProject } from "../src/store/schemas/project.ts";
import { readTask } from "../src/store/schemas/task.ts";
import { readVersion } from "../src/store/schemas/version.ts";
import { type Language, t } from "../src/utils/i18n.ts";
import { parseError } from "./utils/captured.ts";

// 各种毛病的说法, 前面的字段名另写
const REQUIRED = t("common.json.required");
const EMPTY = t("common.json.empty");
const INVALID_ITEM = t("common.json.invalidItem");
const INVALID_MATERIAL = t("common.json.invalidMaterial");
const INVALID_LEVEL = t("common.json.invalidLevel");
const INVALID_LANGUAGE = t("common.json.invalidLanguage");
const INVALID_PLATFORM = t("common.json.invalidPlatform");

/** 列表里的第几项, 接在字段名后面 */
const item = (number: number) => t("common.json.item", { number });

/** 多出一个字段时的报错 */
const unknownField = (keys: string) => t("common.json.unknownField", { keys });

describe("schemas", () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-json-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  function put(name: string, data: unknown): string {
    const file = join(dir, name);
    writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
    return file;
  }

  function problemsOf(read: () => unknown): string[] {
    try {
      read();
    } catch (error) {
      if (error instanceof JsonFileError) return error.problems;
      throw error;
    }
    throw new Error("expected JsonFileError");
  }

  describe("project.json", () => {
    const sample = {
      id: "3f9a0c1e",
      title: "cairn",
      description: "面向独立开发者与 AI agent 协作的项目管理工具",
      materials: [
        { source: "/Users/me/cairn/docs/product/product_description.md", tag: "入口" },
        { source: "https://www.notion.so/xxx", description: "价格一节", tag: "调研" },
        { source: "https://x.y" },
      ],
    };

    it("accepts the sample: materials with and without a description and a tag", () => {
      expect(readProject(put("project.json", sample))).toEqual(sample);
    });

    it("requires title", () => {
      const { title: _, ...rest } = sample;
      expect(problemsOf(() => readProject(put("project.json", rest)))).toEqual([
        `title: ${REQUIRED}`,
      ]);
    });

    it("requires id", () => {
      const { id: _, ...rest } = sample;
      expect(problemsOf(() => readProject(put("project.json", rest)))).toEqual([`id: ${REQUIRED}`]);
    });

    it("requires materials", () => {
      const { materials: _, ...rest } = sample;
      expect(problemsOf(() => readProject(put("project.json", rest)))).toEqual([
        `materials: ${REQUIRED}`,
      ]);
    });

    it("rejects an id that is not 8 lowercase hex digits", () => {
      for (const id of ["3f9a0c1", "3f9a0c1e0", "3F9A0C1E", "3f9a0c1g"]) {
        expect(problemsOf(() => readProject(put("project.json", { ...sample, id })))).toEqual([
          `id: ${t("common.json.invalidProjectId")}`,
        ]);
      }
    });

    it("keeps relative paths and non-http links as they are", () => {
      const materials = [{ source: "docs/spec.md" }, { source: "notion.so/xxx", tag: "调研" }];
      expect(readProject(put("project.json", { ...sample, materials })).materials).toEqual(
        materials,
      );
    });

    it("rejects the old docs key", () => {
      const { materials: _, ...rest } = sample;
      expect(problemsOf(() => readProject(put("project.json", { ...rest, docs: [] })))).toEqual([
        `materials: ${REQUIRED}`,
        unknownField("docs"),
      ]);
    });

    it("rejects the old { path / url / note } items, naming the item by its number", () => {
      const materials = [{ source: "a.md" }, { path: "a.md", note: "A" }, { url: "https://x" }];
      expect(problemsOf(() => readProject(put("project.json", { ...sample, materials })))).toEqual([
        `materials ${item(2)}: ${INVALID_MATERIAL}`,
        `materials ${item(3)}: ${INVALID_MATERIAL}`,
      ]);
    });

    it("rejects unknown fields", () => {
      expect(problemsOf(() => readProject(put("project.json", { ...sample, extra: 1 })))).toEqual([
        unknownField("extra"),
      ]);
    });

    it("reads back what it writes", () => {
      const file = join(dir, "project.json");
      writeProject(file, sample);
      expect(readFileSync(file, "utf8").endsWith("}\n")).toBe(true);
      expect(readProject(file)).toEqual(sample);
    });
  });

  describe("configure.json", () => {
    it("accepts an empty object", () => {
      expect(readConfigure(put("configure.json", {}))).toEqual({});
    });

    it("accepts levels for configurable commands", () => {
      const sample = { commands: { "card pick": "ask", "task rm": "deny", "box add": "ask" } };
      expect(readConfigure(put("configure.json", sample))).toEqual(sample);
    });

    it("accepts allow for a command that has all three levels", () => {
      const sample = { commands: { "box accept": "allow" } };
      expect(readConfigure(put("configure.json", sample))).toEqual(sample);
    });

    it("names an unknown command", () => {
      const data = { commands: { "card show": "allow", "card pick": "ask" } };
      expect(problemsOf(() => readConfigure(put("configure.json", data)))).toEqual([
        `commands: ${unknownField("card show")}`,
      ]);
    });

    it("names the command with an unknown level", () => {
      const data = { commands: { "card pick": "maybe" } };
      expect(problemsOf(() => readConfigure(put("configure.json", data)))).toEqual([
        `commands card pick: ${INVALID_LEVEL}`,
      ]);
    });

    it("names the command with a level it cannot have: allow for one with only ask / deny", () => {
      const data = { commands: { "card back": "allow" } };
      expect(problemsOf(() => readConfigure(put("configure.json", data)))).toEqual([
        `commands card back: ${INVALID_LEVEL}`,
      ]);
    });

    it.each(["claude", "codex", "dsh", "antigravity", "agents", "none"])(
      "reads the platform %s",
      (platform) => {
        const data = { language: "en", platform, commands: { "card pick": "ask" } };
        expect(readConfigure(put("configure.json", data))).toEqual(data);
      },
    );

    it.each(["cursor", "opencode"])(
      "refuses the platform %s, not one of the choices",
      (platform) => {
        expect(problemsOf(() => readConfigure(put("configure.json", { platform })))).toEqual([
          `platform: ${INVALID_PLATFORM}`,
        ]);
      },
    );

    it("rejects unknown fields", () => {
      expect(problemsOf(() => readConfigure(put("configure.json", { agent: true })))).toEqual([
        unknownField("agent"),
      ]);
    });

    it("rejects commands that is not an object", () => {
      expect(problemsOf(() => readConfigure(put("configure.json", { commands: [] })))).toEqual([
        `commands: ${t("common.json.shouldBe", { type: t("common.json.type.object") })}`,
      ]);
    });

    it("reads back what it writes", () => {
      const file = join(dir, "configure.json");
      writeConfigure(file, { commands: { "epic rm": "deny" } });
      expect(readFileSync(file, "utf8")).toBe(
        '{\n  "commands": {\n    "epic rm": "deny"\n  }\n}\n',
      );
      expect(readConfigure(file)).toEqual({ commands: { "epic rm": "deny" } });
    });

    it("accepts the project language en or zh-CN", () => {
      expect(readConfigure(put("configure.json", { language: "en" }))).toEqual({ language: "en" });
      const sample = { language: "zh-CN", commands: { "card pick": "ask" } };
      expect(readConfigure(put("configure.json", sample))).toEqual(sample);
    });

    it("names language when it is neither en nor zh-CN", () => {
      for (const language of ["fr", "zh", "EN", 1]) {
        expect(problemsOf(() => readConfigure(put("configure.json", { language })))).toEqual([
          `language: ${INVALID_LANGUAGE}`,
        ]);
      }
    });

    it("writes the language before the commands", () => {
      const file = join(dir, "configure.json");
      writeConfigure(file, { commands: { "epic rm": "deny" }, language: "zh-CN" });
      expect(readFileSync(file, "utf8")).toBe(
        '{\n  "language": "zh-CN",\n  "commands": {\n    "epic rm": "deny"\n  }\n}\n',
      );
    });

    it("stores the same languages as the Language type", () => {
      expectTypeOf<NonNullable<Configure["language"]>>().toEqualTypeOf<Language>();
    });
  });

  describe("global configure.json", () => {
    it("accepts an empty object and both languages", () => {
      expect(readGlobalConfigure(put("configure.json", {}))).toEqual({});
      expect(readGlobalConfigure(put("configure.json", { language: "en" }))).toEqual({
        language: "en",
      });
      expect(readGlobalConfigure(put("configure.json", { language: "zh-CN" }))).toEqual({
        language: "zh-CN",
      });
    });

    it("names language when it is neither en nor zh-CN", () => {
      for (const language of ["fr", "zh", "EN", 1]) {
        expect(problemsOf(() => readGlobalConfigure(put("configure.json", { language })))).toEqual([
          `language: ${INVALID_LANGUAGE}`,
        ]);
      }
    });

    it("rejects any other field, commands included", () => {
      expect(
        problemsOf(() =>
          readGlobalConfigure(put("configure.json", { language: "en", commands: {} })),
        ),
      ).toEqual([unknownField("commands")]);
    });

    it("reads back what it writes", () => {
      const file = join(dir, "configure.json");
      writeGlobalConfigure(file, { language: "zh-CN" });
      expect(readFileSync(file, "utf8")).toBe('{\n  "language": "zh-CN"\n}\n');
      expect(readGlobalConfigure(file)).toEqual({ language: "zh-CN" });
    });

    it("stores the same languages as the Language type", () => {
      expectTypeOf<NonNullable<GlobalConfigure["language"]>>().toEqualTypeOf<Language>();
    });
  });

  describe("gates.json", () => {
    it("keeps a version's checkpoints and reads them back", () => {
      const file = join(dir, "gates.json");
      const gates = [
        { item: "手动回归", check: true },
        { item: "更新截图", check: false },
      ];
      writeGates(file, gates);
      expect(readFileSync(file, "utf8").startsWith('{\n  "gates": [\n')).toBe(true);
      expect(readGates(file)).toEqual(gates);
    });

    it("rejects checkpoints written as an object", () => {
      expect(problemsOf(() => readGates(put("gates.json", { gates: { 手动回归: true } })))).toEqual(
        [`gates: ${t("common.json.shouldBe", { type: t("common.json.type.list") })}`],
      );
    });

    it("writes an empty template as an empty global list and reads it back", () => {
      const file = join(dir, "gate-template.json");
      writeGateTemplate(file, []);
      expect(readFileSync(file, "utf8")).toBe('{\n  "global": []\n}\n');
      expect(readGateTemplate(file)).toEqual([]);
    });

    it("rejects an empty template item", () => {
      const template = { global: ["手动回归", " "] };
      expect(problemsOf(() => readGateTemplate(put("gate-template.json", template)))).toEqual([
        `global ${item(2)}: ${EMPTY}`,
      ]);
    });
  });

  describe("card.json", () => {
    it("accepts a card with every field, items with and without a tag", () => {
      const card = {
        title: "pool ls: 表格、按 Epic 分组、筛选、隐藏已结束的",
        description: "待办池的默认视图, 按 Epic 分组的表格",
        materials: [
          { source: "/Users/me/cairn/.cairn/cards/C5/讨论.md", tag: "讨论" },
          { source: "https://example.com", description: "「pool ls」一段" },
        ],
        acceptance: [
          "默认不显示已完成、已废弃的卡片, -a 才显示",
          { tag: "样例", text: "输出样例.md" },
        ],
      };
      expect(readCard(put("card.json", card))).toEqual(card);
    });

    it("accepts a card with only a title", () => {
      const file = join(dir, "card.json");
      writeCard(file, { title: "box add" });
      expect(readCard(file)).toEqual({ title: "box add" });
    });

    // writeJson 用 write-file-atomic, 先解析软链再写; 手写的 tmp + rename 会把软链换成普通文件
    it("writes through a symlink: the link stays, the real file gets the new content", () => {
      const real = put("card.json", { title: "旧标题" });
      const link = join(dir, "link.json");
      symlinkSync(real, link);
      writeCard(link, { title: "新标题", materials: [{ source: "https://a.b/c" }] });
      expect(lstatSync(link).isSymbolicLink()).toBe(true);
      expect(readFileSync(real, "utf8")).toBe(
        '{\n  "title": "新标题",\n  "materials": [\n    {\n      "source": "https://a.b/c"\n    }\n  ]\n}\n',
      );
    });

    it("keeps an item as written, address or path alike", () => {
      const card = {
        title: "x",
        materials: [
          { source: "figma.com/x" },
          { source: "../C17/讨论.md" },
          { source: "http//examaple.com" },
          { source: "随便一句话" },
        ],
      };
      expect(readCard(put("card.json", card))).toEqual(card);
    });

    it("rejects the old docs key", () => {
      expect(problemsOf(() => readCard(put("card.json", { title: "x", docs: ["a"] })))).toEqual([
        unknownField("docs"),
      ]);
    });
  });

  // 验收标准、验证方式、怎样算达成用 Item: 字符串或 { tag, text }, 拒绝 {"file"}、空 tag、空 text
  describe("list items", () => {
    const lists = [
      {
        name: "card acceptance",
        read: (v: unknown) => readCard(put("card.json", { title: "x", acceptance: v })),
        key: "acceptance",
      },
      {
        name: "task verification",
        read: (v: unknown) => readTask(put("task.json", { title: "x", verification: v })),
        key: "verification",
      },
      {
        name: "version criteria",
        read: (v: unknown) => readVersion(put("version.json", { criteria: v })),
        key: "criteria",
      },
    ];

    for (const { name, read, key } of lists) {
      describe(name, () => {
        it("accepts strings and tagged items", () => {
          const items = ["https://x.y/z", { tag: "设计", text: "/abs/讨论.md" }];
          expect((read(items) as Record<string, unknown>)[key]).toEqual(items);
        });

        it("rejects the old file reference", () => {
          expect(problemsOf(() => read([{ file: "讨论.md" }]))).toEqual([
            `${key} ${item(1)}: ${INVALID_ITEM}`,
          ]);
        });

        it("rejects an empty string", () => {
          expect(problemsOf(() => read(["a", " "]))).toEqual([`${key} ${item(2)}: ${EMPTY}`]);
        });

        it("rejects an empty tag", () => {
          expect(problemsOf(() => read([{ tag: "", text: "a" }]))).toEqual([
            `${key} ${item(1)} tag: ${EMPTY}`,
          ]);
        });

        it("rejects an empty text", () => {
          expect(problemsOf(() => read([{ tag: "a", text: " " }]))).toEqual([
            `${key} ${item(1)} text: ${EMPTY}`,
          ]);
        });

        it("rejects other shapes", () => {
          expect(problemsOf(() => read([1, { tag: "a" }]))).toEqual([
            `${key} ${item(1)}: ${INVALID_ITEM}`,
            `${key} ${item(2)}: ${INVALID_ITEM}`,
          ]);
        });
      });
    }
  });

  // 四个 JSON 的 materials 都用 Material: 写错时整项只报一条, 位置在这一项上
  describe("materials", () => {
    const project = { id: "3f9a0c1e", title: "x", description: "x" };
    const lists = [
      {
        name: "project",
        read: (v: unknown) => readProject(put("project.json", { ...project, materials: v })),
      },
      {
        name: "card",
        read: (v: unknown) => readCard(put("card.json", { title: "x", materials: v })),
      },
      {
        name: "task",
        read: (v: unknown) => readTask(put("task.json", { title: "x", materials: v })),
      },
      { name: "version", read: (v: unknown) => readVersion(put("version.json", { materials: v })) },
    ];
    const wrong = [
      { name: "a string", value: "/abs/a.md" },
      { name: "the old { tag, text }", value: { tag: "原型", text: "/abs/a.md" } },
      { name: "no source", value: { description: "第 2 节" } },
      { name: "a blank source", value: { source: " " } },
      { name: "an empty description", value: { source: "/abs/a.md", description: "" } },
      { name: "an empty tag", value: { source: "/abs/a.md", tag: "" } },
      { name: "an unknown key", value: { source: "/abs/a.md", note: "x" } },
      { name: "two mistakes at once", value: { description: "", note: "x" } },
      { name: "a number", value: 1 },
    ];

    describe.each(lists)("$name", ({ read }) => {
      it("accepts a source alone and with a description, a tag or both", () => {
        const materials = [
          { source: "/abs/a.md" },
          { source: "/abs/a.md", description: "第 2 节" },
          { source: "/abs/a.md", tag: "原型" },
          { source: "/abs/a.md", description: "第 2 节", tag: "原型" },
        ];
        expect(read(materials).materials).toEqual(materials);
      });

      it.each(wrong)("rejects $name with one problem, on the item", ({ value }) => {
        expect(problemsOf(() => read([{ source: "ok" }, value]))).toEqual([
          `materials ${item(2)}: ${INVALID_MATERIAL}`,
        ]);
      });
    });

    it("writes the keys as source, description, tag and trims the values, whatever order they came in", () => {
      const file = join(dir, "card.json");
      writeCard(file, {
        title: "x",
        materials: [{ tag: " 原型 ", description: " 第 2 节 ", source: " a.md " }],
      });
      expect(JSON.stringify(JSON.parse(readFileSync(file, "utf8")).materials)).toBe(
        '[{"source":"a.md","description":"第 2 节","tag":"原型"}]',
      );
    });
  });

  // 类型断言运行时什么都不做, 只有 npx tsc -p test 会查
  describe("schema types", () => {
    it("ItemSchema matches the domain Item", () => {
      expectTypeOf<z.infer<typeof ItemSchema>>().toEqualTypeOf<Item>();
    });

    it("MaterialSchema matches the domain Material", () => {
      expectTypeOf<z.infer<typeof MaterialSchema>>().toEqualTypeOf<Material>();
      expectTypeOf<z.input<typeof MaterialSchema>>().toEqualTypeOf<Material>();
    });

    it("GateItemSchema matches the domain GateItem", () => {
      expectTypeOf<z.infer<typeof GateItemSchema>>().toEqualTypeOf<GateItem>();
    });
  });

  describe("task.json and version.json", () => {
    it("accepts a task with a title and verification", () => {
      const task = {
        title: "pool ls 的筛选: -t -e -s -i",
        verification: ["四个筛选可以叠加", "npm test 里 pool-ls.test.ts 全绿"],
      };
      expect(readTask(put("task.json", task))).toEqual(task);
    });

    it("rejects the old docs key in version.json", () => {
      expect(problemsOf(() => readVersion(put("version.json", { docs: ["a"] })))).toEqual([
        unknownField("docs"),
      ]);
    });

    it("checks the type of version fields", () => {
      expect(problemsOf(() => readVersion(put("version.json", { goal: 1 })))).toEqual([
        `goal: ${t("common.json.shouldBe", { type: t("common.json.type.string") })}`,
      ]);
    });

    it("rejects criteria written as one string", () => {
      expect(problemsOf(() => readVersion(put("version.json", { criteria: "能用就行" })))).toEqual([
        `criteria: ${t("common.json.shouldBe", { type: t("common.json.type.list") })}`,
      ]);
    });

    it("rejects the removed snapshots key in version.json", () => {
      expect(
        problemsOf(() => readVersion(put("version.json", { snapshots: ["https://x.y/z"] }))),
      ).toEqual([unknownField("snapshots")]);
    });
  });

  describe("reading files", () => {
    it("reports a missing file", () => {
      expect(problemsOf(() => readCard(join(dir, "card.json")))).toEqual([
        t("common.json.fileNotFound"),
      ]);
    });

    it("reports broken JSON", () => {
      expect(problemsOf(() => readCard(put("card.json", "{ title: ")))).toEqual([
        t("common.json.invalidJson", { message: parseError("{ title: ") }),
      ]);
    });
  });
});
