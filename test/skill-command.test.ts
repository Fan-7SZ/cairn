import { execFileSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { renderSyncTree } from "../src/cli/render/views/skill.tsx";
import { t } from "../src/utils/i18n.ts";
import {
  cairnInHome,
  cairnInSubprocess,
  cairnWithInputInHome,
  cairnWithStdinFile,
} from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit, recordPlatform } from "./utils/fake-init.ts";
import { failed, ok, successLine } from "./utils/result.ts";

// cairn skill sync: render 的树逐字比, 再跑真命令
// 会提问的起子进程, stdin 不是终端: 喂 y / n 回答 clack 的 confirm; Esc 没有自动测试, 要手工用 tmux 走

/** 三种要做的事在树上的显示名 */
const ADD = t("skill.action.add");
const UPDATE = t("skill.action.update");
const DELETE = t("skill.action.delete");

/** skill sync 终端示例里的树 */
const EXAMPLE_TREE = [
  "/Users/me/code/shop",
  "├─ .claude/skills/",
  "│  ├─ cairn-guide",
  `│  │  ├─ SKILL.md (${UPDATE})`,
  `│  │  └─ references/revert.md (${UPDATE})`,
  "│  └─ cairn-spike",
  `│     └─ SKILL.md (${ADD})`,
  "└─ CLAUDE.md",
  `   └─ ## cairn (${UPDATE})`,
].join("\n");

describe("skill sync output", () => {
  it("draws the changed skill files and the guide section as one tree, each with its action", () => {
    expect(
      renderSyncTree(
        "/Users/me/code/shop",
        [
          {
            platform: "claude",
            skills: [
              {
                name: "cairn-guide",
                files: [
                  { path: "SKILL.md", action: "update" },
                  { path: "references/revert.md", action: "update" },
                ],
              },
              { name: "cairn-spike", files: [{ path: "SKILL.md", action: "add" }] },
            ],
            guide: "update",
          },
        ],
        undefined,
      ),
    ).toBe(EXAMPLE_TREE);
  });

  it("shows only CLAUDE.md when only the guide changes", () => {
    expect(
      renderSyncTree("/r", [{ platform: "claude", skills: [], guide: "add" }], undefined),
    ).toBe(["/r", "└─ CLAUDE.md", `   └─ ## cairn (${ADD})`].join("\n"));
  });

  it("shows only the skill folder when only skills change", () => {
    expect(
      renderSyncTree(
        "/r",
        [
          {
            platform: "agents",
            skills: [{ name: "cairn-guide", files: [{ path: "SKILL.md", action: "update" }] }],
            guide: null,
          },
        ],
        undefined,
      ),
    ).toBe(
      ["/r", "└─ .agents/skills/", "   └─ cairn-guide", `      └─ SKILL.md (${UPDATE})`].join("\n"),
    );
  });

  it("orders skill folder before guide file, platforms as given, and skips one with nothing", () => {
    expect(
      renderSyncTree(
        "/r",
        [
          {
            platform: "claude",
            skills: [{ name: "cairn-spike", files: [{ path: "SKILL.md", action: "add" }] }],
            guide: "update",
          },
          {
            platform: "agents",
            skills: [
              { name: "cairn-plan", files: [{ path: "references/dispatch.md", action: "update" }] },
            ],
            guide: "add",
          },
        ],
        undefined,
      ),
    ).toBe(
      [
        "/r",
        "├─ .claude/skills/",
        "│  └─ cairn-spike",
        `│     └─ SKILL.md (${ADD})`,
        "├─ CLAUDE.md",
        `│  └─ ## cairn (${UPDATE})`,
        "├─ .agents/skills/",
        "│  └─ cairn-plan",
        `│     └─ references/dispatch.md (${UPDATE})`,
        "└─ AGENTS.md",
        `   └─ ## cairn (${ADD})`,
      ].join("\n"),
    );
    expect(
      renderSyncTree(
        "/r",
        [
          { platform: "claude", skills: [], guide: null },
          { platform: "agents", skills: [], guide: "update" },
        ],
        undefined,
      ),
    ).toBe(["/r", "└─ AGENTS.md", `   └─ ## cairn (${UPDATE})`].join("\n"));
  });

  it("marks what is deleted", () => {
    expect(
      renderSyncTree(
        "/r",
        [
          { platform: "agents", skills: [], guide: "add" },
          {
            platform: "claude",
            skills: [{ name: "cairn-guide", files: [{ path: "SKILL.md", action: "delete" }] }],
            guide: "delete",
          },
        ],
        undefined,
      ),
    ).toBe(
      [
        "/r",
        "├─ AGENTS.md",
        `│  └─ ## cairn (${ADD})`,
        "├─ .claude/skills/",
        "│  └─ cairn-guide",
        `│     └─ SKILL.md (${DELETE})`,
        "└─ CLAUDE.md",
        `   └─ ## cairn (${DELETE})`,
      ].join("\n"),
    );
  });
});

