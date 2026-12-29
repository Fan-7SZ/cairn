import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { cairnPaths } from "../src/store/paths.ts";
import { readProject, writeProject } from "../src/store/schemas/project.ts";
import { t } from "../src/utils/i18n.ts";
import { cairn } from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { errorLine, failed, ok } from "./utils/result.ts";

describe("project", () => {
  let fakeProject: FakeProject;

  beforeEach(() => {
    fakeProject = fakeInit({ title: "cairn", description: "面向独立开发者的项目管理工具" });
  });

  afterEach(() => {
    fakeProject.cleanup();
  });

  function setMaterials(materials: ReturnType<typeof readProject>["materials"]) {
    const file = cairnPaths(fakeProject.root).project;
    writeProject(file, { ...readProject(file), materials });
  }

  describe("show", () => {
    it("prints the name, the description and an empty materials hint", async () => {
      const { stdout, status } = await cairn(fakeProject.root, "project", "show");
      expect(status).toBe(0);
      expect(stdout).toBe(
        [
          "cairn",
          "面向独立开发者的项目管理工具",
          "",
          t("project.show.productDocs"),
          "-".repeat(80),
          t("project.show.noMaterials"),
          "",
        ].join("\n"),
      );
    });

    it("shows materials as stored: relative paths and links unchanged, [tag] before the source, the description after it", async () => {
      setMaterials([
        { source: "project/docs/spec.md", tag: "规范" },
        { source: "/nowhere/plan.md" },
        { source: "https://www.notion.so/xxx", description: "价格一节", tag: "竞品调研" },
      ]);
      const { stdout, status } = await cairn(fakeProject.root, "project", "show");
      expect(status).toBe(0);
      expect(stdout).toBe(
        [
          "cairn",
          "面向独立开发者的项目管理工具",
          "",
          t("project.show.productDocs"),
          "-".repeat(80),
          "1  [规范] project/docs/spec.md",
          "2  /nowhere/plan.md",
          "3  [竞品调研] https://www.notion.so/xxx 价格一节",
          "",
        ].join("\n"),
      );
    });

    it("left-aligns the numbers", async () => {
      setMaterials(Array.from({ length: 10 }, (_, i) => ({ source: `m${i + 1}` })));
      const lines = (await cairn(fakeProject.root, "project", "material", "ls")).stdout.split("\n");
      expect(lines[0]).toBe("1   m1");
      expect(lines[9]).toBe("10  m10");
    });

    it("works from a nested directory", async () => {
      const nested = join(fakeProject.root, "project", "src");
      mkdirSync(nested, { recursive: true });
      const { stdout, status } = await cairn(nested, "project", "show");
      expect(status).toBe(0);
      expect(stdout.startsWith("cairn\n")).toBe(true);
    });

    it("fails outside a project folder", async () => {
      const { stderr, status } = await cairn(fakeProject.base, "project", "show");
      expect(status).toBe(1);
      expect(stderr).toBe(
        `${errorLine(t("common.store.notProject", { from: fakeProject.base }))}\n`,
      );
    });

    it("reports what is wrong with project.json", async () => {
      const file = cairnPaths(fakeProject.root).project;
      writeFileSync(
        file,
        JSON.stringify({ description: "x", materials: [{ path: "a", note: "b" }] }),
      );
      expect(await cairn(fakeProject.root, "project", "show")).toEqual(
        failed(
          [
            t("common.invalidFile", { file }),
            `id: ${t("common.json.required")}`,
            `title: ${t("common.json.required")}`,
            `materials ${t("common.json.item", { number: 1 })}: ${t("common.json.invalidMaterial")}`,
          ].join("\n"),
        ),
      );
    });
  });

  describe("id", () => {
    it("refuses to run when project.json has no id", async () => {
      const file = cairnPaths(fakeProject.root).project;
      const { id: _, ...rest } = readProject(file);
      writeFileSync(file, JSON.stringify(rest));
      expect(await cairn(fakeProject.root, "project", "show")).toEqual(
        failed(`${t("common.invalidFile", { file })}\nid: ${t("common.json.required")}`),
      );
    });
  });

  describe("material", () => {
    function project() {
      return readProject(cairnPaths(fakeProject.root).project);
    }
    function materials() {
      return project().materials;
    }
    const material = async (...args: string[]) =>
      await cairn(fakeProject.root, "project", "material", ...args);
    /** 一项都没有时的提示 */
    const EMPTY = t("common.material.empty", { command: "project material add" });

    it("ls lists the materials with numbers", async () => {
      setMaterials([{ source: "https://x.y", tag: "n" }, { source: "a.md" }]);
      expect(await material("ls")).toEqual(ok("1  [n] https://x.y\n2  a.md\n"));
    });

    it("ls lists nothing with the hint", async () => {
      expect(await material("ls")).toEqual(ok(`${EMPTY}\n`));
    });

    it("add stores what is typed, as typed, from any directory, and prints the list", async () => {
      const cwd = join(fakeProject.root, "project");
      mkdirSync(cwd, { recursive: true });
      const first = await cairn(cwd, "project", "material", "add", "docs/spec.md", "--tag", "规范");
      expect(first).toEqual(ok("1  [规范] docs/spec.md\n"));
      const second = await cairn(cwd, "project", "material", "add", "notion.so/xxx");
      expect(second.stdout).toBe("1  [规范] docs/spec.md\n2  notion.so/xxx\n");
      await cairn(cwd, "project", "material", "add", "../a.md");
      await cairn(cwd, "project", "material", "add", "https://www.notion.so/y", "--tag", "调研");
      expect(materials()).toEqual([
        { source: "docs/spec.md", tag: "规范" },
        { source: "notion.so/xxx" },
        { source: "../a.md" },
        { source: "https://www.notion.so/y", tag: "调研" },
      ]);
    }, 40_000);

    it("an empty --tag on add stores no tag", async () => {
      expect((await material("add", "a.md", "--tag", "")).stdout).toBe("1  a.md\n");
      expect(materials()).toEqual([{ source: "a.md" }]);
    });

    it("modify with the source only keeps the tag", async () => {
      setMaterials([{ source: "a.md", tag: "规范" }]);
      expect(await material("modify", "1", "../b.md")).toEqual(ok("1  [规范] ../b.md\n"));
      expect(materials()).toEqual([{ source: "../b.md", tag: "规范" }]);
    });

    it("modify with --tag only keeps the source, also on an item without a tag", async () => {
      setMaterials([{ source: "a.md", tag: "规范" }, { source: "https://b" }]);
      expect((await material("modify", "1", "--tag", "规则")).stdout).toBe(
        "1  [规则] a.md\n2  https://b\n",
      );
      expect((await material("modify", "2", "--tag", "链接")).stdout).toBe(
        "1  [规则] a.md\n2  [链接] https://b\n",
      );
      expect(materials()).toEqual([
        { source: "a.md", tag: "规则" },
        { source: "https://b", tag: "链接" },
      ]);
    });

    it('modify with --tag "" drops the tag', async () => {
      setMaterials([{ source: "a.md", tag: "规范" }]);
      expect((await material("modify", "1", "--tag", "")).stdout).toBe("1  a.md\n");
      expect(materials()).toEqual([{ source: "a.md" }]);
    });

    it("modify with both replaces both", async () => {
      setMaterials([{ source: "a.md" }]);
      expect((await material("modify", "1", "https://c", "--tag", "c")).stdout).toBe(
        "1  [c] https://c\n",
      );
      expect(materials()).toEqual([{ source: "https://c", tag: "c" }]);
    });

    it("rm removes by number, renumbers the rest, keeps id, title and description", async () => {
      setMaterials([{ source: "https://a" }, { source: "https://b", tag: "b" }]);
      expect((await material("rm", "1")).stdout).toBe("1  [b] https://b\n");
      expect(project()).toEqual({
        id: FAKE_ID,
        title: "cairn",
        description: "面向独立开发者的项目管理工具",
        materials: [{ source: "https://b", tag: "b" }],
      });
    });

    it("removing the last one writes [] and prints the hint", async () => {
      setMaterials([{ source: "https://a" }]);
      expect((await material("rm", "1")).stdout).toBe(`${EMPTY}\n`);
      expect(project().materials).toEqual([]);
      expect(readFileSync(cairnPaths(fakeProject.root).project, "utf8")).toContain(
        '"materials": []',
      );
    });

    it("mv moves an item so that it ends up at --to, and prints the list", async () => {
      setMaterials([{ source: "a" }, { source: "b", tag: "t" }, { source: "c" }]);
      expect(await material("mv", "3", "--to", "1")).toEqual(ok("1  c\n2  a\n3  [t] b\n"));
      expect((await material("mv", "1", "--to", "3")).stdout).toBe("1  a\n2  [t] b\n3  c\n");
      expect(materials()).toEqual([{ source: "a" }, { source: "b", tag: "t" }, { source: "c" }]);
    });

    it("keeps every error message word for word and leaves the file alone", async () => {
      setMaterials([{ source: "https://a" }, { source: "https://b" }]);
      const before = project();
      const notFound = (number: string) =>
        failed(t("common.items.itemNotFound", { number, range: "1-2", total: 2 }));
      const notPositive = failed(
        t("common.list.positiveInteger", { flag: "--to", placeholder: "<position>" }),
      );
      expect(await material("rm", "5")).toEqual(notFound("5"));
      expect(await material("modify", "x", "--tag", "t")).toEqual(notFound("x"));
      expect(await material("mv", "5", "--to", "1")).toEqual(notFound("5"));
      expect(await material("modify", "1")).toEqual(failed(t("common.material.modifyNeedsChange")));
      expect(await material("mv", "1")).toEqual(
        failed(t("common.list.moveNeedsTo", { shape: "<no>" })),
      );
      expect(await material("mv", "1", "--to", "x")).toEqual(notPositive);
      expect(await material("mv", "1", "--to", "0")).toEqual(notPositive);
      expect(await material("mv", "1", "--to", "9")).toEqual(
        failed(t("common.items.positionOutOfRange", { position: 9, range: "1-2" })),
      );
      expect(project()).toEqual(before);
    }, 40_000);

    it("checks the arguments before opening the project", async () => {
      // 没有 .cairn/ 的目录: 先报参数, 不报找不到项目
      const outside = mkdtempSync(join(tmpdir(), "cairn-no-project-"));
      try {
        expect((await cairn(outside, "project", "material", "modify", "1")).stderr).toBe(
          `${errorLine(t("common.material.modifyNeedsChange"))}\n`,
        );
        expect((await cairn(outside, "project", "material", "mv", "1")).stderr).toBe(
          `${errorLine(t("common.list.moveNeedsTo", { shape: "<no>" }))}\n`,
        );
      } finally {
        rmSync(outside, { recursive: true, force: true });
      }
    });

    it("refuses the old flags: no aliases", async () => {
      setMaterials([{ source: "https://a" }]);
      const before = project();
      const unknown = (flag: string) => ({
        stdout: "",
        stderr: `error: unknown option '${flag}'\n`,
        status: 1,
      });
      expect(await material("--add", "b.md")).toEqual(unknown("--add"));
      expect(await material("--modify", "1", "b.md")).toEqual(unknown("--modify"));
      expect(await material("--rm", "1")).toEqual(unknown("--rm"));
      expect(project()).toEqual(before);
    });
  });

  describe("help", () => {
    it("lists only show, set, material and edit", async () => {
      const { stdout } = await cairn(fakeProject.root, "project", "--help");
      const commands = stdout
        .split("Commands:")[1]
        .split("\n")
        // 命令行缩进两格, 折行的描述缩进更深
        .filter((line) => /^ {2}\S/.test(line))
        .map((line) => line.trim().split(" ")[0]);
      expect(commands).toEqual(["show", "set", "material", "edit", "help"]);
    });

    it("describes material and its five actions in lowercase english, without an owner", async () => {
      // commander 按 80 列折行, 空白合成一个再比
      const help = async (...args: string[]) =>
        (await cairn(fakeProject.root, "project", "material", ...args, "--help")).stdout.replace(
          /\s+/g,
          " ",
        );
      const group = await help();
      expect(group).toContain("Usage: cairn project material [options] [command]");
      expect(group).toContain(t("project.help.materials"));
      expect(await help("ls")).toContain("Usage: cairn project material ls [options]");
      expect(await help("add")).toContain("Usage: cairn project material add [options] <source>");
      expect(await help("add")).toContain(`--tag <tag> ${t("common.list.help.tag")}`);
      expect(await help("modify")).toContain(
        "Usage: cairn project material modify [options] <no> [source]",
      );
      expect(await help("modify")).toContain(`--tag <tag> ${t("common.list.help.modifyTag")}`);
      expect(await help("rm")).toContain("Usage: cairn project material rm [options] <no>");
      expect(await help("mv")).toContain("Usage: cairn project material mv [options] <no>");
      expect(await help("mv")).toContain(`--to <position> ${t("common.list.help.position")}`);
    }, 40_000);
  });
});
