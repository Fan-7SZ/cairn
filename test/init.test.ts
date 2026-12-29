import { execFileSync } from "node:child_process";
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import stringWidth from "string-width";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_PLATFORM, languageOptions, platformOptions } from "../src/cli/prompts/init.ts";
import { renderInitNext, renderInitResult } from "../src/cli/render/init.ts";
import type { Platform, PlatformChoice } from "../src/domain/platform.ts";
import { checkInitTarget, initProject, newProjectId } from "../src/services/init.ts";
import { readProject } from "../src/store/schemas/project.ts";
import { initI18n, type Language, t } from "../src/utils/i18n.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";

/** 夹具: 真的 git 仓库; 不依赖全局 git 配置, 输出不打到测试里 */
function git(cwd: string, ...args: string[]): string {
  return execFileSync(
    "git",
    ["-c", "init.defaultBranch=main", "-c", "user.name=t", "-c", "user.email=t@t", ...args],
    { cwd, stdio: "pipe", encoding: "utf8" },
  );
}

/** 在 dir 建一个有一个提交的仓库 (worktree add 之前要有提交) */
function initRepo(dir: string): void {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  git(dir, "commit", "-q", "--allow-empty", "-m", "init");
}

describe("checkInitTarget", () => {
  // macOS 的 tmpdir 是符号链接, git 写进 .git 文件的是真实路径; 夹具一开始就用真实路径
  let base: string;

  beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), "cairn-init-")));
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  it("allows an empty folder", () => {
    expect(() => checkInitTarget(base)).not.toThrow();
  });

  it("allows a folder that already has files and hidden folders", () => {
    writeFileSync(join(base, "README.md"), "");
    mkdirSync(join(base, "src"));
    mkdirSync(join(base, ".claude"));
    expect(() => checkInitTarget(base)).not.toThrow();
  });

  it("allows the main worktree of a git repository", () => {
    const repo = join(base, "repo");
    initRepo(repo);
    mkdirSync(join(repo, "apps"));
    expect(() => checkInitTarget(repo)).not.toThrow();
    expect(() => checkInitTarget(join(repo, "apps"))).not.toThrow();
  });

  it("allows a folder whose parent is already a cairn project", () => {
    mkdirSync(join(base, ".cairn"));
    mkdirSync(join(base, "inner"));
    expect(() => checkInitTarget(join(base, "inner"))).not.toThrow();
  });

  it("refuses a folder that already has .cairn", () => {
    mkdirSync(join(base, ".cairn"));
    expect(() => checkInitTarget(base)).toThrow(new Error(t("init.alreadyExists", { root: base })));
  });

  it("refuses a linked worktree and points to the same place in the main worktree", () => {
    const repo = join(base, "repo");
    const wt = join(base, "wt");
    initRepo(repo);
    git(repo, "worktree", "add", "-q", wt);
    mkdirSync(join(wt, "apps", "web"), { recursive: true });
    expect(() => checkInitTarget(wt)).toThrow(
      new Error(t("init.insideWorktree", { target: repo })),
    );
    expect(() => checkInitTarget(join(wt, "apps", "web"))).toThrow(
      new Error(t("init.insideWorktree", { target: join(repo, "apps", "web") })),
    );
  });

  it("checks the worktree before .cairn", () => {
    const repo = join(base, "repo");
    const wt = join(base, "wt");
    initRepo(repo);
    git(repo, "worktree", "add", "-q", wt);
    mkdirSync(join(wt, ".cairn"));
    expect(() => checkInitTarget(wt)).toThrow(
      new Error(t("init.insideWorktree", { target: repo })),
    );
  });
});

describe("newProjectId", () => {
  let home: string;

  beforeEach(() => {
    home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  });

  afterEach(() => {
    rmSync(home, { recursive: true, force: true });
  });

  it("generates 8 lowercase hex digits", () => {
    expect(newProjectId(home)).toMatch(/^[0-9a-f]{8}$/);
  });

  it("draws again while <home>/.cairn_data/<id>/ already exists", () => {
    mkdirSync(join(home, ".cairn_data", "aaaaaaaa"), { recursive: true });
    mkdirSync(join(home, ".cairn_data", "bbbbbbbb"), { recursive: true });
    const draws = ["aaaaaaaa", "bbbbbbbb", "cccccccc"];
    expect(newProjectId(home, () => draws.shift() as string)).toBe("cccccccc");
    expect(draws).toEqual([]);
  });
});