// ---------- 真命令 ----------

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

/** 英文模板目录 (src/templates/en/claude/) 下的一个路径: fakeInit 的项目没设项目语言, 按输出语言 (英文) */
function templatePath(path: string): string {
  return fileURLToPath(new URL(`../src/templates/en/claude/${path}`, import.meta.url));
}

/** 目录下的全部条目 (文件带内容, 目录记成 "<dir>"), 用来确认什么都没写 */
function snapshot(dir: string): Record<string, string> {
  const paths = readdirSync(dir, { recursive: true, encoding: "utf8" }).sort();
  return Object.fromEntries(
    paths.map((path) => {
      const full = join(dir, path);
      return [path, statSync(full).isDirectory() ? "<dir>" : readFileSync(full, "base64")];
    }),
  );
}

/** 夹具: 真的 git 仓库; 不依赖全局 git 配置, 输出不打到测试里 */
function git(cwd: string, ...args: string[]): void {
  execFileSync(
    "git",
    ["-c", "init.defaultBranch=main", "-c", "user.name=t", "-c", "user.email=t@t", ...args],
    { cwd, stdio: "pipe" },
  );
}

/** 选了 Claude Code、什么都没放时打出的树: 八个 skill 的每个文件和 CLAUDE.md 都是 add */
const allAddedTree = (root: string) => [
  root,
  "├─ .claude/skills/",
  "│  ├─ cairn-guide",
  `│  │  ├─ SKILL.md (${ADD})`,
  `│  │  ├─ references/acceptance.md (${ADD})`,
  `│  │  ├─ references/checking.md (${ADD})`,
  `│  │  ├─ references/define-version.md (${ADD})`,
  `│  │  ├─ references/edit-commands.md (${ADD})`,
  `│  │  ├─ references/grilling.md (${ADD})`,
  `│  │  ├─ references/merge-version.md (${ADD})`,
  `│  │  ├─ references/revert.md (${ADD})`,
  `│  │  └─ references/small-deviation.md (${ADD})`,
  "│  ├─ cairn-refine",
  `│  │  └─ SKILL.md (${ADD})`,
  "│  ├─ cairn-spike",
  `│  │  └─ SKILL.md (${ADD})`,
  "│  ├─ cairn-plan",
  `│  │  ├─ SKILL.md (${ADD})`,
  `│  │  ├─ references/dispatch.md (${ADD})`,
  `│  │  └─ references/reuse-check.md (${ADD})`,
  "│  ├─ cairn-dispatch",
  `│  │  └─ SKILL.md (${ADD})`,
  "│  ├─ cairn-implement",
  `│  │  ├─ SKILL.md (${ADD})`,
  `│  │  └─ references/peer-constant.md (${ADD})`,
  "│  ├─ cairn-verify",
  `│  │  └─ SKILL.md (${ADD})`,
  "│  └─ cairn-version-check",
  `│     └─ SKILL.md (${ADD})`,
  "└─ CLAUDE.md",
  `   └─ ## cairn (${ADD})`,
];

