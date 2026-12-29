import { afterEach, describe, expect, it } from "vitest";
import {
  guideFileOf,
  PLATFORM_CHOICES,
  PLATFORMS,
  platformName,
  skillsDirOf,
} from "../src/domain/platform.ts";
import { initI18n } from "../src/utils/i18n.ts";

describe("PLATFORM_CHOICES", () => {
  it("lists Claude Code, Codex, dsh, Antigravity, other platforms and none, in this order", () => {
    expect(PLATFORM_CHOICES).toEqual(["claude", "codex", "dsh", "antigravity", "agents", "none"]);
  });

  it("is the platforms with files, then none", () => {
    expect(PLATFORMS).toEqual(["claude", "codex", "dsh", "antigravity", "agents"]);
  });
});

// 显示名按产品层写死, 不从译文里取
describe("platformName", () => {
  afterEach(() => {
    initI18n("en");
  });

  it("names every choice in English", () => {
    expect(PLATFORM_CHOICES.map(platformName)).toEqual([
      "Claude Code",
      "Codex",
      "dsh",
      "Antigravity",
      "Other platforms",
      "None",
    ]);
  });

  it("names every choice in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    expect(PLATFORM_CHOICES.map(platformName)).toEqual([
      "Claude Code",
      "Codex",
      "dsh",
      "Antigravity",
      "其他平台",
      "不使用",
    ]);
  });
});

describe("skillsDirOf", () => {
  it("gives Claude Code's skill folder, relative to the project root", () => {
    expect(skillsDirOf("claude")).toBe(".claude/skills");
  });

  it("gives Codex, Antigravity and the other platforms the same skill folder, relative to the project root", () => {
    expect(skillsDirOf("codex")).toBe(".agents/skills");
    expect(skillsDirOf("antigravity")).toBe(".agents/skills");
    expect(skillsDirOf("agents")).toBe(".agents/skills");
  });

  it("gives dsh its own skill folder, relative to the project root", () => {
    expect(skillsDirOf("dsh")).toBe(".dsh/skills");
  });
});

describe("guideFileOf", () => {
  it("gives Claude Code's guide file, relative to the project root", () => {
    expect(guideFileOf("claude")).toBe("CLAUDE.md");
  });

  it("gives Codex, dsh, Antigravity and the other platforms the same guide file, relative to the project root", () => {
    expect(guideFileOf("codex")).toBe("AGENTS.md");
    expect(guideFileOf("dsh")).toBe("AGENTS.md");
    expect(guideFileOf("antigravity")).toBe("AGENTS.md");
    expect(guideFileOf("agents")).toBe("AGENTS.md");
  });
});