describe("initProject", () => {
  let dir: string;
  let home: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "cairn-init-"));
    home = mkdtempSync(join(tmpdir(), "cairn-home-"));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
    rmSync(home, { recursive: true, force: true });
  });

  const SKILLS = [
    "cairn-guide",
    "cairn-refine",
    "cairn-spike",
    "cairn-plan",
    "cairn-dispatch",
    "cairn-implement",
    "cairn-verify",
    "cairn-version-check",
  ];

  /** 每个平台在项目文件夹里的目录和说明文件, 写死, 不从代码里取 */
  const LAYOUT = {
    claude: { folder: ".claude", guide: "CLAUDE.md", other: [".agents", ".dsh", "AGENTS.md"] },
    codex: { folder: ".agents", guide: "AGENTS.md", other: [".claude", ".dsh", "CLAUDE.md"] },
    dsh: { folder: ".dsh", guide: "AGENTS.md", other: [".claude", ".agents", "CLAUDE.md"] },
    antigravity: {
      folder: ".agents",
      guide: "AGENTS.md",
      other: [".claude", ".dsh", "CLAUDE.md"],
    },
    agents: { folder: ".agents", guide: "AGENTS.md", other: [".claude", ".dsh", "CLAUDE.md"] },
  } as const;

  const PLATFORMS = ["claude", "codex", "dsh", "antigravity", "agents"] as const;

  /** 八个 skill 都是新建的 (项目里一个都没有) */
  const ALL_CREATE = SKILLS.map((name) => ({ name, placed: "create" }));

  /** 八个 skill 都已经在, 都跳过 */
  const ALL_SKIP = SKILLS.map((name) => ({ name, placed: "skip" }));

  /** 只有 skip 里的跳过, 其余新建 */
  function skipOnly(...skip: string[]) {
    return SKILLS.map((name) => ({ name, placed: skip.includes(name) ? "skip" : "create" }));
  }

  /** 中文模板里的一个文件; 除了看项目语言的那几条, 用例都选中文 */
  function template(platform: Platform, path: string): string {
    return readFileSync(
      new URL(`../src/templates/zh-CN/${platform}/${path}`, import.meta.url),
      "utf8",
    );
  }

  /** 目录下每个文件的相对路径和内容 */
  function tree(root: string): Record<string, string> {
    const files = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((path) => statSync(join(root, path)).isFile())
      .sort();
    return Object.fromEntries(files.map((path) => [path, readFileSync(join(root, path), "utf8")]));
  }

  /** 一个中文 skill 模板目录 */
  function skillTemplateDir(platform: Platform, name: string): string {
    return fileURLToPath(
      new URL(`../src/templates/zh-CN/${platform}/skills/${name}/`, import.meta.url),
    );
  }

  /** 一个 skill 模板目录下每个文件的相对路径和内容 */
  function skillTemplate(platform: Platform, name: string): Record<string, string> {
    return tree(skillTemplateDir(platform, name));
  }

  /** 四个问题的回答, 项目语言选中文 */
  function answers(platform: PlatformChoice) {
    return { title: "t", description: "d", platform, language: "zh-CN" as const };
  }

  /** 和命令层一样: 问完四题直接写盘 */
  function init(platform: PlatformChoice) {
    return initProject(dir, answers(platform), home);
  }

  /** 跑 init, 返回抛出的错; 不抛就让用例失败 */
  function initError(platform: PlatformChoice): unknown {
    try {
      init(platform);
    } catch (error) {
      return error;
    }
    throw new Error("initProject did not throw");
  }

  /** .cairn/ 建好了, 用户目录里有且只有这个项目的配置 */
  function expectCairnBuilt(): void {
    expect(readFileSync(join(dir, ".cairn", ".gitignore"), "utf8")).toBe("*\n");
    const { id } = readProject(join(dir, ".cairn", "project.json"));
    expect(readdirSync(join(home, ".cairn_data"))).toEqual([id]);
    expect(readdirSync(join(home, ".cairn_data", id))).toEqual(["configure.json"]);
  }

  /** 文字里 start 标记行有几行 (cairn 一节有几份) */
  function sections(text: string): number {
    return text.split("\n").filter((line) => line === "<!-- cairn:start -->").length;
  }

  it("builds only .cairn and the config under home when None is chosen", () => {
    expect(init("none")).toEqual({ root: dir, platform: "none", skills: [], guide: null });
    expect(readdirSync(dir)).toEqual([".cairn"]);
    expect(readdirSync(join(dir, ".cairn")).sort()).toEqual([
      ".gitignore",
      "cairn.db",
      "cards",
      "gate-template.json",
      "project.json",
      "versions",
    ]);
    expectCairnBuilt();
  });

  for (const platform of PLATFORMS) {
    const { folder, guide, other } = LAYOUT[platform];

    it(`creates the ${platform} skills and ${guide} next to .cairn in an empty folder`, () => {
      expect(init(platform)).toEqual({ root: dir, platform, skills: ALL_CREATE, guide: "create" });
      expect(readdirSync(dir).sort()).toEqual([".cairn", folder, guide].sort());
      for (const name of other) {
        expect(existsSync(join(dir, name))).toBe(false);
      }
      expect(readdirSync(join(dir, folder))).toEqual(["skills"]);
      expect(readdirSync(join(dir, folder, "skills")).sort()).toEqual([...SKILLS].sort());
      for (const name of SKILLS) {
        expect(tree(join(dir, folder, "skills", name))).toEqual(skillTemplate(platform, name));
      }
      expect(readFileSync(join(dir, guide), "utf8")).toBe(template(platform, "guide.md"));
      expectCairnBuilt();
    });
  }

  it("copies the five versions from different templates", () => {
    const guides = PLATFORMS.map((platform) => template(platform, "guide.md"));
    const skills = PLATFORMS.map((platform) => skillTemplate(platform, "cairn-guide")["SKILL.md"]);
    expect(new Set(guides).size).toBe(5);
    expect(new Set(skills).size).toBe(5);
  });

  it("writes a new id into project.json, the project language and the platform into configure.json under home", () => {
    init("none");
    const project = readProject(join(dir, ".cairn", "project.json"));
    expect(project).toEqual({ id: project.id, title: "t", description: "d", materials: [] });
    expect(project.id).toMatch(/^[0-9a-f]{8}$/);
    expect(readdirSync(join(home, ".cairn_data"))).toEqual([project.id]);
    expect(readdirSync(join(home, ".cairn_data", project.id))).toEqual(["configure.json"]);
    expect(readFileSync(join(home, ".cairn_data", project.id, "configure.json"), "utf8")).toBe(
      '{\n  "language": "zh-CN",\n  "platform": "none"\n}\n',
    );
  });

  // 选 None 也问项目语言, 回答照样写进项目的 configure.json
  for (const [platform, language] of [
    ["none", "en"],
    ["claude", "en"],
    ["codex", "zh-CN"],
    ["dsh", "en"],
    ["antigravity", "zh-CN"],
    ["agents", "zh-CN"],
  ] as const) {
    it(`writes the answered project language ${language} and the platform ${platform}`, () => {
      initProject(dir, { title: "t", description: "d", platform, language }, home);
      const { id } = readProject(join(dir, ".cairn", "project.json"));
      expect(readFileSync(join(home, ".cairn_data", id, "configure.json"), "utf8")).toBe(
        `{\n  "language": "${language}",\n  "platform": "${platform}"\n}\n`,
      );
    });
  }

  it("leaves other projects' data under home alone", () => {
    const other = join(home, ".cairn_data", "0123abcd");
    mkdirSync(other, { recursive: true });
    writeFileSync(join(other, "configure.json"), '{"commands":{"card pick":"ask"}}');
    init("none");
    const { id } = readProject(join(dir, ".cairn", "project.json"));
    expect(readdirSync(join(home, ".cairn_data")).sort()).toEqual(["0123abcd", id].sort());
    expect(readFileSync(join(other, "configure.json"), "utf8")).toBe(
      '{"commands":{"card pick":"ask"}}',
    );
  });

  it("names each skill after its folder in every version", () => {
    for (const platform of PLATFORMS) {
      for (const name of SKILLS) {
        expect(template(platform, `skills/${name}/SKILL.md`)).toMatch(
          new RegExp(`^---\nname: ${name}\n`),
        );
      }
    }
  });

  it("keeps every guide template a short cairn section without placeholders", () => {
    const claude = template("claude", "guide.md");
    const codex = template("codex", "guide.md");
    const dsh = template("dsh", "guide.md");
    const antigravity = template("antigravity", "guide.md");
    const agents = template("agents", "guide.md");
    expect(claude.startsWith("<!-- cairn:start -->\n## cairn\n\n")).toBe(true);
    expect(
      claude.endsWith("`/cairn-version-check <version>`：检查、发布版本\n<!-- cairn:end -->\n"),
    ).toBe(true);
    expect(codex.startsWith("<!-- cairn:start -->\n## cairn\n\n")).toBe(true);
    expect(codex.endsWith("的 SKILL.md，再往下做\n<!-- cairn:end -->\n")).toBe(true);
    expect(dsh.startsWith("<!-- cairn:start -->\n## cairn\n\n")).toBe(true);
    expect(dsh.endsWith("正在用的 skill 和 `cairn-guide`，再往下做\n<!-- cairn:end -->\n")).toBe(
      true,
    );
    expect(antigravity.startsWith("<!-- cairn:start -->\n## cairn\n\n")).toBe(true);
    expect(antigravity.endsWith("的 SKILL.md，再往下做\n<!-- cairn:end -->\n")).toBe(true);
    expect(agents.startsWith("<!-- cairn:start -->\n## cairn\n\n")).toBe(true);
    expect(agents.endsWith("`cairn-version-check`：检查、发布版本\n<!-- cairn:end -->\n")).toBe(
      true,
    );
    expect(claude).not.toContain("{{");
    expect(codex).not.toContain("{{");
    expect(dsh).not.toContain("{{");
    expect(antigravity).not.toContain("{{");
    expect(agents).not.toContain("{{");
  });

  // 说明文件存在、没有 start 行就追加
  it("appends the template after a blank line to an existing guide file", () => {
    writeFileSync(join(dir, "CLAUDE.md"), "# shop\n\nmine\n");
    expect(init("claude")).toEqual({
      root: dir,
      platform: "claude",
      skills: ALL_CREATE,
      guide: "append",
    });
    expect(readFileSync(join(dir, "CLAUDE.md"), "utf8")).toBe(
      `# shop\n\nmine\n\n${template("claude", "guide.md")}`,
    );
  });

  it("adds the missing newline before the blank line", () => {
    writeFileSync(join(dir, "AGENTS.md"), "# shop\n\nmine");
    expect(init("agents").guide).toBe("append");
    expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe(
      `# shop\n\nmine\n\n${template("agents", "guide.md")}`,
    );
  });

  it("writes just the template into an empty guide file and calls it append", () => {
    writeFileSync(join(dir, "AGENTS.md"), "");
    expect(init("agents").guide).toBe("append");
    expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe(template("agents", "guide.md"));
  });

  it("leaves an existing repository as it was and keeps .cairn out of git status", () => {
    git(dir, "init", "-q");
    mkdirSync(join(dir, "src"));
    writeFileSync(join(dir, "src", "index.ts"), "export {};\n");
    writeFileSync(join(dir, "package.json"), '{"name":"shop"}\n');
    writeFileSync(join(dir, ".gitignore"), "node_modules/\n");
    git(dir, "add", "-A");
    git(dir, "commit", "-q", "-m", "init");
    initProject(dir, { title: "shop", description: "d", platform: "claude", language: "en" }, home);
    expect(readFileSync(join(dir, "src", "index.ts"), "utf8")).toBe("export {};\n");
    expect(readFileSync(join(dir, "package.json"), "utf8")).toBe('{"name":"shop"}\n');
    expect(readFileSync(join(dir, ".gitignore"), "utf8")).toBe("node_modules/\n");
    expect(existsSync(join(dir, "project"))).toBe(false);
    expect(readFileSync(join(dir, ".cairn", ".gitignore"), "utf8")).toBe("*\n");
    const status = git(dir, "status", "--porcelain", "--untracked-files=all").split("\n");
    expect(status.filter((line) => line.includes(".cairn"))).toEqual([]);
    expect(status).toContain("?? .claude/skills/cairn-guide/SKILL.md");
    expect(status).toContain("?? CLAUDE.md");
  });

  for (const platform of PLATFORMS) {
    const { folder, guide } = LAYOUT[platform];

    /** 一个改过的 cairn-spike (多一个文件) 和一个不是 cairn 的 skill */
    function ownSkills(): { skills: string; own: string } {
      const skills = join(dir, folder, "skills");
      const own = join(skills, "cairn-spike");
      mkdirSync(join(own, "notes"), { recursive: true });
      writeFileSync(join(own, "SKILL.md"), "mine");
      writeFileSync(join(own, "notes", "a.md"), "a");
      mkdirSync(join(skills, "other"));
      writeFileSync(join(skills, "other", "SKILL.md"), "other");
      return { skills, own };
    }

    it(`skips an existing ${platform} skill folder without comparing and creates the rest`, () => {
      const { skills, own } = ownSkills();
      expect(init(platform)).toEqual({
        root: dir,
        platform,
        skills: skipOnly("cairn-spike"),
        guide: "create",
      });
      expect(tree(own)).toEqual({ "SKILL.md": "mine", [join("notes", "a.md")]: "a" });
      for (const name of SKILLS.filter((name) => name !== "cairn-spike")) {
        expect(tree(join(skills, name))).toEqual(skillTemplate(platform, name));
      }
      expect(tree(join(skills, "other"))).toEqual({ "SKILL.md": "other" });
      expect(readFileSync(join(dir, guide), "utf8")).toBe(template(platform, "guide.md"));
      expect(readdirSync(dir).sort()).toEqual([".cairn", folder, guide].sort());
      expectCairnBuilt();
    });

    /** 带标记、和模板不一样的一节, 前后各有用户自己的内容 */
    const MARKED =
      "# shop\n\nbefore\n\n<!-- cairn:start -->\n## cairn\n\nold\n<!-- cairn:end -->\n\nafter\n";

    it(`skips ${guide} with a cairn section that differs from the template`, () => {
      writeFileSync(join(dir, guide), MARKED);
      expect(init(platform)).toEqual({ root: dir, platform, skills: ALL_CREATE, guide: "skip" });
      expect(readFileSync(join(dir, guide), "utf8")).toBe(MARKED);
      for (const name of SKILLS) {
        expect(tree(join(dir, folder, "skills", name))).toEqual(skillTemplate(platform, name));
      }
      expectCairnBuilt();
    });

    it(`skips ${guide} with an unclosed cairn section and still succeeds`, () => {
      const original = "# shop\n\n<!-- cairn:start -->\n## cairn\n\nafter\n";
      writeFileSync(join(dir, guide), original);
      expect(init(platform)).toEqual({ root: dir, platform, skills: ALL_CREATE, guide: "skip" });
      expect(readFileSync(join(dir, guide), "utf8")).toBe(original);
      expectCairnBuilt();
    });

    // 只有不带标记的 ## cairn、只有 end、start 不独占一行, 都算没有 start 行
    for (const [what, original] of [
      ["a ## cairn without markers", "# shop\n\n## cairn\n\nold\n"],
      ["only the end marker", "# shop\n\n<!-- cairn:end -->\n"],
      ["the start marker inside a line", "# shop\n\nsee <!-- cairn:start --> here\n"],
    ] as const) {
      it(`appends a marked section to ${guide} with ${what}`, () => {
        writeFileSync(join(dir, guide), original);
        expect(init(platform)).toEqual({
          root: dir,
          platform,
          skills: ALL_CREATE,
          guide: "append",
        });
        expect(readFileSync(join(dir, guide), "utf8")).toBe(
          `${original}\n${template(platform, "guide.md")}`,
        );
        expectCairnBuilt();
      });
    }
  }

  // 和模板一样也只是跳过, 多出来的文件不删
  it("skips a skill folder that matches the template and keeps its extra files", () => {
    const own = join(dir, ".claude", "skills", "cairn-guide");
    cpSync(skillTemplateDir("claude", "cairn-guide"), own, { recursive: true });
    writeFileSync(join(own, "notes.md"), "mine");
    expect(init("claude").skills).toEqual(skipOnly("cairn-guide"));
    expect(tree(own)).toEqual({ ...skillTemplate("claude", "cairn-guide"), "notes.md": "mine" });
    expectCairnBuilt();
  });

  it("touches only the chosen platform's skills and guide file", () => {
    mkdirSync(join(dir, ".agents", "skills", "cairn-guide"), { recursive: true });
    writeFileSync(join(dir, ".agents", "skills", "cairn-guide", "SKILL.md"), "mine");
    writeFileSync(join(dir, "AGENTS.md"), "# mine\n");
    expect(init("claude")).toEqual({
      root: dir,
      platform: "claude",
      skills: ALL_CREATE,
      guide: "create",
    });
    expect(tree(join(dir, ".agents"))).toEqual({
      [join("skills", "cairn-guide", "SKILL.md")]: "mine",
    });
    expect(readFileSync(join(dir, "AGENTS.md"), "utf8")).toBe("# mine\n");
    expect(readdirSync(dir).sort()).toEqual([
      ".agents",
      ".cairn",
      ".claude",
      "AGENTS.md",
      "CLAUDE.md",
    ]);
  });

  it("refuses a guide file that is a directory and writes nothing", () => {
    for (const platform of PLATFORMS) {
      const target = join(dir, LAYOUT[platform].guide);
      mkdirSync(target);
      writeFileSync(join(target, "mine"), "mine");
      expect(initError(platform)).toEqual(new Error(t("init.guideIsDirectory", { path: target })));
      expect(readdirSync(dir)).toEqual([LAYOUT[platform].guide]);
      expect(readdirSync(target)).toEqual(["mine"]);
      expect(readFileSync(join(target, "mine"), "utf8")).toBe("mine");
      expect(readdirSync(home)).toEqual([]);
      rmSync(target, { recursive: true });
    }
  });

  it("follows a symlink to a directory when checking the guide file", () => {
    const real = join(home, "real");
    mkdirSync(real);
    symlinkSync(real, join(dir, "CLAUDE.md"));
    expect(initError("claude")).toEqual(
      new Error(t("init.guideIsDirectory", { path: join(dir, "CLAUDE.md") })),
    );
    expect(readdirSync(dir)).toEqual(["CLAUDE.md"]);
    expect(readdirSync(home)).toEqual(["real"]);
    expect(readdirSync(real)).toEqual([]);
  });

  it("checks only the chosen platform's guide file", () => {
    mkdirSync(join(dir, "CLAUDE.md"));
    expect(init("none")).toEqual({ root: dir, platform: "none", skills: [], guide: null });
    expect(readdirSync(dir).sort()).toEqual([".cairn", "CLAUDE.md"]);
    rmSync(join(dir, ".cairn"), { recursive: true });
    expect(init("agents")).toEqual({
      root: dir,
      platform: "agents",
      skills: ALL_CREATE,
      guide: "create",
    });
    expect(readdirSync(dir).sort()).toEqual([".agents", ".cairn", "AGENTS.md", "CLAUDE.md"]);
    expect(readdirSync(join(dir, "CLAUDE.md"))).toEqual([]);
  });

  it("fails on a read-only skill directory before .cairn, and a rerun works once fixed", () => {
    const skills = join(dir, ".claude", "skills");
    mkdirSync(join(skills, "mine"), { recursive: true });
    writeFileSync(join(dir, "CLAUDE.md"), "# shop\n");
    // .claude/skills/ 只读: 放第一个 skill 时就失败
    chmodSync(skills, 0o555);
    let error: unknown;
    try {
      error = initError("claude");
    } finally {
      chmodSync(skills, 0o755);
    }
    // 报错是 Node 自己的, 文案随 Node 版本变; 只认错误码和出错的路径
    expect(error).toMatchObject({ code: "EACCES" });
    expect((error as Error).message).toContain(`'${join(skills, "cairn-guide")}'`);
    expect(readdirSync(dir).sort()).toEqual([".claude", "CLAUDE.md"]);
    expect(readdirSync(skills)).toEqual(["mine"]);
    expect(readFileSync(join(dir, "CLAUDE.md"), "utf8")).toBe("# shop\n");
    expect(readdirSync(home)).toEqual([]);

    expect(() => checkInitTarget(dir)).not.toThrow();
    expect(init("claude")).toEqual({
      root: dir,
      platform: "claude",
      skills: ALL_CREATE,
      guide: "append",
    });
    expect(readdirSync(skills).sort()).toEqual([...SKILLS, "mine"].sort());
    for (const name of SKILLS) {
      expect(tree(join(skills, name))).toEqual(skillTemplate("claude", name));
    }
    const text = readFileSync(join(dir, "CLAUDE.md"), "utf8");
    expect(text).toBe(`# shop\n\n${template("claude", "guide.md")}`);
    expect(sections(text)).toBe(1);
    expectCairnBuilt();
  });

  it("fails on a read-only guide file after the skills, and a rerun skips them", () => {
    const guide = join(dir, "AGENTS.md");
    writeFileSync(guide, "# shop\n");
    // AGENTS.md 只读: 八个 skill 放好之后, 追加说明文件时失败
    chmodSync(guide, 0o444);
    let error: unknown;
    try {
      error = initError("agents");
    } finally {
      chmodSync(guide, 0o644);
    }
    expect(error).toMatchObject({ code: "EACCES" });
    expect(readdirSync(dir).sort()).toEqual([".agents", "AGENTS.md"]);
    for (const name of SKILLS) {
      expect(tree(join(dir, ".agents", "skills", name))).toEqual(skillTemplate("agents", name));
    }
    expect(readFileSync(guide, "utf8")).toBe("# shop\n");
    expect(readdirSync(home)).toEqual([]);

    expect(() => checkInitTarget(dir)).not.toThrow();
    expect(init("agents")).toEqual({
      root: dir,
      platform: "agents",
      skills: ALL_SKIP,
      guide: "append",
    });
    const text = readFileSync(guide, "utf8");
    expect(text).toBe(`# shop\n\n${template("agents", "guide.md")}`);
    expect(sections(text)).toBe(1);
    expectCairnBuilt();
  });
});