/** 没有回答时 clack 画出的提问: 停在 Yes */
const UNANSWERED = `◆  ${t("skill.question")}\n│  ● ${t("common.yes")} / ○ ${t("common.no")}\n└\n`;

describe("cairn skill sync", () => {
  let project: FakeProject;
  let root: string;
  let home: string;

  /** 用户目录里这个项目的配置 */
  const configFile = () => join(home, ".cairn_data", FAKE_ID, "configure.json");

  // 选了 Claude Code 的项目
  beforeEach(() => {
    project = fakeInit();
    root = project.root;
    home = join(project.base, "home");
    recordPlatform(home, "claude");
  });

  afterEach(() => {
    project.cleanup();
  });

  /** clack 的确认画完之后的最后两行 (stdin 不是终端时 clack 照样画, 回答后重画成结果) */
  function answered(stdout: string, answer: string): void {
    expect(stdout).toContain(t("skill.question"));
    expect(stdout).toContain(`◇  ${t("skill.question")}\n│  ${answer}\n`);
  }

  it("writes after y and ends with Success Synced N items", () => {
    const result = cairnWithInputInHome(home, "y\n", root, "skill", "sync");
    expect(result.status).toBe(0);
    const lines = result.stdout.split("\n");
    expect(lines.slice(0, 31)).toEqual(allAddedTree(root));
    answered(result.stdout, t("common.yes"));
    expect(
      result.stdout.endsWith(
        `│  ${t("common.yes")}\n${successLine(t("skill.synced", { count: 20 }))}\n`,
      ),
    ).toBe(true);
    expect(readdirSync(join(root, ".claude", "skills")).sort()).toEqual([...SKILLS].sort());
    expect(snapshot(join(root, ".claude", "skills"))).toEqual(snapshot(templatePath("skills")));
    expect(readFileSync(join(root, "CLAUDE.md"), "utf8")).toBe(
      readFileSync(templatePath("guide.md"), "utf8"),
    );
  });

  it("writes nothing after n and prints nothing more", () => {
    writeFileSync(join(root, "CLAUDE.md"), "# mine\n");
    const before = snapshot(root);
    const result = cairnWithInputInHome(home, "n\n", root, "skill", "sync");
    expect(result.status).toBe(0);
    expect(result.stdout.split("\n").slice(0, 31)).toEqual(allAddedTree(root));
    answered(result.stdout, t("common.no"));
    expect(result.stdout.endsWith(`│  ${t("common.no")}\n`)).toBe(true);
    expect(snapshot(root)).toEqual(before);
  });

  it("writes nothing when stdin is closed: clack exits after the prompt", () => {
    const before = snapshot(root);
    const result = cairnInSubprocess(home, {}, root, "skill", "sync");
    // 不判断交互终端: confirm 拿不到回答, 等着的 promise 永远不落地, 事件循环空了进程就退出
    // 梳理时用带顶层 await 的最小脚本测到退出码 13; cairn 的 app.ts 没有顶层 await, 是 0, 也没有 Node 警告
    expect(result.status).toBe(0);
    expect(result.stdout.split("\n").slice(0, 31)).toEqual(allAddedTree(root));
    expect(result.stdout.endsWith(UNANSWERED)).toBe(true);
    expect(snapshot(root)).toEqual(before);
  });

  it("writes nothing when stdin is a file: the question is printed and nothing more", () => {
    const before = snapshot(root);
    const result = cairnWithStdinFile(home, "/dev/null", root, "skill", "sync");
    expect(result.stderr).toBe("");
    expect(result.status).toBe(0);
    expect(result.stdout.split("\n").slice(0, 31)).toEqual(allAddedTree(root));
    expect(result.stdout.endsWith(UNANSWERED)).toBe(true);
    expect(snapshot(root)).toEqual(before);
  });

  it("prints one line when everything matches", async () => {
    cpSync(templatePath("skills"), join(root, ".claude", "skills"), { recursive: true });
    writeFileSync(
      join(root, "CLAUDE.md"),
      `# mine\n\n${readFileSync(templatePath("guide.md"), "utf8")}`,
    );
    expect(await cairnInHome(home, {}, root, "skill", "sync")).toEqual(
      ok(`${t("skill.upToDate", { root })}\n`),
    );
  });

  it("prints one line without a chosen platform, and records none", async () => {
    writeFileSync(configFile(), "{}");
    mkdirSync(join(root, ".claude", "skills", "cairn-guide"), { recursive: true });
    writeFileSync(join(root, ".claude", "skills", "cairn-guide", "SKILL.md"), "mine\n");
    const before = snapshot(root);
    expect(await cairnInHome(home, {}, root, "skill", "sync")).toEqual(
      ok(`${t("skill.noPlatform")}\n`),
    );
    expect(snapshot(root)).toEqual(before);
    expect(readFileSync(configFile(), "utf8")).toBe("{}");
  });

  describe("after the platform is changed", () => {
    beforeEach(() => {
      cpSync(templatePath("skills"), join(root, ".claude", "skills"), { recursive: true });
      cpSync(templatePath("guide.md"), join(root, "CLAUDE.md"));
    });

    /** 树里带这个标记的有几行 */
    const marked = (stdout: string, action: string) =>
      stdout.split("\n").filter((line) => line.endsWith(` (${action})`)).length;

    it("adds the new one's files, deletes the old one's, and counts every marked line", async () => {
      recordPlatform(home, "agents");
      const result = cairnWithInputInHome(home, "y\n", root, "skill", "sync");
      expect(result.status).toBe(0);
      const lines = result.stdout.split("\n");
      expect(lines.filter((line) => /^[├└]/.test(line)).slice(0, 4)).toEqual([
        "├─ .agents/skills/",
        "├─ AGENTS.md",
        "├─ .claude/skills/",
        "└─ CLAUDE.md",
      ]);
      expect([marked(result.stdout, ADD), marked(result.stdout, DELETE)]).toEqual([20, 20]);
      expect(result.stdout).toContain(successLine(t("skill.synced", { count: 40 })));
      expect(readdirSync(root).sort()).toEqual([".agents", ".cairn", "AGENTS.md"]);
      expect(await cairnInHome(home, {}, root, "skill", "sync")).toEqual(
        ok(`${t("skill.upToDate", { root })}\n`),
      );
    });

    it.each([
      ["codex", "agents"],
      ["codex", "antigravity"],
      ["antigravity", "agents"],
    ] as const)("updates %s to %s in place, one cairn section left", async (from, to) => {
      recordPlatform(home, from);
      cairnWithInputInHome(home, "y\n", root, "skill", "sync");
      recordPlatform(home, to);
      const result = cairnWithInputInHome(home, "y\n", root, "skill", "sync");
      const lines = result.stdout.split("\n");
      expect(lines.filter((line) => /^[├└]/.test(line)).slice(0, 2)).toEqual([
        "├─ .agents/skills/",
        "└─ AGENTS.md",
      ]);
      expect([ADD, UPDATE, DELETE].map((action) => marked(result.stdout, action))).toEqual([
        0, 10, 0,
      ]);
      expect(readdirSync(root).sort()).toEqual([".agents", ".cairn", "AGENTS.md"]);
      const guide = readFileSync(join(root, "AGENTS.md"), "utf8");
      expect(guide.split("<!-- cairn:start -->")).toHaveLength(2);
      // 同一个目录的几个平台里只认选着的, 不会换回原来那一版
      expect(await cairnInHome(home, {}, root, "skill", "sync")).toEqual(
        ok(`${t("skill.upToDate", { root })}\n`),
      );
    });

    it("swaps the skill folders from dsh to Codex and updates AGENTS.md, one cairn section left", async () => {
      recordPlatform(home, "dsh");
      cairnWithInputInHome(home, "y\n", root, "skill", "sync");
      expect(readdirSync(root).sort()).toEqual([".cairn", ".dsh", "AGENTS.md"]);
      recordPlatform(home, "codex");
      const result = cairnWithInputInHome(home, "y\n", root, "skill", "sync");
      const lines = result.stdout.split("\n");
      expect(lines.filter((line) => /^[├└]/.test(line)).slice(0, 3)).toEqual([
        "├─ .agents/skills/",
        "├─ AGENTS.md",
        "└─ .dsh/skills/",
      ]);
      expect([ADD, UPDATE, DELETE].map((action) => marked(result.stdout, action))).toEqual([
        19, 1, 19,
      ]);
      expect(readdirSync(root).sort()).toEqual([".agents", ".cairn", "AGENTS.md"]);
      const guide = readFileSync(join(root, "AGENTS.md"), "utf8");
      expect(guide.split("<!-- cairn:start -->")).toHaveLength(2);
      expect(await cairnInHome(home, {}, root, "skill", "sync")).toEqual(
        ok(`${t("skill.upToDate", { root })}\n`),
      );
    });

    it("changes no file after n; the platform stays changed", () => {
      recordPlatform(home, "agents");
      const before = snapshot(root);
      const result = cairnWithInputInHome(home, "n\n", root, "skill", "sync");
      expect(result.status).toBe(0);
      expect(marked(result.stdout, DELETE)).toBe(20);
      expect(snapshot(root)).toEqual(before);
      expect(JSON.parse(readFileSync(configFile(), "utf8"))).toEqual({ platform: "agents" });
    });

    it("only deletes when changed to none, and is up to date afterwards", async () => {
      recordPlatform(home, "none");
      const cairnDir = snapshot(join(root, ".cairn"));
      const result = cairnWithInputInHome(home, "y\n", root, "skill", "sync");
      expect([marked(result.stdout, ADD), marked(result.stdout, DELETE)]).toEqual([0, 20]);
      expect(result.stdout).toContain(successLine(t("skill.synced", { count: 20 })));
      expect(readdirSync(root)).toEqual([".cairn"]);
      expect(snapshot(join(root, ".cairn"))).toEqual(cairnDir);
      expect(await cairnInHome(home, {}, root, "skill", "sync")).toEqual(
        ok(`${t("skill.upToDate", { root })}\n`),
      );
    });
  });

  it("refuses a guide file that is a directory before drawing the tree", () => {
    mkdirSync(join(root, "CLAUDE.md"));
    const before = snapshot(root);
    expect(cairnWithInputInHome(home, "y\n", root, "skill", "sync")).toEqual(
      failed(t("init.guideIsDirectory", { path: join(root, "CLAUDE.md") })),
    );
    expect(snapshot(root)).toEqual(before);
  });

  it("refuses a cairn section without an end before drawing the tree", () => {
    recordPlatform(home, "agents");
    writeFileSync(join(root, "AGENTS.md"), "# mine\n<!-- cairn:start -->\n## cairn\n");
    const before = snapshot(root);
    expect(cairnWithInputInHome(home, "y\n", root, "skill", "sync")).toEqual(
      failed(
        t("skill.missingEnd", { marker: "<!-- cairn:end -->", path: join(root, "AGENTS.md") }),
      ),
    );
    expect(snapshot(root)).toEqual(before);
  });

  it("changes the main worktree when run in a linked worktree", () => {
    git(root, "init", "-q");
    git(root, "commit", "-q", "--allow-empty", "-m", "init");
    const wt = join(project.base, "wt");
    git(root, "worktree", "add", "-q", wt);
    mkdirSync(join(wt, ".claude", "skills"), { recursive: true });

    const result = cairnWithInputInHome(home, "y\n", join(wt, ".claude"), "skill", "sync");
    expect(result.status).toBe(0);
    expect(result.stdout.split("\n").slice(0, 31)).toEqual(allAddedTree(root));
    expect(readdirSync(join(root, ".claude", "skills")).sort()).toEqual([...SKILLS].sort());
    expect(existsSync(join(root, "CLAUDE.md"))).toBe(true);
    expect(readdirSync(join(wt, ".claude", "skills"))).toEqual([]);
    expect(existsSync(join(wt, "CLAUDE.md"))).toBe(false);
  });
});
