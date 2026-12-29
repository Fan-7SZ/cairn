import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Command } from "commander";
import { describe, expect, it } from "vitest";
import { buildProgram } from "../src/cli/program.ts";
import { t } from "../src/utils/i18n.ts";

// help 里的占位: 整棵命令树每条能执行的命令一行, 和下面写全的清单逐行比
// 这份清单是 skill、文档、网页里命令写法的依据
// 一行: 命令路径 + 参数 (commander 的写法 <x>、[x]、<x...>), 再用 " | " 接每个选项的 flags (不含 -h, --help)

/** 能执行的命令: 没有子命令的, 和自己带 action 的 (config); commander 不公开 action, 只能读私有字段 */
function runnable(command: Command): boolean {
  const { _actionHandler } = command as unknown as { _actionHandler: unknown };
  return command.commands.length === 0 || _actionHandler !== null;
}

/** 参数照 commander 的写法: 必填 <x>、可选 [x]、可变 <x...> */
function argumentTerm(command: Command): string[] {
  return command.registeredArguments.map((a) => {
    const name = `${a.name()}${a.variadic ? "..." : ""}`;
    return a.required ? `<${name}>` : `[${name}]`;
  });
}

/** 按注册顺序深度优先, 每条能执行的命令一行; 根命令 (cairn 自己) 不算 */
function helpLines(command: Command, path: string[] = []): string[] {
  return command.commands.flatMap((sub) => {
    const words = [...path, sub.name()];
    const own = runnable(sub)
      ? [
          [[...words, ...argumentTerm(sub)].join(" "), ...sub.options.map((o) => o.flags)].join(
            " | ",
          ),
        ]
      : [];
    return [...own, ...helpLines(sub, words)];
  });
}