// 选项的文字按产品层写死, 不从译文里取
describe("platformOptions", () => {
  it("lists Claude Code, Codex, dsh, Antigravity, Other platforms with examples and None in this order, Claude Code by default", () => {
    expect(platformOptions()).toEqual([
      { value: "claude", label: "Claude Code" },
      { value: "codex", label: "Codex" },
      { value: "dsh", label: "dsh" },
      { value: "antigravity", label: "Antigravity" },
      { value: "agents", label: "Other platforms (Cursor, opencode, etc.)" },
      { value: "none", label: "None" },
    ]);
    expect(DEFAULT_PLATFORM).toBe("claude");
  });

  it("lists them in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    try {
      expect(platformOptions()).toEqual([
        { value: "claude", label: "Claude Code" },
        { value: "codex", label: "Codex" },
        { value: "dsh", label: "dsh" },
        { value: "antigravity", label: "Antigravity" },
        { value: "agents", label: "其他平台 (Cursor、opencode 等)" },
        { value: "none", label: "不使用" },
      ]);
    } finally {
      initI18n("en");
    }
  });
});

describe("languageOptions", () => {
  it("lists English and 简体中文, each in its own writing, whatever the output language", () => {
    const options = [
      { value: "en", label: "English" },
      { value: "zh-CN", label: "简体中文" },
    ];
    expect(languageOptions()).toEqual(options);
    initI18n("zh-CN");
    try {
      expect(languageOptions()).toEqual(options);
    } finally {
      initI18n("en");
    }
  });
});

