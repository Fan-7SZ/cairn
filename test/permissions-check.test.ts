import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Command } from "commander";
import stripAnsi from "strip-ansi";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fail } from "../src/cli/context.ts";
import { commandName } from "../src/cli/permissions.ts";
import { buildProgram } from "../src/cli/program.ts";
import { CONFIGURABLE_COMMANDS, DEFAULTS } from "../src/domain/permissions.ts";
import { createNewVersion } from "../src/services/versions.ts";
import { createCard } from "../src/store/create.ts";
import { openDb } from "../src/store/db/db.ts";
import { cairnDataPaths, cairnPaths } from "../src/store/paths.ts";
import { t } from "../src/utils/i18n.ts";
import { stubAgent, stubNotAgent } from "./utils/agent-env.ts";
import { spyFail } from "./utils/capture.ts";
import { FAKE_ID, type FakeProject, fakeInit } from "./utils/fake-init.ts";
import { errorLine, successLine } from "./utils/result.ts";

// 权限检查: program 的 preAction 钩子在 agent 跑 deny 档的命令时拒绝
// 命令在进程内用 buildProgram(临时 home) 跑; 每个用例用 stubAgent / stubNotAgent 显式设好 agent 变量,
// 跑测试的可能就是 agent (CLAUDECODE / AI_AGENT 都在)

const refused = (command: string) => new Error(t("common.permission.denied", { command }));