const EXPECTED = [
  "init",
  "web",
  "project show",
  "project set | -n, --name <title> | -d, --desc <description>",
  "project material ls",
  "project material add <source> | -d, --desc <description> | --tag <tag>",
  "project material modify <no> [source] | -d, --desc <description> | --tag <tag>",
  "project material rm <no>",
  "project material mv <no> | --to <position>",
  "project edit",
  "box ls",
  "box add <title> | -t, --type <type> | -e, --epic <epic> | --epic-desc <description> | -d, --desc <description> | -l, --link <id> | -b, --blocked-by <id>",
  "box triage",
  "box show <card>",
  "box accept <cards...>",
  "pool ls | -t, --type <type> | -e, --epic <epic> | -s, --state <state> | -i, --in <version> | -a, --all",
  "pool add [title] | -t, --type <type> | -e, --epic <epic> | --epic-desc <description> | -d, --desc <description> | -l, --link <id> | -b, --blocked-by <id>",
  "pool show <card>",
  "pool pick [args...]",
  "card show <card>",
  "card refine <card>",
  "card ready <card>",
  "card pick <card> | -i, --in <version> | --product",
  "card dev <card>",
  "card validate <card>",
  "card assign <card> <who> | --passed | --failed",
  "card done <card> | -m, --message <conclusion> | --build <build>",
  "card back <card> | -m, --message <reason> | --to <state>",
  "card delay <card> | -m, --message <reason>",
  "card drop <card> | -m, --message <reason> | --dup <card>",
  "card rm <card>",
  "card block <card> | --by <id>",
  "card unblock <card> | --by <id>",
  "card link <card> <id>",
  "card unlink <card> <id>",
  "card set <card> | -n, --name <title> | -d, --desc <description>",
  "card material ls <card>",
  "card material add <card> <source> | -d, --desc <description> | --tag <tag>",
  "card material modify <card> <no> [source] | -d, --desc <description> | --tag <tag>",
  "card material rm <card> <no>",
  "card material mv <card> <no> | --to <position>",
  "card acceptance ls <card>",
  "card acceptance add <card> <content> | --tag <tag>",
  "card acceptance modify <card> <no> [content] | --tag <tag>",
  "card acceptance rm <card> <no>",
  "card acceptance mv <card> <no> | --to <position>",
  "card edit <card>",
  "epic add <name> | -d, --desc <description>",
  "epic set <epic> | -n, --name <name> | -d, --desc <description>",
  "epic ls",
  "epic attach <epic> <cards...>",
  "epic detach <epic> <cards...>",
  "epic rm <epic>",
  "task ls | -s, --state <state> | -i, --in <version> | -a, --all",
  "task show <task>",
  "task add <card> <title> | -d, --desc <description> | -l, --link <id> | -b, --blocked-by <id>",
  "task start <task>",
  "task assign <task> <who> | --worktree <path> | --passed | --failed",
  "task verify <task>",
  "task done <task> | -m, --message <conclusion>",
  "task back <task> | -m, --message <reason> | --to <state>",
  "task drop <task> | -m, --message <reason>",
  "task rm <task>",
  "task block <task> | --by <id>",
  "task unblock <task> | --by <id>",
  "task link <task> <id>",
  "task unlink <task> <id>",
  "task set <task> | -n, --name <title> | -d, --desc <description>",
  "task material ls <task>",
  "task material add <task> <source> | -d, --desc <description> | --tag <tag>",
  "task material modify <task> <no> [source] | -d, --desc <description> | --tag <tag>",
  "task material rm <task> <no>",
  "task material mv <task> <no> | --to <position>",
  "task verification ls <task>",
  "task verification add <task> <content> | --tag <tag>",
  "task verification modify <task> <no> [content] | --tag <tag>",
  "task verification rm <task> <no>",
  "task verification mv <task> <no> | --to <position>",
  "task impl <task> <file>",
  "task check <task> <file>",
  "task edit <task>",
  "version ls | -a, --all | -r, --released",
  "version show <version>",
  "version new | -t, --type <type> | -g, --goal <goal> | -c, --check <checkpoint>",
  "version rm <version>",
  "version merge <version> | --into <version>",
  "version release <version> | -m, --message <notes> | --build <build> | --tag <tag>",
  "version review <version>",
  "version verify <version>",
  "version unverify <version>",
  "version reviewer <version> <who> | --passed | --failed",
  "version set <version> | -t, --type <type> | -g, --goal <goal> | --build <build> | --tag <tag>",
  "version material ls <version>",
  "version material add <version> <source> | -d, --desc <description> | --tag <tag>",
  "version material modify <version> <no> [source] | -d, --desc <description> | --tag <tag>",
  "version material rm <version> <no>",
  "version material mv <version> <no> | --to <position>",
  "version criteria ls <version>",
  "version criteria add <version> <content> | --tag <tag>",
  "version criteria modify <version> <no> [content] | --tag <tag>",
  "version criteria rm <version> <no>",
  "version criteria mv <version> <no> | --to <position>",
  "version check <version> | --all",
  "version gate ls <version>",
  "version gate add <version> <checkpoint> | --at <position>",
  "version gate modify <version> <no> <checkpoint>",
  "version gate rm <version> <no>",
  "version gate mv <version> <no> | --to <position>",
  "version edit <version>",
  "lint <ids...>",
  "config",
  "config ls",
  "skill sync",
];

describe("help placeholders", () => {
  it("every runnable command shows its arguments and options as listed", () => {
    // 建命令树时要读、写输出语言, home 用临时目录; 这里不执行任何命令
    const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
    try {
      expect(helpLines(buildProgram(home))).toEqual(EXPECTED);
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});

describe("help descriptions", () => {
  it("every command says what it does, skill included", () => {
    const home = mkdtempSync(join(tmpdir(), "cairn-home-"));
    try {
      const { commands } = buildProgram(home);
      expect(commands.filter((c) => c.description() === "").map((c) => c.name())).toEqual([]);
      expect(commands.find((c) => c.name() === "skill")?.description()).toBe(
        t("skill.help.description"),
      );
    } finally {
      rmSync(home, { recursive: true, force: true });
    }
  });
});