/** 强制上色的 picocolors 下重新载入 render/init.ts (别的用例要不上色的输出); 用完由 afterEach 还原 */
async function coloredRender() {
  vi.resetModules();
  vi.doMock("picocolors", async (importOriginal) => {
    const pc = await importOriginal<typeof import("picocolors")>();
    return { default: pc.createColors(true) };
  });
  const render = await import("../src/cli/render/init.ts");
  const pc = (await import("picocolors")).default;
  return { ...render, pc };
}

/** 选了平台时的结果: 八个 skill 和说明文件各自的状态 */
function result(
  platform: Platform,
  skills: ("create" | "skip")[],
  guide: "create" | "append" | "skip",
) {
  const names = [
    "cairn-guide",
    "cairn-refine",
    "cairn-spike",
    "cairn-plan",
    "cairn-dispatch",
    "cairn-implement",
    "cairn-verify",
    "cairn-version-check",
  ];
  return {
    root: "/x",
    platform,
    skills: names.map((name, i) => ({ name, placed: skills[i] })),
    guide,
  };
}

const CREATE_ALL = [
  "create",
  "create",
  "create",
  "create",
  "create",
  "create",
  "create",
  "create",
] as const;

describe("renderInitResult", () => {
  afterEach(() => {
    vi.doUnmock("picocolors");
    vi.resetModules();
  });

  it("lists .cairn, the eight Claude Code skills and CLAUDE.md, flush left", () => {
    expect(renderInitResult(result("claude", [...CREATE_ALL], "create")).split("\n")).toEqual([
      "create  .cairn/",
      "create  .claude/skills/cairn-guide/",
      "create  .claude/skills/cairn-refine/",
      "create  .claude/skills/cairn-spike/",
      "create  .claude/skills/cairn-plan/",
      "create  .claude/skills/cairn-dispatch/",
      "create  .claude/skills/cairn-implement/",
      "create  .claude/skills/cairn-verify/",
      "create  .claude/skills/cairn-version-check/",
      "create  CLAUDE.md",
    ]);
  });

  it("marks a skipped skill and an appended guide file", () => {
    const skills = [
      "create",
      "create",
      "create",
      "skip",
      "create",
      "create",
      "create",
      "create",
    ] as const;
    expect(renderInitResult(result("claude", [...skills], "append")).split("\n")).toEqual([
      "create  .cairn/",
      "create  .claude/skills/cairn-guide/",
      "create  .claude/skills/cairn-refine/",
      "create  .claude/skills/cairn-spike/",
      "skip    .claude/skills/cairn-plan/",
      "create  .claude/skills/cairn-dispatch/",
      "create  .claude/skills/cairn-implement/",
      "create  .claude/skills/cairn-verify/",
      "create  .claude/skills/cairn-version-check/",
      "append  CLAUDE.md",
    ]);
  });

  it.each([
    ["codex", ".agents"],
    ["dsh", ".dsh"],
    ["antigravity", ".agents"],
    ["agents", ".agents"],
  ] as const)("uses AGENTS.md and the skill folder of %s, %s/skills", (platform, folder) => {
    const skills = [
      "skip",
      "create",
      "skip",
      "create",
      "create",
      "create",
      "skip",
      "create",
    ] as const;
    expect(renderInitResult(result(platform, [...skills], "skip")).split("\n")).toEqual([
      "create  .cairn/",
      `skip    ${folder}/skills/cairn-guide/`,
      `create  ${folder}/skills/cairn-refine/`,
      `skip    ${folder}/skills/cairn-spike/`,
      `create  ${folder}/skills/cairn-plan/`,
      `create  ${folder}/skills/cairn-dispatch/`,
      `create  ${folder}/skills/cairn-implement/`,
      `skip    ${folder}/skills/cairn-verify/`,
      `create  ${folder}/skills/cairn-version-check/`,
      "skip    AGENTS.md",
    ]);
  });

  it("lists only .cairn for None", () => {
    expect(renderInitResult({ root: "/x", platform: "none", skills: [], guide: null })).toBe(
      "create  .cairn/",
    );
  });

  it("colors only the status word: create and append green, skip yellow", async () => {
    const { renderInitResult: colored, pc } = await coloredRender();
    const skills = [
      "create",
      "skip",
      "create",
      "create",
      "create",
      "create",
      "create",
      "create",
    ] as const;
    expect(colored(result("agents", [...skills], "append")).split("\n")).toEqual([
      `${pc.green("create")}  .cairn/`,
      `${pc.green("create")}  .agents/skills/cairn-guide/`,
      `${pc.yellow("skip")}    .agents/skills/cairn-refine/`,
      `${pc.green("create")}  .agents/skills/cairn-spike/`,
      `${pc.green("create")}  .agents/skills/cairn-plan/`,
      `${pc.green("create")}  .agents/skills/cairn-dispatch/`,
      `${pc.green("create")}  .agents/skills/cairn-implement/`,
      `${pc.green("create")}  .agents/skills/cairn-verify/`,
      `${pc.green("create")}  .agents/skills/cairn-version-check/`,
      `${pc.green("append")}  AGENTS.md`,
    ]);
    expect(
      colored(result("claude", [...CREATE_ALL], "skip"))
        .split("\n")
        .at(-1),
    ).toBe(`${pc.yellow("skip")}    CLAUDE.md`);
    expect(pc.green("x")).toBe("\x1b[32mx\x1b[39m");
    expect(pc.yellow("x")).toBe("\x1b[33mx\x1b[39m");
  });
});

