// agent 命令档位的清单、默认值和合并规则

/** 列出全部档位 */
export const LEVELS = ["allow", "ask", "deny"] as const;
export type Level = (typeof LEVELS)[number];

/** 列出可配置的命令, 按组排 */
export const COMMAND_GROUPS = [
  { name: "project", commands: ["project set", "project material", "project edit"] },
  { name: "box & pool", commands: ["box add", "box accept", "box triage", "pool add"] },
  {
    name: "card",
    commands: [
      "card refine",
      "card ready",
      "card pick",
      "card dev",
      "card validate",
      "card assign",
      "card done",
      "card back",
      "card delay",
      "card drop",
      "card rm",
      "card block",
      "card unblock",
      "card link",
      "card unlink",
      "card set",
      "card material",
      "card acceptance",
      "card edit",
    ],
  },
  { name: "epic", commands: ["epic add", "epic set", "epic attach", "epic detach", "epic rm"] },
  {
    name: "task",
    commands: [
      "task add",
      "task start",
      "task assign",
      "task verify",
      "task done",
      "task back",
      "task drop",
      "task rm",
      "task block",
      "task unblock",
      "task link",
      "task unlink",
      "task set",
      "task material",
      "task verification",
      "task impl",
      "task check",
      "task edit",
    ],
  },
  {
    name: "version",
    commands: [
      "version new",
      "version rm",
      "version merge",
      "version release",
      "version verify",
      "version unverify",
      "version reviewer",
      "version set",
      "version material",
      "version criteria",
      "version edit",
      "version check",
      "version gate",
    ],
  },
] as const;

export type ConfigurableCommand = (typeof COMMAND_GROUPS)[number]["commands"][number];

/** 列出全部可配置命令 */
export const CONFIGURABLE_COMMANDS: readonly ConfigurableCommand[] = COMMAND_GROUPS.flatMap(
  (group) => group.commands,
);

/** 列出只能选 ask 或 deny 的命令 */
const ASK_OR_DENY: readonly ConfigurableCommand[] = [
  "project edit",
  "box triage",
  "pool add",
  "card pick",
  "card done",
  "card back",
  "card delay",
  "card drop",
  "card rm",
  "card edit",
  "epic rm",
  "task drop",
  "task rm",
  "task edit",
  "version new",
  "version rm",
  "version merge",
  "version release",
  "version edit",
  "version check",
];

/** 返回一条命令能选的档位 */
export function levelsOf(command: ConfigurableCommand): readonly Level[] {
  return ASK_OR_DENY.includes(command) ? ["ask", "deny"] : LEVELS;
}

const DENY: readonly ConfigurableCommand[] = [
  "pool add",
  "box triage",
  "card pick",
  "card done",
  "card edit",
  "project edit",
  "task edit",
  "version new",
  "version rm",
  "version merge",
  "version release",
  "version edit",
  "version check",
];

const ASK: readonly ConfigurableCommand[] = [
  "box accept",
  "card back",
  "card delay",
  "card drop",
  "card rm",
  "epic rm",
  "task drop",
  "task rm",
];

export type Levels = Record<ConfigurableCommand, Level>;

/** 列出每条命令的默认档位 */
export const DEFAULTS: Readonly<Levels> = Object.fromEntries(
  CONFIGURABLE_COMMANDS.map((command) => [
    command,
    DENY.includes(command) ? "deny" : ASK.includes(command) ? "ask" : "allow",
  ]),
) as Levels;

/** 描述配置文件里和默认不同的档位 */
export type Overrides = Partial<Levels>;

/** 返回每条命令的当前档位 */
export function currentLevels(overrides: Overrides = {}): Levels {
  return { ...DEFAULTS, ...overrides };
}

/** 挑出和默认不同的档位 */
export function overridesOf(levels: Overrides): Overrides {
  return Object.fromEntries(
    Object.entries(levels).filter(
      ([command, level]) => level !== DEFAULTS[command as ConfigurableCommand],
    ),
  ) as Overrides;
}

/** 计算要写回配置文件的档位 */
export function mergeOverrides(overrides: Overrides, changes: Overrides): Overrides {
  return overridesOf({ ...overrides, ...changes });
}

/** 修改看板里一条命令的档位, 返回新的改动 */
export function setChange(
  saved: Levels,
  changes: Overrides,
  command: ConfigurableCommand,
  level: Level,
): Overrides {
  const { [command]: _, ...rest } = changes;
  return level === saved[command] ? rest : { ...rest, [command]: level };
}

/** 把看板里的档位都设回默认值, 返回新的改动 */
export function resetChanges(saved: Levels): Overrides {
  return CONFIGURABLE_COMMANDS.reduce<Overrides>(
    (changes, command) => setChange(saved, changes, command, DEFAULTS[command]),
    {},
  );
}

/** 返回看板里显示的档位 */
export function shownLevels(saved: Levels, changes: Overrides): Levels {
  return { ...saved, ...changes };
}
