import {
  cpSync,
  existsSync,
  lstatSync,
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
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PlatformChoice } from "../src/domain/platform.ts";
import {
  type Action,
  commitSkillSync,
  countSyncItems,
  type PlatformDiff,
  planSkillSync,
} from "../src/services/skills.ts";
import { copySkill, copySkillFile } from "../src/store/templates.ts";
import { t } from "../src/utils/i18n.ts";

// skill sync 的比较和写盘: services/skills.ts 在临时目录里跑, 模板用 src/templates/zh-CN/ (不用仓库的 dist/)
// 目录名、说明文件名写死, 不从代码里取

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

const LAYOUT = {
  claude: { skills: ".claude/skills", guide: "CLAUDE.md" },
  codex: { skills: ".agents/skills", guide: "AGENTS.md" },
  dsh: { skills: ".dsh/skills", guide: "AGENTS.md" },
  antigravity: { skills: ".agents/skills", guide: "AGENTS.md" },
  agents: { skills: ".agents/skills", guide: "AGENTS.md" },
} as const;

type Platform = keyof typeof LAYOUT;

const START = "<!-- cairn:start -->";
const END = "<!-- cairn:end -->";

/** 中文模板目录 (src/templates/zh-CN/<platform>/) 下的一个路径; 这里的用例都和中文模板比 */
function templatePath(platform: Platform, path: string): string {
  return fileURLToPath(new URL(`../src/templates/zh-CN/${platform}/${path}`, import.meta.url));
}

/** 模板 guide.md 全文 */
function guideTemplate(platform: Platform): string {
  return readFileSync(templatePath(platform, "guide.md"), "utf8");
}

/** 目录下每个文件的相对路径和内容 */
function files(dir: string): Record<string, string> {
  const paths = readdirSync(dir, { recursive: true, encoding: "utf8" })
    .filter((path) => statSync(join(dir, path)).isFile())
    .sort();
  return Object.fromEntries(paths.map((path) => [path, readFileSync(join(dir, path), "utf8")]));
}

/** 目录下的全部条目 (文件带内容, 目录记成 "<dir>"), 用来确认什么都没写 */
function snapshot(dir: string): Record<string, string> {
  const paths = readdirSync(dir, { recursive: true, encoding: "utf8" }).sort();
  return Object.fromEntries(
    paths.map((path) => {
      const full = join(dir, path);
      return [path, statSync(full).isDirectory() ? "<dir>" : readFileSync(full, "utf8")];
    }),
  );
}

/** 八个 skill 模板里的每个文件都是这一种; 五版、两种语言的文件名都一样 */
const allOf = (action: Action): PlatformDiff["skills"] =>
  SKILLS.map((name) => ({
    name,
    files: Object.keys(files(templatePath("claude", `skills/${name}`))).map((path) => ({
      path,
      action,
    })),
  }));

/** 两版之间不一样的文件, 都是更新: 每个 SKILL.md 和 dispatch.md */
const DIFFERENT: PlatformDiff["skills"] = [
  { name: "cairn-guide", files: [{ path: "SKILL.md", action: "update" }] },
  { name: "cairn-refine", files: [{ path: "SKILL.md", action: "update" }] },
  { name: "cairn-spike", files: [{ path: "SKILL.md", action: "update" }] },
  {
    name: "cairn-plan",
    files: [
      { path: "SKILL.md", action: "update" },
      { path: "references/dispatch.md", action: "update" },
    ],
  },
  { name: "cairn-dispatch", files: [{ path: "SKILL.md", action: "update" }] },
  { name: "cairn-implement", files: [{ path: "SKILL.md", action: "update" }] },
  { name: "cairn-verify", files: [{ path: "SKILL.md", action: "update" }] },
  { name: "cairn-version-check", files: [{ path: "SKILL.md", action: "update" }] },
];

/** 一个平台没有要动的 */
const nothing = (platform: Platform): PlatformDiff => ({ platform, skills: [], guide: null });