describe("renderInitNext", () => {
  afterEach(() => {
    vi.doUnmock("picocolors");
    vi.resetModules();
  });

  // 前三行是用户定稿, 后来用户改成顶格, <content> 改成 <source>; 命令和说明之间空 3 格, 说明都从第 38 列起
  const NEXT = [
    "Next:",
    "cairn project material add <source>   add a product material",
    'cairn box add "<title>"               add the first card',
    "or cairn project edit                 edit title, description and materials on a board",
  ];

  it("prints Next:, the three commands and cairn skill sync when a platform is chosen", () => {
    expect(renderInitNext(true).split("\n")).toEqual([
      ...NEXT,
      "cairn skill sync                      update skills to the latest templates",
    ]);
  });

  it("leaves out cairn skill sync for None", () => {
    expect(renderInitNext(false).split("\n")).toEqual(NEXT);
  });

  it("no longer has the Chinese heading or the open-VS-Code line", () => {
    expect(renderInitNext(true)).not.toContain("接下来");
    expect(renderInitNext(true)).not.toContain("在这个文件夹里打开 VS Code");
  });

  it("starts the descriptions at the same display column", () => {
    const [, material, box, edit, sync] = renderInitNext(true).split("\n");
    const column = (line: string, note: string) => stringWidth(line.slice(0, line.indexOf(note)));
    expect(column(material, t("init.next.material"))).toBe(38);
    expect(column(box, t("init.next.box"))).toBe(38);
    expect(column(edit, t("init.next.edit"))).toBe(38);
    expect(column(sync, t("init.next.sync"))).toBe(38);
  });

  it("bolds only the commands: not Next:, or, the padding or the descriptions", async () => {
    const { renderInitNext: colored, pc } = await coloredRender();
    const { bold } = pc;
    expect(colored(true).split("\n")).toEqual([
      "Next:",
      `${bold("cairn project material add <source>")}   add a product material`,
      `${bold('cairn box add "<title>"')}               add the first card`,
      `or ${bold("cairn project edit")}                 edit title, description and materials on a board`,
      `${bold("cairn skill sync")}                      update skills to the latest templates`,
    ]);
    expect(colored(false).split("\n")).toHaveLength(4);
    expect(bold("x")).toBe("\x1b[1mx\x1b[22m");
  });
});

