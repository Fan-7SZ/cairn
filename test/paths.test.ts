import { describe, expect, it } from "vitest";
import {
  cairnDataPaths,
  cairnPaths,
  cardPaths,
  globalDataPaths,
  guideFilePath,
  skillDir,
  taskPaths,
  versionPaths,
} from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";

describe("cairnPaths", () => {
  it("derives every top-level path from the project root", () => {
    expect(cairnPaths("/x")).toEqual({
      root: "/x",
      dir: "/x/.cairn",
      gitignore: "/x/.cairn/.gitignore",
      db: "/x/.cairn/cairn.db",
      project: "/x/.cairn/project.json",
      gateTemplate: "/x/.cairn/gate-template.json",
      cards: "/x/.cairn/cards",
      versions: "/x/.cairn/versions",
    });
  });

  it("rejects a relative root", () => {
    expect(() => cairnPaths("x")).toThrow(
      new Error(t("common.store.rootNotAbsolute", { root: "x" })),
    );
    expect(() => cairnPaths("./x")).toThrow(
      new Error(t("common.store.rootNotAbsolute", { root: "./x" })),
    );
  });
});

describe("skillDir", () => {
  it("puts a skill under the chosen platform's skill folder", () => {
    expect(skillDir("/x", "claude", "cairn-guide")).toBe("/x/.claude/skills/cairn-guide");
    expect(skillDir("/x", "codex", "cairn-plan")).toBe("/x/.agents/skills/cairn-plan");
    expect(skillDir("/x", "dsh", "cairn-plan")).toBe("/x/.dsh/skills/cairn-plan");
    expect(skillDir("/x", "antigravity", "cairn-plan")).toBe("/x/.agents/skills/cairn-plan");
    expect(skillDir("/x", "agents", "cairn-plan")).toBe("/x/.agents/skills/cairn-plan");
  });
});

describe("guideFilePath", () => {
  it("puts Claude Code's guide file under the project root", () => {
    expect(guideFilePath("/x", "claude")).toBe("/x/CLAUDE.md");
  });

  it("puts the guide file of Codex, dsh, Antigravity and the other platforms under the project root", () => {
    expect(guideFilePath("/x", "codex")).toBe("/x/AGENTS.md");
    expect(guideFilePath("/x", "dsh")).toBe("/x/AGENTS.md");
    expect(guideFilePath("/x", "antigravity")).toBe("/x/AGENTS.md");
    expect(guideFilePath("/x", "agents")).toBe("/x/AGENTS.md");
  });
});

describe("cairnDataPaths", () => {
  it("puts the project's data under <home>/.cairn_data/<id>/", () => {
    expect(cairnDataPaths("/h", "0123abcd")).toEqual({
      dir: "/h/.cairn_data/0123abcd",
      configure: "/h/.cairn_data/0123abcd/configure.json",
      web: "/h/.cairn_data/0123abcd/web.json",
    });
  });

  it("rejects a relative home", () => {
    expect(() => cairnDataPaths("h", "0123abcd")).toThrow(
      new Error(t("common.store.homeNotAbsolute", { home: "h" })),
    );
  });
});

describe("globalDataPaths", () => {
  it("puts the shared files right under <home>/.cairn_data/", () => {
    expect(globalDataPaths("/h")).toEqual({
      dir: "/h/.cairn_data",
      configure: "/h/.cairn_data/configure.json",
      web: "/h/.cairn_data/web.json",
    });
  });

  it("rejects a relative home", () => {
    expect(() => globalDataPaths("h")).toThrow(
      new Error(t("common.store.homeNotAbsolute", { home: "h" })),
    );
  });
});

describe("cardPaths", () => {
  it("derives the card directory, card.json, checks/ and tasks/", () => {
    expect(cardPaths("/x", "C1")).toEqual({
      dir: "/x/.cairn/cards/C1",
      json: "/x/.cairn/cards/C1/card.json",
      checks: "/x/.cairn/cards/C1/checks",
      tasks: "/x/.cairn/cards/C1/tasks",
    });
  });

  it("rejects a relative root", () => {
    expect(() => cardPaths("x", "C1")).toThrow(
      new Error(t("common.store.rootNotAbsolute", { root: "x" })),
    );
  });
});

describe("taskPaths", () => {
  it("derives the task directory, its three fixed files and checks/", () => {
    expect(taskPaths("/x", "C1", "T7")).toEqual({
      dir: "/x/.cairn/cards/C1/tasks/T7",
      json: "/x/.cairn/cards/C1/tasks/T7/task.json",
      handoff: "/x/.cairn/cards/C1/tasks/T7/handoff.md",
      implementation: "/x/.cairn/cards/C1/tasks/T7/implementation.md",
      checks: "/x/.cairn/cards/C1/tasks/T7/checks",
    });
  });
});

describe("versionPaths", () => {
  it("derives the version directory, its three fixed files and checks/", () => {
    expect(versionPaths("/x", "0.1.0")).toEqual({
      dir: "/x/.cairn/versions/0.1.0",
      json: "/x/.cairn/versions/0.1.0/version.json",
      gates: "/x/.cairn/versions/0.1.0/gates.json",
      release: "/x/.cairn/versions/0.1.0/release.md",
      checks: "/x/.cairn/versions/0.1.0/checks",
    });
  });
});
