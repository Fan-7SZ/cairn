import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LocateError, locateRoot, mainWorktreeOf } from "../src/store/locate.ts";
import { t } from "../src/utils/i18n.ts";
import { captured } from "./utils/captured.ts";

describe("locateRoot", () => {
  let base: string;
  let root: string;

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "cairn-locate-"));
    root = join(base, "proj");
    mkdirSync(join(root, ".cairn"), { recursive: true });
    mkdirSync(join(root, "project", "src"), { recursive: true });
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  it("walks up from a nested directory to the project folder", () => {
    expect(locateRoot(join(root, "project", "src"))).toBe(root);
  });

  it("finds the project folder itself", () => {
    expect(locateRoot(root)).toBe(root);
  });

  it("ignores a file named .cairn", () => {
    const fake = join(base, "fake");
    mkdirSync(fake);
    writeFileSync(join(fake, ".cairn"), "");
    const error = captured(() => locateRoot(fake));
    expect((error as LocateError).message).toBe(t("common.store.notProject", { from: fake }));
  });

  it("throws when nothing above has .cairn", () => {
    expect(() => locateRoot(base)).toThrow(LocateError);
  });
});

/** 夹具: 真的 git 仓库; 不依赖全局 git 配置, 输出不打到测试里 */
function git(cwd: string, ...args: string[]): void {
  execFileSync(
    "git",
    ["-c", "init.defaultBranch=main", "-c", "user.name=t", "-c", "user.email=t@t", ...args],
    {
      cwd,
      stdio: "pipe",
    },
  );
}

/** 在 dir 建一个有一个提交的仓库 (worktree add 之前要有提交) */
function initRepo(dir: string): void {
  mkdirSync(dir, { recursive: true });
  git(dir, "init", "-q");
  git(dir, "commit", "-q", "--allow-empty", "-m", "init");
}

function addWorktree(repo: string, path: string, ...flags: string[]): void {
  git(repo, "worktree", "add", "-q", ...flags, path);
}