describe("permission check", () => {
  let fakeProject: FakeProject;
  let root: string;
  let home: string;
  let stdout: string[];
  const originalCwd = process.cwd();

  beforeEach(() => {
    fakeProject = fakeInit();
    root = fakeProject.root;
    home = join(fakeProject.base, "home");
    mkdirSync(home);
    process.chdir(root);
    stdout = [];
    vi.spyOn(console, "log").mockImplementation((line: string) => {
      stdout.push(stripAnsi(line));
    });
  });

  afterEach(() => {
    process.chdir(originalCwd);
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    fakeProject.cleanup();
  });

  function run(...args: string[]): Promise<unknown> {
    return buildProgram(home).parseAsync(args, { from: "user" });
  }

  /** 在库里直接摆好一张卡的状态, 绕过命令 */
  function card(state: string): string {
    const db = openDb(cairnPaths(root).db);
    const id = createCard(db, root, { type: "story", title: `story ${state}` });
    db.prepare(`UPDATE cards SET state = '${state}' WHERE id = '${id}'`).run();
    db.close();
    return id;
  }

  function stateOf(id: string): string {
    const db = openDb(cairnPaths(root).db);
    try {
      return (db.prepare(`SELECT state FROM cards WHERE id = '${id}'`).get() as { state: string })
        .state;
    } finally {
      db.close();
    }
  }

  /** .cairn/ 下每个文件 (含 cairn.db) 的内容, 用来证明 "什么都没改" */
  function snapshot(): Record<string, string> {
    const dir = join(root, ".cairn");
    const files = (readdirSync(dir, { recursive: true }) as string[])
      .filter((path) => statSync(join(dir, path)).isFile())
      .sort();
    return Object.fromEntries(
      files.map((path) => [path, readFileSync(join(dir, path)).toString("base64")]),
    );
  }

  const config = () => cairnDataPaths(home, FAKE_ID);

  function writeConfig(content: string): void {
    mkdirSync(dirname(config().configure), { recursive: true });
    writeFileSync(config().configure, content);
  }

  describe("command tree", () => {
    /** 列出不进配置的命令 */
    const UNCONFIGURABLE_COMMANDS = [
      "web",
      "project show",
      "box ls",
      "box show",
      "pool ls",
      "pool show",
      "pool pick",
      "card show",
      "epic ls",
      "task ls",
      "task show",
      "version ls",
      "version show",
      "version review",
      "lint",
      "init",
      "config",
      "config ls",
      "skill sync",
    ] as const;

    /**
     * 每个叶子命令的全名: 没有子命令的顶层命令是自己 (lint、init), 其余是 "<父> <子>"
     * config 有子命令 ls, 不带参数时自己也是一条命令 (看板), 两个都算
     */
    function leaves(): string[] {
      return buildProgram(home).commands.flatMap((command) => {
        const subs = command.commands.map((sub) => `${command.name()} ${sub.name()}`);
        if (command.name() === "config") return ["config", ...subs];
        return subs.length === 0 ? [command.name()] : subs;
      });
    }

    it("every leaf command has a level or is listed as not configurable", () => {
      const listed = new Set<string>([...Object.keys(DEFAULTS), ...UNCONFIGURABLE_COMMANDS]);
      expect(leaves().filter((name) => !listed.has(name))).toEqual([]);
    });

    it("every listed command is a real command", () => {
      const real = new Set(leaves());
      expect(Object.keys(DEFAULTS).filter((name) => !real.has(name))).toEqual([]);
      expect(UNCONFIGURABLE_COMMANDS.filter((name) => !real.has(name))).toEqual([]);
    });

    it("keeps the unconfigurable commands out", () => {
      const configurable: readonly string[] = CONFIGURABLE_COMMANDS;
      expect(UNCONFIGURABLE_COMMANDS.filter((command) => configurable.includes(command))).toEqual(
        [],
      );
    });
  });

  describe("commandName", () => {
    const root = new Command("cairn");
    const lint = root.command("lint");
    const card = root.command("card");
    const pick = card.command("pick");
    const material = card.command("material");
    const add = material.command("add");

    it("keeps the first two levels below the root", () => {
      expect(commandName(lint)).toBe("lint");
      expect(commandName(pick)).toBe("card pick");
      expect(commandName(material)).toBe("card material");
      expect(commandName(add)).toBe("card material");
    });
  });

  describe("agent", () => {
    beforeEach(() => {
      stubAgent();
    });

    it("a three-level command is judged by its first two levels", async () => {
      writeConfig(`${JSON.stringify({ commands: { "project material": "deny" } })}\n`);
      const before = snapshot();
      await expect(run("project", "material", "add", "a.md")).rejects.toEqual(
        refused("project material"),
      );
      await expect(run("project", "material", "ls")).rejects.toEqual(refused("project material"));
      expect(snapshot()).toEqual(before);
    });

    it.each([
      { command: "card material", args: ["card", "material", "add", "C1", "a"] },
      { command: "card acceptance", args: ["card", "acceptance", "add", "C1", "a"] },
      { command: "task material", args: ["task", "material", "add", "T1", "a"] },
      { command: "task verification", args: ["task", "verification", "rm", "T1", "1"] },
      {
        command: "version criteria",
        args: ["version", "criteria", "mv", "V1", "1", "--to", "2"],
      },
      { command: "version gate", args: ["version", "gate", "add", "V1", "x"] },
    ])("$command set to deny is refused by its own name", async ({ command, args }) => {
      card("pool");
      writeConfig(`${JSON.stringify({ commands: { [command]: "deny" } })}\n`);
      const before = snapshot();
      await expect(run(...args)).rejects.toEqual(refused(command));
      await expect(run(...args.slice(0, 2), "ls", args[3])).rejects.toEqual(refused(command));
      expect(snapshot()).toEqual(before);
    });

    describe("version unverify", () => {
      beforeEach(() => {
        const db = openDb(cairnPaths(root).db);
        createNewVersion({ db, root, home }, "y", "目标");
        db.prepare("UPDATE versions SET verified_at = 'x' WHERE id = 'V1'").run();
        db.close();
      });

      it("set to deny is refused with the full message, and nothing in .cairn/ changes", async () => {
        writeConfig(`${JSON.stringify({ commands: { "version unverify": "deny" } })}\n`);
        const before = snapshot();
        await expect(run("version", "unverify", "V1")).rejects.toEqual(refused("version unverify"));
        expect(snapshot()).toEqual(before);
        expect(stdout).toEqual([]);
      });

      it("runs by default", async () => {
        await run("version", "unverify", "V1");
        expect(stdout).toEqual([successLine(t("version.unverified", { number: "V1" }))]);
      });
    });

    describe("version reviewer", () => {
      const assignee = () => {
        const db = openDb(cairnPaths(root).db);
        try {
          return db.prepare("SELECT assignee FROM versions WHERE id = 'V1'").pluck().get();
        } finally {
          db.close();
        }
      };

      beforeEach(() => {
        const c = card("done");
        const db = openDb(cairnPaths(root).db);
        createNewVersion({ db, root, home }, "y", "目标");
        db.prepare(`UPDATE cards SET version = 'V1' WHERE id = '${c}'`).run();
        db.close();
      });

      it("set to deny is refused with the full message, and nothing in .cairn/ changes", async () => {
        writeConfig(`${JSON.stringify({ commands: { "version reviewer": "deny" } })}\n`);
        const before = snapshot();
        await expect(run("version", "reviewer", "V1", "agent")).rejects.toEqual(
          refused("version reviewer"),
        );
        expect(snapshot()).toEqual(before);
        expect(stdout).toEqual([]);
      });

      it("runs by default", async () => {
        await run("version", "reviewer", "V1", "agent");
        expect(stdout).toEqual([successLine(t("version.assigned.agent", { id: "V1" }))]);
        expect(assignee()).toBe("agent");
      });
    });

    it("card done is refused with the full message, and nothing in .cairn/ changes", async () => {
      const c = card("validating");
      const before = snapshot();
      await expect(run("card", "done", c, "-m", "过了")).rejects.toEqual(refused("card done"));
      expect(snapshot()).toEqual(before);
      expect(stateOf(c)).toBe("validating");
      expect(stdout).toEqual([]);
    });

    it("the refusal goes through fail: Error badge on stderr, exit code 1", async () => {
      const c = card("validating");
      const lines = spyFail();
      await expect(run("card", "done", c, "-m", "过了").catch(fail)).rejects.toThrow("exit");
      expect(lines).toEqual([errorLine(t("common.permission.denied", { command: "card done" }))]);
      expect(process.exit).toHaveBeenCalledWith(1);
    });

    it("pool pick is refused as card pick, and nothing in .cairn/ changes", async () => {
      const c = card("ready");
      const before = snapshot();
      await expect(run("pool", "pick", c, "-i", "V1")).rejects.toEqual(refused("card pick"));
      expect(snapshot()).toEqual(before);
    });

    it("every deny-tier command is refused before its action runs", async () => {
      const c = card("ready");
      /** 每条 deny 档的命令带上 commander 解析得过的参数 */
      const invocations: Record<string, string[]> = {
        "pool add": ["pool", "add", "a", "-t", "story"],
        "box triage": ["box", "triage"],
        "card pick": ["card", "pick", c, "-i", "V1"],
        "card done": ["card", "done", c, "-m", "过了"],
        "card edit": ["card", "edit", c],
        "project edit": ["project", "edit"],
        "task edit": ["task", "edit", "T1"],
        "version new": ["version", "new", "-g", "目标"],
        "version rm": ["version", "rm", "V1"],
        "version merge": ["version", "merge", "V1", "--into", "V2"],
        "version release": ["version", "release", "V1", "-m", "x"],
        "version edit": ["version", "edit", "V1"],
        "version check": ["version", "check", "V1"],
      };
      const deny = Object.entries(DEFAULTS)
        .filter(([, level]) => level === "deny")
        .map(([command]) => command);
      expect(Object.keys(invocations).sort()).toEqual(deny.sort());
      const before = snapshot();
      for (const [command, args] of Object.entries(invocations)) {
        await expect(run(...args)).rejects.toEqual(refused(command));
      }
      expect(snapshot()).toEqual(before);
    });

    it("version check is refused by default (it was allow)", async () => {
      const before = snapshot();
      await expect(run("version", "check", "V1")).rejects.toEqual(refused("version check"));
      expect(snapshot()).toEqual(before);
    });

    it("comes after commander's own argument errors and before the action's own checks", async () => {
      const c = card("ready");
      // commander 报的缺参数先出: card done 没给 -m
      const stderr: string[] = [];
      vi.spyOn(process.stderr, "write").mockImplementation((chunk) => {
        stderr.push(String(chunk));
        return true;
      });
      vi.spyOn(process, "exit").mockImplementation(() => {
        throw new Error("exit");
      });
      await expect(run("card", "done", c)).rejects.toThrow("exit");
      expect(stderr).toEqual([
        "error: required option '-m, --message <conclusion>' not specified\n",
      ]);
      // action 里自己的检查在后面: card pick 没给 -i 也没终端, agent 看到的是 not allowed
      await expect(run("card", "pick", c)).rejects.toEqual(refused("card pick"));
    });

    it("allow and ask commands run as usual, after reading the config under home", async () => {
      const pooled = card("pool");
      await run("card", "refine", pooled); // allow
      const inbox = card("inbox");
      await run("card", "rm", inbox); // ask
      expect(stdout).toEqual([
        successLine(t("card.moved", { id: pooled, from: "pool", to: "refining" })),
        successLine(t("card.removed", { id: inbox })),
      ]);
      expect(stateOf(pooled)).toBe("refining");
      expect(readFileSync(config().configure, "utf8")).toBe("{}\n");
    });

    it("a command changed to deny in configure.json is refused; one changed to ask runs", async () => {
      writeConfig(
        `${JSON.stringify({ commands: { "card refine": "deny", "card done": "ask" } })}\n`,
      );
      const pooled = card("pool");
      const before = snapshot();
      await expect(run("card", "refine", pooled)).rejects.toEqual(refused("card refine"));
      expect(snapshot()).toEqual(before);
      expect(stateOf(pooled)).toBe("pool");
      const validating = card("validating");
      await run("card", "done", validating, "-m", "过了");
      expect(stateOf(validating)).toBe("done");
    });

    it("a level the command cannot have in configure.json is refused like malformed JSON, and nothing changes", async () => {
      writeConfig(`${JSON.stringify({ commands: { "card back": "allow" } })}\n`);
      const pooled = card("pool");
      const before = snapshot();
      const stderr = spyFail();
      await expect(run("card", "refine", pooled).catch(fail)).rejects.toThrow("exit");
      expect(stderr).toEqual([
        [
          errorLine(t("common.invalidFile", { file: config().configure })),
          `commands card back: ${t("common.json.invalidLevel")}`,
        ].join("\n"),
      ]);
      expect(snapshot()).toEqual(before);
      expect(stateOf(pooled)).toBe("pool");
    });

    it("read-only commands run without reading the config", async () => {
      writeConfig("这不是 JSON");
      const c = card("pool");
      for (const args of [
        ["project", "show"],
        ["box", "ls"],
        ["pool", "ls"],
        ["card", "show", c],
        ["epic", "ls"],
        ["task", "ls"],
        ["version", "ls"],
      ]) {
        await run(...args);
      }
      expect(stdout.length).toBeGreaterThan(0);
      expect(readFileSync(config().configure, "utf8")).toBe("这不是 JSON");
    });

    it("read-only commands do not create the config either", async () => {
      await run("pool", "ls");
      expect(existsSync(config().dir)).toBe(false);
    });

    it("init runs its own checks without looking for a project or the config", async () => {
      const empty = realpathSync(mkdtempSync(join(tmpdir(), "cairn-init-")));
      try {
        process.chdir(empty);
        // 不是项目, 钩子要是去找项目会报 "不是 cairn 项目"; 看到的是 init 自己的终端检查
        await expect(run("init")).rejects.toEqual(new Error(t("init.needsTerminal")));
        expect(existsSync(config().dir)).toBe(false);
      } finally {
        process.chdir(originalCwd);
        rmSync(empty, { recursive: true, force: true });
      }
    });
  });

  describe("dsh", () => {
    beforeEach(() => {
      stubNotAgent();
    });

    it("DSH_SHELL=1 alone is refused a deny-tier command, and nothing in .cairn/ changes", async () => {
      vi.stubEnv("DSH_SHELL", "1");
      const c = card("validating");
      const before = snapshot();
      await expect(run("card", "done", c, "-m", "过了")).rejects.toEqual(refused("card done"));
      expect(snapshot()).toEqual(before);
      expect(stdout).toEqual([]);
    });

    it("DSH_SHELL=1 alone runs an allow-tier command as usual", async () => {
      vi.stubEnv("DSH_SHELL", "1");
      const c = card("pool");
      await run("card", "refine", c);
      expect(stdout).toEqual([
        successLine(t("card.moved", { id: c, from: "pool", to: "refining" })),
      ]);
      expect(stateOf(c)).toBe("refining");
    });

    it("any other DSH_SHELL value is not an agent", async () => {
      vi.stubEnv("DSH_SHELL", "0");
      const c = card("validating");
      await run("card", "done", c, "-m", "过了");
      expect(stdout).toEqual([
        successLine(t("card.moved", { id: c, from: "validating", to: "done" })),
      ]);
      expect(stateOf(c)).toBe("done");
    });
  });

  describe("Antigravity", () => {
    beforeEach(() => {
      stubNotAgent();
    });

    it("ANTIGRAVITY_AGENT=1 alone is refused a deny-tier command, and nothing in .cairn/ changes", async () => {
      vi.stubEnv("ANTIGRAVITY_AGENT", "1");
      const c = card("validating");
      const before = snapshot();
      await expect(run("card", "done", c, "-m", "过了")).rejects.toEqual(refused("card done"));
      expect(snapshot()).toEqual(before);
      expect(stdout).toEqual([]);
    });

    it("ANTIGRAVITY_AGENT=1 alone runs an allow-tier command as usual", async () => {
      vi.stubEnv("ANTIGRAVITY_AGENT", "1");
      const c = card("pool");
      await run("card", "refine", c);
      expect(stdout).toEqual([
        successLine(t("card.moved", { id: c, from: "pool", to: "refining" })),
      ]);
      expect(stateOf(c)).toBe("refining");
    });
  });

  describe("not an agent", () => {
    beforeEach(() => {
      stubNotAgent();
    });

    it("deny-tier commands run as usual and the config is neither created nor read", async () => {
      const c = card("validating");
      await run("card", "done", c, "-m", "过了");
      expect(stdout).toEqual([
        successLine(t("card.moved", { id: c, from: "validating", to: "done" })),
      ]);
      expect(existsSync(config().dir)).toBe(false);
      // 配置写坏了也照样跑: 没去读它
      writeConfig("这不是 JSON");
      const p = card("pool");
      await run("card", "refine", p);
      expect(stateOf(p)).toBe("refining");
      expect(readFileSync(config().configure, "utf8")).toBe("这不是 JSON");
    });
  });
});