// init 的四问: 伪终端跑真的 cairn init, 临时 HOME 的全局 configure.json 先写好输出语言
describe("init in a real terminal", () => {
  let base: string;
  let home: string;
  let dir: string;
  let term: PtyTerminal;

  const DOWN = "\x1b[B";
  const ENTER = "\r";

  /** 输出语言写成 language (测试进程跟着切), 在空文件夹 shop 里起 cairn init */
  function start(language: Language): void {
    initI18n(language);
    base = realpathSync(mkdtempSync(join(tmpdir(), "cairn-init-")));
    home = join(base, "home");
    mkdirSync(join(home, ".cairn_data"), { recursive: true });
    writeFileSync(join(home, ".cairn_data", "configure.json"), JSON.stringify({ language }));
    dir = join(base, "shop");
    mkdirSync(dir);
    term = openPty(100, 40, { HOME: home });
    term.run(dir, "init");
  }

  afterEach(() => {
    initI18n("en");
    term.dispose();
    rmSync(base, { recursive: true, force: true });
  });

  /** 屏幕上的提问部分, 去掉空行 */
  const asked = () => term.screen().filter((line) => line !== "");

  /** 写进用户目录的项目 configure.json */
  function projectConfigure(): string {
    const { id } = readProject(join(dir, ".cairn", "project.json"));
    return readFileSync(join(home, ".cairn_data", id, "configure.json"), "utf8");
  }

  it("asks the project language last, English by default, also after None", async () => {
    start("en");
    await term.waitFor(t("init.question.title"));
    await term.press(ENTER);
    await term.press("d\r");
    await term.waitFor(t("init.question.platform"));
    for (let i = 0; i < 5; i++) await term.press(DOWN);
    await term.press(ENTER);
    await term.waitFor(t("init.question.language"));
    expect(asked()).toEqual([
      "┌  cairn init",
      "│",
      `◇  ${t("init.question.title")}`,
      "│  shop",
      "│",
      `◇  ${t("init.question.description")}`,
      "│  d",
      "│",
      `◇  ${t("init.question.platform")}`,
      `│  ${t("common.platform.none")}`,
      "│",
      `◆  ${t("init.question.language")}`,
      "│  ● English",
      "│  ○ 简体中文",
      // clack 自己写的操作提示, 写死英文
      "│  ↑/↓ to navigate • Enter: confirm",
      "└",
    ]);
    await term.press(ENTER);
    expect(await term.exited()).toBe(0);
    expect(readdirSync(dir)).toEqual([".cairn"]);
    expect(projectConfigure()).toBe('{\n  "language": "en",\n  "platform": "none"\n}\n');
  });

  it("asks in Chinese with 简体中文 chosen by default, the two options as they are", async () => {
    start("zh-CN");
    await term.waitFor(t("init.question.title"));
    await term.press(ENTER);
    await term.press("d\r");
    await term.waitFor(t("init.question.platform"));
    await term.press(ENTER);
    await term.waitFor(t("init.question.language"));
    expect(asked()).toEqual([
      "┌  cairn init",
      "│",
      `◇  ${t("init.question.title")}`,
      "│  shop",
      "│",
      `◇  ${t("init.question.description")}`,
      "│  d",
      "│",
      `◇  ${t("init.question.platform")}`,
      `│  ${t("common.platform.claude")}`,
      "│",
      `◆  ${t("init.question.language")}`,
      "│  ○ English",
      "│  ● 简体中文",
      "│  ↑/↓ to navigate • Enter: confirm",
      "└",
    ]);
    await term.press(ENTER);
    expect(await term.exited()).toBe(0);
    expect(projectConfigure()).toBe('{\n  "language": "zh-CN",\n  "platform": "claude"\n}\n');
    const lines = term.buffer().filter((line) => line !== "");
    const language = `◇  ${t("init.question.language")}`;
    const end = lines.slice(lines.indexOf(language));
    expect(end.slice(0, 5)).toEqual([
      language,
      "│  简体中文",
      "│",
      `└   ${t("common.badge.success")} `,
      t("init.initialized", { root: dir }),
    ]);
    // 结果列表和 Next 按列对齐, 文字写死
    expect(end.slice(5)).toEqual([
      "新建  .cairn/",
      "新建  .claude/skills/cairn-guide/",
      "新建  .claude/skills/cairn-refine/",
      "新建  .claude/skills/cairn-spike/",
      "新建  .claude/skills/cairn-plan/",
      "新建  .claude/skills/cairn-dispatch/",
      "新建  .claude/skills/cairn-implement/",
      "新建  .claude/skills/cairn-verify/",
      "新建  .claude/skills/cairn-version-check/",
      "新建  CLAUDE.md",
      "下一步:",
      "cairn project material add <source>   加一份产品层文档",
      'cairn box add "<title>"               加第一张卡片',
      "或 cairn project edit                 在看板里编辑标题、描述和资料",
      "cairn skill sync                      把 skill 更新成最新的模板",
    ]);
  });

  it("writes the language picked, not the output language", async () => {
    start("en");
    await term.waitFor(t("init.question.title"));
    await term.press(ENTER);
    await term.press("d\r");
    await term.waitFor(t("init.question.platform"));
    await term.press(ENTER);
    await term.waitFor(t("init.question.language"));
    await term.press(DOWN);
    await term.press(ENTER);
    expect(await term.exited()).toBe(0);
    expect(projectConfigure()).toBe('{\n  "language": "zh-CN",\n  "platform": "claude"\n}\n');
  });
});