describe("git worktree", () => {
  // macOS 的 tmpdir 是符号链接, git 写进 .git 文件的是真实路径; 夹具一开始就用真实路径
  let base: string;
  let repo: string;

  beforeEach(() => {
    base = realpathSync(mkdtempSync(join(tmpdir(), "cairn-worktree-")));
    repo = join(base, "repo");
    initRepo(repo);
  });

  afterEach(() => {
    rmSync(base, { recursive: true, force: true });
  });

  describe("mainWorktreeOf", () => {
    it("returns worktree and main for a worktree outside the repo, from its root and subfolders", () => {
      const wt = join(base, "wt", "feature-x");
      addWorktree(repo, wt);
      mkdirSync(join(wt, "apps", "web"), { recursive: true });
      expect(mainWorktreeOf(wt)).toEqual({ worktree: wt, main: repo });
      expect(mainWorktreeOf(join(wt, "apps", "web"))).toEqual({ worktree: wt, main: repo });
    });

    it("returns worktree and main for a worktree inside the repo", () => {
      const wt = join(repo, ".claude", "worktrees", "x");
      addWorktree(repo, wt);
      expect(mainWorktreeOf(wt)).toEqual({ worktree: wt, main: repo });
    });

    it("resolves relative gitdir and commondir paths", () => {
      const wt = join(base, "rel");
      addWorktree(repo, wt, "--relative-paths");
      expect(mainWorktreeOf(wt)).toEqual({ worktree: wt, main: repo });
    });

    it("returns null in the main worktree", () => {
      mkdirSync(join(repo, "src"));
      expect(mainWorktreeOf(repo)).toBeNull();
      expect(mainWorktreeOf(join(repo, "src"))).toBeNull();
    });

    it("stops at the nearest .git: a repo nested in a worktree is not that worktree", () => {
      const wt = join(base, "wt");
      addWorktree(repo, wt);
      const nested = join(wt, "vendor", "lib");
      initRepo(nested);
      expect(mainWorktreeOf(nested)).toBeNull();
    });

    it("returns null when there is no .git above", () => {
      const plain = join(base, "plain");
      mkdirSync(plain);
      expect(mainWorktreeOf(plain)).toBeNull();
    });

    it("returns null for a malformed .git file", () => {
      const bad = join(base, "bad");
      mkdirSync(bad);
      writeFileSync(join(bad, ".git"), "not a gitdir line\n");
      expect(mainWorktreeOf(bad)).toBeNull();
      writeFileSync(join(bad, ".git"), "gitdir: \n");
      expect(mainWorktreeOf(bad)).toBeNull();
      writeFileSync(join(bad, ".git"), "");
      expect(mainWorktreeOf(bad)).toBeNull();
    });

    it("returns null when gitdir does not exist", () => {
      const bad = join(base, "bad");
      mkdirSync(bad);
      writeFileSync(join(bad, ".git"), `gitdir: ${join(base, "missing")}\n`);
      expect(mainWorktreeOf(bad)).toBeNull();
    });

    it("returns null for a submodule-style .git file (gitdir without commondir)", () => {
      const modules = join(repo, ".git", "modules", "sub");
      mkdirSync(modules, { recursive: true });
      const sub = join(repo, "sub");
      mkdirSync(sub);
      writeFileSync(join(sub, ".git"), "gitdir: ../.git/modules/sub\n");
      expect(mainWorktreeOf(sub)).toBeNull();
    });

    it("returns null for a worktree of a bare repo", () => {
      const bare = join(base, "bare.git");
      git(base, "init", "-q", "--bare", bare);
      const wt = join(base, "bwt");
      git(bare, "worktree", "add", "-q", "--orphan", wt);
      expect(mainWorktreeOf(wt)).toBeNull();
    });
  });

  describe("locateRoot in worktrees", () => {
    it("finds the main worktree's .cairn from a worktree outside the repo and its subfolders", () => {
      mkdirSync(join(repo, ".cairn"));
      const wt = join(base, "wt", "feature-x");
      addWorktree(repo, wt);
      mkdirSync(join(wt, "apps", "web", "src"), { recursive: true });
      expect(locateRoot(wt)).toBe(repo);
      expect(locateRoot(join(wt, "apps", "web", "src"))).toBe(repo);
    });

    it("finds the main worktree's .cairn from a worktree inside the repo", () => {
      mkdirSync(join(repo, ".cairn"));
      const wt = join(repo, ".claude", "worktrees", "x");
      addWorktree(repo, wt);
      expect(locateRoot(wt)).toBe(repo);
    });

    it("keeps the relative path: .cairn in a subfolder of the main worktree", () => {
      const project = join(repo, "apps", "web");
      mkdirSync(join(project, ".cairn"), { recursive: true });
      const wt = join(base, "wt");
      addWorktree(repo, wt);
      // src 只在 worktree 里有, 主工作区里没有, 照样往上找
      mkdirSync(join(wt, "apps", "web", "src"), { recursive: true });
      expect(locateRoot(join(wt, "apps", "web", "src"))).toBe(project);
      expect(() => locateRoot(wt)).toThrow(LocateError);
    });

    it("finds the outer folder in the outer layout (.cairn next to the repo)", () => {
      const outer = join(base, "outer");
      const project = join(outer, "project");
      initRepo(project);
      mkdirSync(join(outer, ".cairn"));
      mkdirSync(join(project, "src"));
      const inside = join(project, ".claude", "worktrees", "x");
      addWorktree(project, inside);
      const outside = join(base, "wt-out");
      addWorktree(project, outside);
      mkdirSync(join(outside, "src"));
      expect(locateRoot(project)).toBe(outer);
      expect(locateRoot(join(project, "src"))).toBe(outer);
      expect(locateRoot(inside)).toBe(outer);
      expect(locateRoot(outside)).toBe(outer);
      expect(locateRoot(join(outside, "src"))).toBe(outer);
    });

    it("walks up from cwd in the main worktree", () => {
      mkdirSync(join(repo, ".cairn"));
      mkdirSync(join(repo, "src"));
      expect(locateRoot(join(repo, "src"))).toBe(repo);
    });

    it("walks up from cwd for a submodule-style .git file", () => {
      const modules = join(repo, ".git", "modules", "sub");
      mkdirSync(modules, { recursive: true });
      const sub = join(repo, "sub");
      mkdirSync(join(sub, ".cairn"), { recursive: true });
      mkdirSync(join(sub, "src"));
      writeFileSync(join(sub, ".git"), "gitdir: ../.git/modules/sub\n");
      expect(locateRoot(join(sub, "src"))).toBe(sub);
    });

    it("walks up from cwd in a worktree of a bare repo", () => {
      const bare = join(base, "bare.git");
      git(base, "init", "-q", "--bare", bare);
      const wt = join(base, "bwt");
      git(bare, "worktree", "add", "-q", "--orphan", wt);
      mkdirSync(join(wt, ".cairn"));
      mkdirSync(join(wt, "src"));
      expect(locateRoot(join(wt, "src"))).toBe(wt);
    });

    it("walks up from cwd outside git", () => {
      const plain = join(base, "plain");
      mkdirSync(join(plain, ".cairn"), { recursive: true });
      mkdirSync(join(plain, "src"));
      expect(locateRoot(join(plain, "src"))).toBe(plain);
    });

    it("prefers the nearest .cairn when the main worktree and its parent both have one", () => {
      mkdirSync(join(base, ".cairn"));
      mkdirSync(join(repo, ".cairn"));
      const wt = join(base, "wt");
      addWorktree(repo, wt);
      expect(locateRoot(wt)).toBe(repo);
      expect(locateRoot(repo)).toBe(repo);
    });

    it("throws LocateError with the original cwd when nothing is found from a worktree", () => {
      const wt = join(base, "wt");
      addWorktree(repo, wt);
      const caught = captured(() => locateRoot(wt));
      expect(caught).toBeInstanceOf(LocateError);
      expect((caught as LocateError).from).toBe(wt);
      expect((caught as LocateError).message).toBe(t("common.store.notProject", { from: wt }));
    });
  });
});
