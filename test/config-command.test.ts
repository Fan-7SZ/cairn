import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import stripAnsi from "strip-ansi";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fail } from "../src/cli/context.ts";
import { buildProgram } from "../src/cli/program.ts";
import { DEFAULTS, resetChanges, setChange } from "../src/domain/permissions.ts";
import type { Platform } from "../src/domain/platform.ts";
import { changeConfig, loadConfig } from "../src/services/config.ts";
import { JsonFileError } from "../src/store/json.ts";
import { cairnDataPaths } from "../src/store/paths.ts";
import { type Language, t } from "../src/utils/i18n.ts";
import { stubAgent, stubNotAgent } from "./utils/agent-env.ts";
import { spyFail } from "./utils/capture.ts";
import { cairn } from "./utils/cli.ts";
import { FAKE_ID, type FakeProject, fakeInit, recordPlatform } from "./utils/fake-init.ts";
import { openPty, type PtyTerminal } from "./utils/pty.ts";
import { errorLine, successLine } from "./utils/result.ts";

// cairn config: config ls 的输出、看板之前的两种拒绝、应用改动后写出的文件
// 命令在进程内用 buildProgram(临时 home) 跑; agent 变量每个用例用 stubAgent / stubNotAgent 显式设好
// 看板的改动对象、按键 (用 utils/ink.ts) 和画面在 config-board.test.ts 测, 真终端里的表现在 board-screen.test.ts 用伪终端测; 写盘这里用同样的改动对象调 changeConfig
// 换平台接 skill sync 的流程用伪终端跑真的 cairn config