describe("skill sync", () => {
  let root: string;

  beforeEach(() => {
    root = realpathSync(mkdtempSync(join(tmpdir(), "cairn-skills-")));
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  /** 把平台那一版的八个 skill 和 guide.md 原样放进项目 */
  function installAll(platform: Platform): void {
    cpSync(templatePath(platform, "skills"), join(root, LAYOUT[platform].skills), {
      recursive: true,
    });
    writeFileSync(join(root, LAYOUT[platform].guide), guideTemplate(platform));
  }

  const skill = (platform: Platform, name: string) => join(root, LAYOUT[platform].skills, name);
  const guide = (platform: Platform) => join(root, LAYOUT[platform].guide);

  /** 选了这个平台时的方案, 项目语言是中文 */
  const planOf = (platform: PlatformChoice | null) => planSkillSync(root, "zh-CN", platform);
  /** 方案里选中的那个平台 */
  const chosenOf = (platform: Platform) => planOf(platform).platforms[0];
  /** 选了这个平台, 算出方案接着写 */
  const sync = (platform: PlatformChoice) => commitSkillSync(planOf(platform));

  describe("planSkillSync", () => {
    it("is empty without a chosen platform, whatever is in the project", () => {
      installAll("claude");
      installAll("agents");
      writeFileSync(join(skill("claude", "cairn-guide"), "SKILL.md"), "mine\n");
      writeFileSync(guide("claude"), `${START}\nunclosed\n`);
      expect(planOf(null)).toEqual({ root, language: "zh-CN", platform: null, platforms: [] });
    });

    it("adds every file of the eight skills and the guide when the folder does not exist", () => {
      expect(planOf("claude")).toEqual({
        root,
        language: "zh-CN",
        platform: "claude",
        platforms: [
          { platform: "claude", skills: allOf("add"), guide: "add" },
          nothing("codex"),
          nothing("dsh"),
          nothing("antigravity"),
          nothing("agents"),
        ],
      });
      expect(planOf("codex").platforms).toEqual([
        { platform: "codex", skills: allOf("add"), guide: "add" },
        nothing("claude"),
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
      expect(planOf("dsh").platforms).toEqual([
        { platform: "dsh", skills: allOf("add"), guide: "add" },
        nothing("claude"),
        nothing("codex"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
      expect(planOf("antigravity").platforms).toEqual([
        { platform: "antigravity", skills: allOf("add"), guide: "add" },
        nothing("claude"),
        nothing("codex"),
        nothing("dsh"),
        nothing("agents"),
      ]);
      expect(planOf("agents").platforms).toEqual([
        { platform: "agents", skills: allOf("add"), guide: "add" },
        nothing("claude"),
        nothing("codex"),
        nothing("dsh"),
        nothing("antigravity"),
      ]);
    });

    it("lists what another platform left as deleted, after the chosen one", () => {
      installAll("agents");
      installAll("claude");
      rmSync(join(skill("claude", "cairn-refine"), "SKILL.md"));
      expect(planOf("claude").platforms).toEqual([
        {
          platform: "claude",
          skills: [{ name: "cairn-refine", files: [{ path: "SKILL.md", action: "add" }] }],
          guide: null,
        },
        // Codex、Antigravity 和通用版在同一个目录, 列在排前面的 Codex 下
        { platform: "codex", skills: allOf("delete"), guide: "delete" },
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
    });

    it("only deletes when none is chosen, and has nothing to do without files", () => {
      expect(planOf("none").platforms).toEqual([
        nothing("claude"),
        nothing("codex"),
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
      installAll("claude");
      installAll("agents");
      expect(planOf("none").platforms).toEqual([
        { platform: "claude", skills: allOf("delete"), guide: "delete" },
        { platform: "codex", skills: allOf("delete"), guide: "delete" },
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
    });

    it("deletes a changed cairn file too, but lists nothing of the user's own", () => {
      mkdirSync(skill("claude", "cairn-guide"), { recursive: true });
      writeFileSync(join(skill("claude", "cairn-guide"), "SKILL.md"), "changed\n");
      writeFileSync(join(skill("claude", "cairn-guide"), "notes.md"), "mine\n");
      mkdirSync(skill("claude", "my-skill"));
      writeFileSync(join(skill("claude", "my-skill"), "SKILL.md"), "mine\n");
      writeFileSync(guide("claude"), "# mine\n\n## cairn\n");
      expect(planOf("none").platforms).toEqual([
        {
          platform: "claude",
          skills: [{ name: "cairn-guide", files: [{ path: "SKILL.md", action: "delete" }] }],
          guide: null,
        },
        nothing("codex"),
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
    });

    it("skips a guide file of another platform that is a directory", () => {
      installAll("claude");
      mkdirSync(guide("agents"));
      expect(planOf("claude").platforms).toEqual([
        nothing("claude"),
        nothing("codex"),
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
      expect(planOf("none").platforms).toEqual([
        { platform: "claude", skills: allOf("delete"), guide: "delete" },
        nothing("codex"),
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
    });

    it("adds missing files and updates changed ones, skills in SKILLS order, SKILL.md first", () => {
      installAll("claude");
      writeFileSync(join(skill("claude", "cairn-plan"), "SKILL.md"), "mine\n");
      writeFileSync(join(skill("claude", "cairn-plan"), "references", "reuse-check.md"), "mine\n");
      rmSync(join(skill("claude", "cairn-plan"), "references", "dispatch.md"));
      rmSync(join(skill("claude", "cairn-guide"), "references", "grilling.md"));
      rmSync(join(skill("claude", "cairn-refine"), "SKILL.md"));
      mkdirSync(join(skill("claude", "cairn-refine"), "SKILL.md"));
      expect(chosenOf("claude")).toEqual({
        platform: "claude",
        skills: [
          { name: "cairn-guide", files: [{ path: "references/grilling.md", action: "add" }] },
          { name: "cairn-refine", files: [{ path: "SKILL.md", action: "update" }] },
          {
            name: "cairn-plan",
            files: [
              { path: "SKILL.md", action: "update" },
              { path: "references/dispatch.md", action: "add" },
              { path: "references/reuse-check.md", action: "update" },
            ],
          },
        ],
        guide: null,
      });
    });

    it("ignores extra files in a skill folder and cairn- folders the templates do not have", () => {
      installAll("claude");
      writeFileSync(join(skill("claude", "cairn-spike"), "notes.md"), "mine\n");
      mkdirSync(join(skill("claude", "cairn-guide"), "extra"));
      writeFileSync(join(skill("claude", "cairn-guide"), "extra", "x.md"), "x\n");
      mkdirSync(skill("claude", "cairn-old"));
      expect(planOf("claude").platforms).toEqual([
        nothing("claude"),
        nothing("codex"),
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
    });

    it("adds every file of a skill whose folder is missing", () => {
      installAll("agents");
      rmSync(skill("agents", "cairn-implement"), { recursive: true });
      expect(chosenOf("agents")).toEqual({
        platform: "agents",
        skills: [
          {
            name: "cairn-implement",
            files: [
              { path: "SKILL.md", action: "add" },
              { path: "references/peer-constant.md", action: "add" },
            ],
          },
        ],
        guide: null,
      });
    });

    it("compares each skill folder with its own version of the templates", () => {
      cpSync(templatePath("agents", "skills"), join(root, ".claude", "skills"), {
        recursive: true,
      });
      writeFileSync(guide("claude"), guideTemplate("agents"));
      expect(chosenOf("claude")).toEqual({
        platform: "claude",
        skills: DIFFERENT,
        guide: "update",
      });
    });

    it("adds the guide when the file is missing or has no marked section", () => {
      installAll("claude");
      rmSync(guide("claude"));
      expect(chosenOf("claude")?.guide).toBe("add");
      writeFileSync(guide("claude"), guideTemplate("claude").replace(`${START}\n`, ""));
      expect(chosenOf("claude")?.guide).toBe("add");
      writeFileSync(guide("claude"), `# mine\n\n## cairn\n\nold\n${END}\n`);
      expect(chosenOf("claude")?.guide).toBe("add");
    });

    it("leaves a guide alone when its section matches, whatever surrounds it", () => {
      installAll("claude");
      writeFileSync(guide("claude"), `# mine\n\n${guideTemplate("claude")}\nmore\n`);
      expect(chosenOf("claude")?.guide).toBeNull();
    });

    it("updates a guide whose section differs from the template", () => {
      installAll("claude");
      writeFileSync(guide("claude"), `# mine\n\n${START}\n## cairn\n\nold\n${END}\n`);
      expect(chosenOf("claude")?.guide).toBe("update");
    });

    it("refuses a guide file that is a directory or a link to one, writing nothing", () => {
      mkdirSync(guide("claude"));
      const before = snapshot(root);
      expect(() => planOf("claude")).toThrow(
        new Error(t("init.guideIsDirectory", { path: guide("claude") })),
      );
      expect(snapshot(root)).toEqual(before);

      rmSync(guide("claude"), { recursive: true });
      mkdirSync(join(root, "real"));
      symlinkSync(join(root, "real"), guide("claude"));
      expect(() => planOf("claude")).toThrow(
        new Error(t("init.guideIsDirectory", { path: guide("claude") })),
      );
    });

    it("refuses a section without an end, in the chosen guide or in one to clean, writing nothing", () => {
      installAll("agents");
      writeFileSync(guide("agents"), `# mine\n${START}\n## cairn\n${END} x\nmine\n`);
      const before = snapshot(root);
      const missing = new Error(t("skill.missingEnd", { marker: END, path: guide("agents") }));
      for (const platform of ["agents", "claude", "none"] as const) {
        expect(() => planOf(platform)).toThrow(missing);
      }
      expect(snapshot(root)).toEqual(before);
    });

    describe("when Codex, Antigravity and the other platforms share .agents/skills and AGENTS.md", () => {
      it.each([
        ["codex", "agents"],
        ["agents", "codex"],
        ["codex", "antigravity"],
        ["antigravity", "codex"],
        ["antigravity", "agents"],
        ["agents", "antigravity"],
      ] as const)("only updates the differing files from %s to %s", (from, to) => {
        installAll(from);
        expect(planOf(to).platforms).toEqual([
          { platform: to, skills: DIFFERENT, guide: "update" },
          ...(["claude", "codex", "dsh", "antigravity", "agents"] as const)
            .filter((platform) => platform !== to)
            .map(nothing),
        ]);
      });

      it.each(["codex", "antigravity", "agents"] as const)(
        "has nothing to do when %s stays chosen",
        (platform) => {
          installAll(platform);
          const [chosen, ...others] = planOf(platform).platforms;
          expect(chosen).toEqual(nothing(platform));
          expect(others.map(({ skills, guide }) => [skills, guide])).toEqual([
            [[], null],
            [[], null],
            [[], null],
            [[], null],
          ]);
        },
      );

      it.each(["codex", "antigravity", "agents"] as const)(
        "deletes each file of %s once",
        (platform) => {
          installAll(platform);
          const once = [
            { platform: "codex", skills: allOf("delete"), guide: "delete" },
            nothing("dsh"),
            nothing("antigravity"),
            nothing("agents"),
          ];
          expect(planOf("none").platforms).toEqual([nothing("claude"), ...once]);
          expect(planOf("claude").platforms).toEqual([
            { platform: "claude", skills: allOf("add"), guide: "add" },
            ...once,
          ]);
        },
      );
    });

    describe("when dsh has its own skill folder but shares AGENTS.md", () => {
      it("has nothing to do when dsh stays chosen", () => {
        installAll("dsh");
        expect(planOf("dsh").platforms).toEqual([
          nothing("dsh"),
          nothing("claude"),
          nothing("codex"),
          nothing("antigravity"),
          nothing("agents"),
        ]);
      });

      it("only adds and deletes between Claude Code and dsh", () => {
        installAll("claude");
        expect(planOf("dsh").platforms).toEqual([
          { platform: "dsh", skills: allOf("add"), guide: "add" },
          { platform: "claude", skills: allOf("delete"), guide: "delete" },
          nothing("codex"),
          nothing("antigravity"),
          nothing("agents"),
        ]);
        sync("dsh");
        expect(planOf("claude").platforms).toEqual([
          { platform: "claude", skills: allOf("add"), guide: "add" },
          // AGENTS.md 列在排前面的 Codex 下
          { platform: "codex", skills: [], guide: "delete" },
          { platform: "dsh", skills: allOf("delete"), guide: null },
          nothing("antigravity"),
          nothing("agents"),
        ]);
      });

      it("adds one skill folder, deletes the other and updates the guide between Codex and dsh", () => {
        installAll("codex");
        expect(planOf("dsh").platforms).toEqual([
          { platform: "dsh", skills: allOf("add"), guide: "update" },
          nothing("claude"),
          { platform: "codex", skills: allOf("delete"), guide: null },
          nothing("antigravity"),
          nothing("agents"),
        ]);
        sync("dsh");
        expect(planOf("codex").platforms).toEqual([
          { platform: "codex", skills: allOf("add"), guide: "update" },
          nothing("claude"),
          { platform: "dsh", skills: allOf("delete"), guide: null },
          nothing("antigravity"),
          nothing("agents"),
        ]);
      });

      it("adds one skill folder, deletes the other and updates the guide between Antigravity and dsh", () => {
        installAll("antigravity");
        expect(planOf("dsh").platforms).toEqual([
          { platform: "dsh", skills: allOf("add"), guide: "update" },
          nothing("claude"),
          // .agents/skills/ 列在排前面的 Codex 下
          { platform: "codex", skills: allOf("delete"), guide: null },
          nothing("antigravity"),
          nothing("agents"),
        ]);
        sync("dsh");
        expect(planOf("antigravity").platforms).toEqual([
          { platform: "antigravity", skills: allOf("add"), guide: "update" },
          nothing("claude"),
          nothing("codex"),
          { platform: "dsh", skills: allOf("delete"), guide: null },
          nothing("agents"),
        ]);
      });

      it("only deletes, each file once, from dsh to none", () => {
        installAll("dsh");
        expect(planOf("none").platforms).toEqual([
          nothing("claude"),
          { platform: "codex", skills: [], guide: "delete" },
          { platform: "dsh", skills: allOf("delete"), guide: null },
          nothing("antigravity"),
          nothing("agents"),
        ]);
      });
    });

    describe("when two platforms share a file through links", () => {
      it("updates a shared guide instead of deleting it", () => {
        installAll("claude");
        symlinkSync("CLAUDE.md", guide("agents"));
        expect(planOf("agents").platforms).toEqual([
          { platform: "agents", skills: allOf("add"), guide: "update" },
          { platform: "claude", skills: allOf("delete"), guide: null },
          nothing("codex"),
          nothing("dsh"),
          nothing("antigravity"),
        ]);
      });

      it("updates only the differing files of a shared skill folder", () => {
        installAll("claude");
        mkdirSync(join(root, ".agents"));
        symlinkSync("../.claude/skills", join(root, ".agents", "skills"));
        const [agents, claude] = planOf("agents").platforms;
        const actions = agents?.skills.flatMap(({ files }) => files.map(({ action }) => action));
        // 每个 SKILL.md 和 dispatch.md
        expect(actions).toEqual(Array(9).fill("update"));
        expect(claude).toEqual({ platform: "claude", skills: [], guide: "delete" });
      });

      it("does not delete shared files that are already up to date", () => {
        installAll("claude");
        symlinkSync("CLAUDE.md", guide("agents"));
        mkdirSync(join(root, ".agents"));
        symlinkSync("../.claude/skills", join(root, ".agents", "skills"));
        expect(planOf("claude").platforms).toEqual([
          nothing("claude"),
          nothing("codex"),
          nothing("dsh"),
          nothing("antigravity"),
          nothing("agents"),
        ]);
      });

      it("lists each shared file once when none is chosen", () => {
        installAll("claude");
        symlinkSync("CLAUDE.md", guide("agents"));
        mkdirSync(join(root, ".agents"));
        symlinkSync("../.claude/skills", join(root, ".agents", "skills"));
        expect(planOf("none").platforms).toEqual([
          { platform: "claude", skills: allOf("delete"), guide: "delete" },
          nothing("codex"),
          nothing("dsh"),
          nothing("antigravity"),
          nothing("agents"),
        ]);
      });
    });
  });

  describe("countSyncItems", () => {
    it("counts each file and each guide to change", () => {
      expect(
        countSyncItems([
          {
            platform: "claude",
            skills: [
              {
                name: "cairn-plan",
                files: [
                  { path: "SKILL.md", action: "update" },
                  { path: "references/dispatch.md", action: "add" },
                ],
              },
            ],
            guide: "update",
          },
          nothing("agents"),
          {
            platform: "agents",
            skills: [
              { name: "cairn-guide", files: [{ path: "SKILL.md", action: "add" }] },
              { name: "cairn-spike", files: [{ path: "SKILL.md", action: "add" }] },
            ],
            guide: null,
          },
        ]),
      ).toBe(5);
      expect(countSyncItems([])).toBe(0);
    });
  });

  describe("commitSkillSync", () => {
    it("creates the missing skill folder and the guide; a second plan has nothing to do", () => {
      sync("claude");
      expect(readdirSync(join(root, ".claude", "skills")).sort()).toEqual([...SKILLS].sort());
      for (const name of SKILLS) {
        expect(files(skill("claude", name))).toEqual(
          files(templatePath("claude", `skills/${name}`)),
        );
      }
      expect(readFileSync(guide("claude"), "utf8")).toBe(guideTemplate("claude"));
      expect(planOf("claude").platforms).toEqual([
        nothing("claude"),
        nothing("codex"),
        nothing("dsh"),
        nothing("antigravity"),
        nothing("agents"),
      ]);
    });

    it("writes the changed and missing files of a skill, extra files kept", () => {
      installAll("claude");
      writeFileSync(join(skill("claude", "cairn-plan"), "SKILL.md"), "mine\n");
      rmSync(join(skill("claude", "cairn-plan"), "references"), { recursive: true });
      writeFileSync(join(skill("claude", "cairn-plan"), "notes.md"), "mine\n");
      writeFileSync(join(skill("claude", "cairn-spike"), "notes.md"), "kept\n");
      sync("claude");
      expect(files(skill("claude", "cairn-plan"))).toEqual({
        ...files(templatePath("claude", "skills/cairn-plan")),
        "notes.md": "mine\n",
      });
      expect(readFileSync(join(skill("claude", "cairn-spike"), "notes.md"), "utf8")).toBe("kept\n");
    });

    it("replaces only the cairn section of the guide, the rest byte for byte", () => {
      installAll("agents");
      const before = "# mine\r\n\r\nintro\n";
      const after = `\nafter\n${START}\nsecond pair\n${END}\n`;
      writeFileSync(guide("agents"), `${before}${START}\n## cairn\nold\n${END}\n${after}`);
      sync("agents");
      expect(readFileSync(guide("agents"), "utf8")).toBe(
        `${before}${guideTemplate("agents")}${after}`,
      );
    });

    it("writes the replaced section through a symlinked guide file", () => {
      installAll("claude");
      writeFileSync(join(root, "real.md"), `${START}\nold\n${END}\n`);
      rmSync(guide("claude"));
      symlinkSync(join(root, "real.md"), guide("claude"));
      sync("claude");
      expect(readFileSync(join(root, "real.md"), "utf8")).toBe(guideTemplate("claude"));
      expect(realpathSync(guide("claude"))).toBe(join(root, "real.md"));
    });

    it("appends the section after a blank line when the guide has none", () => {
      installAll("claude");
      writeFileSync(guide("claude"), "# mine\n\n## cairn\nold");
      sync("claude");
      expect(readFileSync(guide("claude"), "utf8")).toBe(
        `# mine\n\n## cairn\nold\n\n${guideTemplate("claude")}`,
      );
    });

    it("touches only what the plan lists", () => {
      installAll("claude");
      writeFileSync(join(skill("claude", "cairn-guide"), "SKILL.md"), "mine\n");
      const plan = planOf("claude");
      writeFileSync(join(skill("claude", "cairn-spike"), "SKILL.md"), "changed after plan\n");
      commitSkillSync(plan);
      expect(files(skill("claude", "cairn-guide"))).toEqual(
        files(templatePath("claude", "skills/cairn-guide")),
      );
      expect(readFileSync(join(skill("claude", "cairn-spike"), "SKILL.md"), "utf8")).toBe(
        "changed after plan\n",
      );
    });

    it("leaves a file of a listed skill alone when the plan does not list it", () => {
      installAll("claude");
      const dir = skill("claude", "cairn-plan");
      writeFileSync(join(dir, "SKILL.md"), "mine\n");
      const plan = planOf("claude");
      writeFileSync(join(dir, "references", "dispatch.md"), "changed after plan\n");
      commitSkillSync(plan);
      expect(files(dir)).toEqual({
        ...files(templatePath("claude", "skills/cairn-plan")),
        "references/dispatch.md": "changed after plan\n",
      });
    });

    describe("deleting what another platform left", () => {
      /** 项目里正好是一个平台的八个 skill 和说明文件, 没有别的 */
      function expectOnly(platform: Platform): void {
        const { skills, guide } = LAYOUT[platform];
        expect(files(root)).toEqual({
          ...Object.fromEntries(
            Object.entries(files(templatePath(platform, "skills"))).map(([path, text]) => [
              join(skills, path),
              text,
            ]),
          ),
          [guide]: guideTemplate(platform),
        });
        expect(readdirSync(root).sort()).toEqual([skills.split("/")[0], guide].sort());
      }

      it("leaves nothing of the old platform, there and back", () => {
        installAll("claude");
        expect(countSyncItems(planOf("agents").platforms)).toBe(40);
        sync("agents");
        expectOnly("agents");
        sync("claude");
        expectOnly("claude");
      });

      it.each([
        ["codex", "agents"],
        ["codex", "antigravity"],
        ["antigravity", "agents"],
      ] as const)("swaps %s and %s in place, there and back", (from, to) => {
        installAll(from);
        for (const platform of [to, from] as const) {
          sync(platform);
          expectOnly(platform);
        }
      });

      it.each(["codex", "antigravity", "agents"] as const)(
        "leaves nothing of the old one between dsh and %s, there and back",
        (other) => {
          installAll("dsh");
          for (const platform of [other, "dsh"] as const) {
            sync(platform);
            expectOnly(platform);
          }
        },
      );

      it.each(["codex", "dsh", "antigravity", "agents"] as const)(
        "leaves nothing of %s for Claude Code or none",
        (from) => {
          installAll(from);
          sync("claude");
          expectOnly("claude");
          sync(from);
          expectOnly(from);
          sync("none");
          expect(readdirSync(root)).toEqual([]);
        },
      );

      it.each([
        ["codex", "agents"],
        ["codex", "dsh"],
        ["dsh", "codex"],
        ["codex", "antigravity"],
        ["antigravity", "agents"],
        ["dsh", "antigravity"],
      ] as const)(
        "replaces the one cairn section of a guide shared with the user's own text, from %s to %s",
        (from, to) => {
          installAll(from);
          writeFileSync(guide(from), `# mine\n\n${guideTemplate(from)}\nmore\n`);
          sync(to);
          expect(readFileSync(guide(to), "utf8")).toBe(`# mine\n\n${guideTemplate(to)}\nmore\n`);
        },
      );

      it("removes everything cairn put there when none is chosen, and nothing above the root", () => {
        installAll("claude");
        installAll("agents");
        sync("none");
        expect(readdirSync(root)).toEqual([]);
        expect(planOf("none").platforms).toEqual([
          nothing("claude"),
          nothing("codex"),
          nothing("dsh"),
          nothing("antigravity"),
          nothing("agents"),
        ]);
      });

      it("deletes files installed in another language", () => {
        installAll("claude");
        commitSkillSync(planSkillSync(root, "en", "agents"));
        expect(readdirSync(root).sort()).toEqual([".agents", "AGENTS.md"]);
        expect(planSkillSync(root, "en", "agents").platforms).toEqual([
          nothing("agents"),
          nothing("claude"),
          nothing("codex"),
          nothing("dsh"),
          nothing("antigravity"),
        ]);
      });

      it("keeps everything of the user's own, byte for byte", () => {
        installAll("claude");
        writeFileSync(join(root, ".claude", "settings.json"), "{}");
        mkdirSync(skill("claude", "my-skill"));
        writeFileSync(join(skill("claude", "my-skill"), "SKILL.md"), "mine\n");
        writeFileSync(join(skill("claude", "cairn-guide"), "notes.md"), "notes\n");
        writeFileSync(join(skill("claude", "cairn-plan"), "SKILL.md"), "changed\n");
        writeFileSync(guide("claude"), `前面\r\n\n${guideTemplate("claude")}\n后面`);
        sync("none");
        expect(files(root)).toEqual({
          [join(".claude", "settings.json")]: "{}",
          [join(".claude", "skills", "cairn-guide", "notes.md")]: "notes\n",
          [join(".claude", "skills", "my-skill", "SKILL.md")]: "mine\n",
          "CLAUDE.md": "前面\r\n\n\n后面",
        });
        expect(readdirSync(join(root, ".claude", "skills")).sort()).toEqual([
          "cairn-guide",
          "my-skill",
        ]);
        // 空了的 references/ 也删了
        expect(readdirSync(skill("claude", "cairn-guide"))).toEqual(["notes.md"]);
      });

      it("deletes a guide file with only blank lines left", () => {
        writeFileSync(guide("claude"), `\n  \n${guideTemplate("claude")}\n\t\n`);
        sync("none");
        expect(existsSync(guide("claude"))).toBe(false);
      });

      it("rewrites a guide shared through a link and keeps the link", () => {
        installAll("claude");
        writeFileSync(guide("claude"), `# mine\n\n${guideTemplate("claude")}`);
        symlinkSync("CLAUDE.md", guide("agents"));
        sync("agents");
        expect(readFileSync(guide("claude"), "utf8")).toBe(`# mine\n\n${guideTemplate("agents")}`);
        expect(lstatSync(guide("agents")).isSymbolicLink()).toBe(true);
        expect(existsSync(join(root, ".claude"))).toBe(false);
      });

      it("rewrites a skill folder shared through a link and keeps the link", () => {
        installAll("claude");
        mkdirSync(join(root, ".agents"));
        symlinkSync("../.claude/skills", join(root, ".agents", "skills"));
        sync("agents");
        expect(files(join(root, ".claude", "skills"))).toEqual(
          files(templatePath("agents", "skills")),
        );
        expect(lstatSync(join(root, ".agents", "skills")).isSymbolicLink()).toBe(true);
        expect(existsSync(guide("claude"))).toBe(false);
      });

      it("deletes the file behind a linked guide, not only the link", () => {
        writeFileSync(guide("agents"), guideTemplate("agents"));
        symlinkSync("AGENTS.md", guide("claude"));
        sync("none");
        // 断了的软链不处理
        expect(readdirSync(root)).toEqual(["CLAUDE.md"]);
      });

      it("stops at a linked folder when removing the empty ones", () => {
        mkdirSync(join(root, "shared"));
        cpSync(templatePath("claude", "skills"), join(root, "shared"), { recursive: true });
        mkdirSync(join(root, ".claude"));
        symlinkSync("../shared", join(root, ".claude", "skills"));
        sync("none");
        expect(readdirSync(join(root, "shared"))).toEqual([]);
        expect(lstatSync(join(root, ".claude", "skills")).isSymbolicLink()).toBe(true);
      });
    });
  });

  describe("copySkillFile", () => {
    const file = "references/dispatch.md";

    it("creates the one file and its missing parents", () => {
      const dir = skill("agents", "cairn-plan");
      copySkillFile("agents", "zh-CN", "cairn-plan", file, join(dir, file));
      expect(files(dir)).toEqual({
        [file]: readFileSync(templatePath("agents", `skills/cairn-plan/${file}`), "utf8"),
      });
    });

    it("overwrites the file and leaves the others alone", () => {
      const dir = skill("claude", "cairn-plan");
      mkdirSync(join(dir, "references"), { recursive: true });
      writeFileSync(join(dir, file), "mine");
      writeFileSync(join(dir, "SKILL.md"), "mine");
      copySkillFile("claude", "zh-CN", "cairn-plan", file, join(dir, file));
      expect(files(dir)).toEqual({
        "SKILL.md": "mine",
        [file]: readFileSync(templatePath("claude", `skills/cairn-plan/${file}`), "utf8"),
      });
    });
  });

  describe("copySkill", () => {
    it("creates the missing skill folder and its parents with the template's files", () => {
      for (const platform of ["claude", "codex", "dsh", "antigravity", "agents"] as const) {
        copySkill(platform, "zh-CN", "cairn-implement", skill(platform, "cairn-implement"));
        expect(files(skill(platform, "cairn-implement"))).toEqual(
          files(templatePath(platform, "skills/cairn-implement")),
        );
      }
      expect(readdirSync(join(root, LAYOUT.claude.skills))).toEqual(["cairn-implement"]);
    });

    it("overwrites the template's files and leaves other files in place", () => {
      const dir = skill("claude", "cairn-guide");
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "SKILL.md"), "mine");
      writeFileSync(join(dir, "notes.md"), "mine");
      copySkill("claude", "zh-CN", "cairn-guide", dir);
      expect(files(dir)).toEqual({
        ...files(templatePath("claude", "skills/cairn-guide")),
        "notes.md": "mine",
      });
    });
  });
});