describe("cairn config", () => {
  let fakeProject: FakeProject;
  let home: string;
  let stdout: string[];
  const originalCwd = process.cwd();
  const tty = { stdin: process.stdin.isTTY, stdout: process.stdout.isTTY };

  beforeEach(() => {
    fakeProject = fakeInit();
    home = join(fakeProject.base, "home");
    mkdirSync(home);
    process.chdir(fakeProject.root);
    stdout = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => {
      stdout.push(stripAnsi(line));
    });
  });

  afterEach(() => {
    process.chdir(originalCwd);
    process.stdin.isTTY = tty.stdin;
    process.stdout.isTTY = tty.stdout;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fakeProject.cleanup();
  });

  function run(...args: string[]): Promise<unknown> {
    return buildProgram(home).parseAsync(args, { from: "user" });
  }

  function setTty(value: boolean): void {
    process.stdin.isTTY = value;
    process.stdout.isTTY = value;
  }

  const file = () => cairnDataPaths(home, FAKE_ID).configure;

  /** 默认档位时 config ls 的完整输出 (颜色剥掉), 最后一行是配置文件路径 */
  const defaultList = () =>
    [
      ">  project",
      "│",
      "│  project set       allow",
      "│  project material  allow",
      "│  project edit      deny",
      "",
      ">  box & pool",
      "│",
      "│  box add     allow",
      "│  box accept  ask",
      "│  box triage  deny",
      "│  pool add    deny",
      "",
      ">  card",
      "│",
      "│  card refine      allow",
      "│  card ready       allow",
      "│  card pick        deny",
      "│  card dev         allow",
      "│  card validate    allow",
      "│  card assign      allow",
      "│  card done        deny",
      "│  card back        ask",
      "│  card delay       ask",
      "│  card drop        ask",
      "│  card rm          ask",
      "│  card block       allow",
      "│  card unblock     allow",
      "│  card link        allow",
      "│  card unlink      allow",
      "│  card set         allow",
      "│  card material    allow",
      "│  card acceptance  allow",
      "│  card edit        deny",
      "",
      ">  epic",
      "│",
      "│  epic add     allow",
      "│  epic set     allow",
      "│  epic attach  allow",
      "│  epic detach  allow",
      "│  epic rm      ask",
      "",
      ">  task",
      "│",
      "│  task add           allow",
      "│  task start         allow",
      "│  task assign        allow",
      "│  task verify        allow",
      "│  task done          allow",
      "│  task back          allow",
      "│  task drop          ask",
      "│  task rm            ask",
      "│  task block         allow",
      "│  task unblock       allow",
      "│  task link          allow",
      "│  task unlink        allow",
      "│  task set           allow",
      "│  task material      allow",
      "│  task verification  allow",
      "│  task impl          allow",
      "│  task check         allow",
      "│  task edit          deny",
      "",
      ">  version",
      "│",
      "│  version new       deny",
      "│  version rm        deny",
      "│  version merge     deny",
      "│  version release   deny",
      "│  version verify    allow",
      "│  version unverify  allow",
      "│  version reviewer  allow",
      "│  version set       allow",
      "│  version material  allow",
      "│  version criteria  allow",
      "│  version edit      deny",
      "│  version check     deny",
      "│  version gate      allow",
      "",
      file(),
    ].join("\n");

  describe("ls", () => {
    it("creates {} when neither the file nor its directory exists, and prints every default", async () => {
      stubNotAgent();
      expect(existsSync(cairnDataPaths(home, FAKE_ID).dir)).toBe(false);
      await run("config", "ls");
      expect(readFileSync(file(), "utf8")).toBe("{}\n");
      expect(stdout).toEqual([defaultList()]);
    });

    it("prints the current levels, without marking defaults", async () => {
      stubNotAgent();
      mkdirSync(cairnDataPaths(home, FAKE_ID).dir, { recursive: true });
      writeFileSync(
        file(),
        JSON.stringify({ commands: { "card pick": "ask", "task done": "deny" } }),
      );
      await run("config", "ls");
      expect(stdout).toEqual([
        defaultList()
          .replace("│  card pick        deny", "│  card pick        ask")
          .replace("│  task done          allow", "│  task done          deny"),
      ]);
    });

    it("refuses a level the command cannot have like any malformed JSON, and changes nothing", async () => {
      stubNotAgent();
      mkdirSync(cairnDataPaths(home, FAKE_ID).dir, { recursive: true });
      writeFileSync(file(), JSON.stringify({ commands: { "card back": "allow" } }));
      await expect(run("config", "ls")).rejects.toEqual(
        new JsonFileError(file(), [
          { field: "commands card back", message: t("common.json.invalidLevel") },
        ]),
      );
      expect(stdout).toEqual([]);
      expect(readFileSync(file(), "utf8")).toBe('{"commands":{"card back":"allow"}}');
    });

    it("runs for agents as usual", async () => {
      stubAgent();
      await run("config", "ls");
      expect(stdout).toEqual([defaultList()]);
    });

    it("has no --list alias", async () => {
      expect(await cairn(fakeProject.root, "config", "--list")).toEqual({
        stdout: "",
        stderr: "error: unknown option '--list'\n",
        status: 1,
      });
      expect(await cairn(fakeProject.root, "config", "ls", "--list")).toEqual({
        stdout: "",
        stderr: "error: unknown option '--list'\n",
        status: 1,
      });
    }, 20_000);

    it("rejects any other subcommand", async () => {
      expect(await cairn(fakeProject.root, "config", "foo")).toEqual({
        stdout: "",
        stderr: "error: too many arguments for 'config'. Expected 0 arguments but got 1: foo.\n",
        status: 1,
      });
    }, 20_000);
  });

  describe("help", () => {
    it("describes config and its ls subcommand", async () => {
      expect((await cairn(fakeProject.root, "config", "--help")).stdout).toBe(
        [
          "Usage: cairn config [options] [command]",
          "",
          t("config.help.description"),
          "",
          "Options:",
          "  -h, --help  display help for command",
          "",
          "Commands:",
          `  ls          ${t("config.help.list")}`,
          "",
        ].join("\n"),
      );
      expect((await cairn(fakeProject.root, "config", "ls", "--help")).stdout).toBe(
        [
          "Usage: cairn config ls [options]",
          "",
          t("config.help.list"),
          "",
          "Options:",
          "  -h, --help  display help for command",
          "",
        ].join("\n"),
      );
    }, 20_000);
  });

  describe("the board", () => {
    it("is refused for agents, even in a terminal", async () => {
      stubAgent();
      setTty(true);
      await expect(run("config")).rejects.toEqual(new Error(t("config.forAgents")));
      expect(stdout).toEqual([]);
      expect(existsSync(cairnDataPaths(home, FAKE_ID).dir)).toBe(false);
    });

    it("is refused in dsh, which only sets DSH_SHELL=1", async () => {
      stubNotAgent();
      vi.stubEnv("DSH_SHELL", "1");
      setTty(true);
      await expect(run("config")).rejects.toEqual(new Error(t("config.forAgents")));
      expect(stdout).toEqual([]);
      expect(existsSync(cairnDataPaths(home, FAKE_ID).dir)).toBe(false);
    });

    it("needs an interactive terminal when not run by an agent", async () => {
      stubNotAgent();
      setTty(false);
      await expect(run("config")).rejects.toEqual(new Error(t("config.needsTerminal")));
      expect(stdout).toEqual([]);
      expect(existsSync(cairnDataPaths(home, FAKE_ID).dir)).toBe(false);
    });

    it("refuses a level the command cannot have before it opens, like config ls", async () => {
      stubNotAgent();
      setTty(true);
      mkdirSync(cairnDataPaths(home, FAKE_ID).dir, { recursive: true });
      writeFileSync(file(), JSON.stringify({ commands: { "card back": "allow" } }));
      await expect(run("config")).rejects.toEqual(
        new JsonFileError(file(), [
          { field: "commands card back", message: t("common.json.invalidLevel") },
        ]),
      );
      expect(stdout).toEqual([]);
      expect(readFileSync(file(), "utf8")).toBe('{"commands":{"card back":"allow"}}');
    });

    it("the refusal goes through fail as one line", async () => {
      stubAgent();
      const stderr = spyFail();
      await expect(run("config").catch(fail)).rejects.toThrow("exit");
      expect(stderr).toEqual([errorLine(t("config.forAgents"))]);
    });
  });

  describe("applying the board's changes", () => {
    it("writes only the items that differ from the default", () => {
      const { current: saved } = loadConfig(home, FAKE_ID);
      let changes = setChange(saved, {}, "card pick", "ask");
      changes = setChange(saved, changes, "card refine", "deny");
      changes = setChange(saved, changes, "card refine", "allow"); // 改回打开时的值
      changeConfig(home, FAKE_ID, changes);
      expect(JSON.parse(readFileSync(file(), "utf8"))).toEqual({
        commands: { "card pick": "ask" },
      });
    });

    it("writes {} after r and apply", () => {
      changeConfig(home, FAKE_ID, { "card pick": "ask", "task done": "deny" });
      const { current: saved } = loadConfig(home, FAKE_ID);
      changeConfig(home, FAKE_ID, resetChanges(saved));
      expect(readFileSync(file(), "utf8")).toBe("{}\n");
      expect(loadConfig(home, FAKE_ID).current).toEqual(DEFAULTS);
    });
  });

  describe("changing the platform in a real terminal", () => {
    let term: PtyTerminal;

    const LEFT = "\x1b[D";
    const DOWN = "\x1b[B";
    const ENTER = "\r";

    beforeEach(() => {
      mkdirSync(cairnDataPaths(home, FAKE_ID).dir, { recursive: true });
      writeFileSync(join(home, ".cairn_data", "configure.json"), '{"language":"en"}');
      term = openPty(100, 40, { HOME: home });
    });

    afterEach(() => {
      term.dispose();
    });

    const template = (language: Language, platform: Platform, path: string) =>
      fileURLToPath(new URL(`../src/templates/${language}/${platform}/${path}`, import.meta.url));

    /** 读出一个目录下的所有文件: 相对路径到内容, 目录不在时是空的 */
    function files(dir: string): Record<string, string> {
      if (!existsSync(dir)) return {};
      const names = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name));
      return Object.fromEntries(
        names.sort().map((path) => [path.slice(dir.length + 1), readFileSync(path, "utf8")]),
      );
    }

    /** 装好英文的 Claude Code 版 skill 和 CLAUDE.md, .claude/ 里另有一个用户自己的 skill */
    function installClaude(): void {
      const { root } = fakeProject;
      cpSync(template("en", "claude", "skills"), join(root, ".claude", "skills"), {
        recursive: true,
      });
      mkdirSync(join(root, ".claude", "skills", "mine"));
      writeFileSync(join(root, ".claude", "skills", "mine", "SKILL.md"), "mine\n");
      cpSync(template("en", "claude", "guide.md"), join(root, "CLAUDE.md"));
    }

    const claudeName = () => t("common.platform.claude");
    const codexName = () => t("common.platform.codex");
    const saved = () => JSON.parse(readFileSync(file(), "utf8"));
    /** 普通屏上去掉空行剩下的 */
    const printed = () => term.buffer().filter((line) => line !== "");
    /** 数出问了几次要不要同步 */
    const questions = () => printed().filter((line) => line.includes(t("skill.question"))).length;

    /** 开看板, 按一串键 (连着的空格改的是同一处), 停在 Apply 那一问时再按 Enter 选 Yes */
    async function apply(...keys: string[]): Promise<void> {
      term.run(fakeProject.root, "config");
      await term.waitFor(t("config.board.title"));
      for (const key of keys) await term.press(key);
      await term.press(ENTER);
      const count = keys.filter((key, i) => key === " " && keys[i - 1] !== " ").length;
      await term.waitFor(t("config.board.apply", { count }));
      await term.press(ENTER);
    }

    it("writes the platform, lists the files once, and Yes swaps them", async () => {
      const { root } = fakeProject;
      recordPlatform(home, "claude");
      installClaude();
      await apply(LEFT, " ");
      await term.waitFor(t("skill.question"));
      expect(printed().slice(0, 3)).toEqual([
        `${t("config.platform")}: ${claudeName()} → ${codexName()}`,
        successLine(t("config.saved", { file: file() })),
        root,
      ]);
      expect(saved()).toEqual({ platform: "codex" });
      await term.press(ENTER);
      expect(await term.exited()).toBe(0);
      expect(questions()).toBe(1);
      expect(files(join(root, ".agents", "skills"))).toEqual(
        files(template("en", "codex", "skills")),
      );
      expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe(
        readFileSync(template("en", "codex", "guide.md"), "utf8"),
      );
      // 用户自己的 skill 留着
      expect(files(join(root, ".claude"))).toEqual({
        [join("skills", "mine", "SKILL.md")]: "mine\n",
      });
      expect(existsSync(join(root, "CLAUDE.md"))).toBe(false);
    });

    it.each([
      ["Antigravity", "antigravity", 2],
      ["the other platforms", "agents", 3],
    ] as const)("from Codex to %s only updates the files in place", async (_, to, spaces) => {
      const { root } = fakeProject;
      recordPlatform(home, "codex");
      cpSync(template("en", "codex", "skills"), join(root, ".agents", "skills"), {
        recursive: true,
      });
      cpSync(template("en", "codex", "guide.md"), join(root, "AGENTS.md"));
      await apply(LEFT, ...Array(spaces).fill(" "));
      await term.waitFor(t("skill.question"));
      const marks = printed().flatMap((line) => /\((\w+)\)$/.exec(line)?.[1] ?? []);
      expect(marks).toEqual(Array(10).fill(t("skill.action.update")));
      await term.press(ENTER);
      expect(await term.exited()).toBe(0);
      expect(saved()).toEqual({ platform: to });
      expect(files(join(root, ".agents", "skills"))).toEqual(files(template("en", to, "skills")));
      expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe(
        readFileSync(template("en", to, "guide.md"), "utf8"),
      );
    });

    it("from Codex to dsh swaps the skill folders and updates AGENTS.md in place", async () => {
      const { root } = fakeProject;
      recordPlatform(home, "codex");
      cpSync(template("en", "codex", "skills"), join(root, ".agents", "skills"), {
        recursive: true,
      });
      cpSync(template("en", "codex", "guide.md"), join(root, "AGENTS.md"));
      await apply(LEFT, " ");
      await term.waitFor(t("skill.question"));
      expect(printed().filter((line) => line.endsWith(`(${t("skill.action.update")})`))).toEqual([
        `│  └─ ## cairn (${t("skill.action.update")})`,
      ]);
      await term.press(ENTER);
      expect(await term.exited()).toBe(0);
      expect(saved()).toEqual({ platform: "dsh" });
      expect(existsSync(join(root, ".agents"))).toBe(false);
      expect(files(join(root, ".dsh", "skills"))).toEqual(files(template("en", "dsh", "skills")));
      expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toBe(
        readFileSync(template("en", "dsh", "guide.md"), "utf8"),
      );
    });

    it("No on the file list leaves every file, with the platform already written", async () => {
      const { root } = fakeProject;
      recordPlatform(home, "claude");
      installClaude();
      const before = files(root);
      await apply(LEFT, " ");
      await term.waitFor(t("skill.question"));
      await term.press("n");
      expect(await term.exited()).toBe(0);
      expect(saved()).toEqual({ platform: "codex" });
      expect(files(root)).toEqual(before);
    });

    it("a level, the platform and the project language go in one confirmation and one file list", async () => {
      const { root } = fakeProject;
      changeConfig(home, FAKE_ID, {}, { language: "en", platform: "claude" });
      installClaude();
      await apply(" ", LEFT, " ", DOWN, " ");
      await term.waitFor(t("skill.question"));
      expect(printed().slice(0, 5)).toEqual([
        "project set: allow → ask",
        `${t("config.platform")}: ${claudeName()} → ${codexName()}`,
        `${t("config.language.project")}: English → 简体中文`,
        successLine(t("config.saved", { file: file() })),
        root,
      ]);
      expect(saved()).toEqual({
        language: "zh-CN",
        platform: "codex",
        commands: { "project set": "ask" },
      });
      await term.press(ENTER);
      expect(await term.exited()).toBe(0);
      expect(questions()).toBe(1);
      expect(files(join(root, ".agents", "skills"))).toEqual(
        files(template("zh-CN", "codex", "skills")),
      );
    });

    it("choosing the platform for the first time only says so when the files are up to date", async () => {
      const { root } = fakeProject;
      writeFileSync(file(), "{}");
      installClaude();
      await apply(LEFT, " ");
      expect(await term.exited()).toBe(0);
      expect(printed()).toEqual([
        `${t("config.platform")}: ${t("config.notSelected")} → ${claudeName()}`,
        successLine(t("config.saved", { file: file() })),
        t("skill.upToDate", { root }),
      ]);
      expect(saved()).toEqual({ platform: "claude" });
    });

    it("changing only a level lists no files", async () => {
      recordPlatform(home, "agents");
      installClaude();
      await apply(" ");
      expect(await term.exited()).toBe(0);
      expect(printed()).toEqual([
        "project set: allow → ask",
        successLine(t("config.saved", { file: file() })),
      ]);
    });
  });
});
