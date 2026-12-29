import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { versionCheckRecords } from "../src/services/versions.ts";
import { listCheckRecords, nextCheckRecord, readCheckRecords } from "../src/store/check-records.ts";

// 核对记录一轮一个文件: 认文件名、排先后、算下一轮

describe("check records", () => {
  let base: string;
  let dir: string;

  beforeEach(() => {
    base = mkdtempSync(join(tmpdir(), "cairn-checks-"));
    dir = join(base, "checks");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    rmSync(base, { recursive: true, force: true });
  });

  /** 建好 checks/ 和里面的文件, 内容随意 */
  function put(...names: string[]): void {
    mkdirSync(dir, { recursive: true });
    for (const name of names) writeFileSync(join(dir, name), "随便写的");
  }

  /** 把现在定在这个本地时间 */
  function now(...local: [number, number, number, number, number]): void {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date(...local) });
  }

  const paths = (...names: string[]) => names.map((name) => join(dir, name));

  describe("listCheckRecords", () => {
    it("gives nothing without the folder or with an empty one", () => {
      expect(listCheckRecords(dir)).toEqual([]);
      put();
      expect(listCheckRecords(dir)).toEqual([]);
    });

    it("puts the latest round first, by number, not by date or name", () => {
      put("2026-12-24-round-1.md", "2026-12-23-round-10.md", "2026-12-23-round-9.md");
      expect(listCheckRecords(dir)).toEqual(
        paths("2026-12-23-round-10.md", "2026-12-23-round-9.md", "2026-12-24-round-1.md"),
      );
    });

    it("puts the later date of the same round first", () => {
      put("2026-12-22-round-2.md", "2026-12-21-round-2.md", "2026-12-25-round-1.md");
      expect(listCheckRecords(dir)).toEqual(
        paths("2026-12-22-round-2.md", "2026-12-21-round-2.md", "2026-12-25-round-1.md"),
      );
    });

    it("puts the other md files last, by name", () => {
      const others = [
        "0-随手记.md",
        "2026-12-24-round-1.md.md",
        "2026-12-24-round-x.md",
        "2026-12-24-round.md",
        "a2026-12-24-round-1.md",
      ];
      put(...others.toReversed(), "2026-12-24-round-3.md");
      expect(listCheckRecords(dir)).toEqual(paths("2026-12-24-round-3.md", ...others));
    });

    it("leaves out what is not an md file and does not look into folders", () => {
      put(".DS_Store", "截图.png", "2026-12-24-round-1.txt", "2026-12-24-round-2.md");
      mkdirSync(join(dir, "旧的"));
      writeFileSync(join(dir, "旧的", "2026-12-01-round-1.md"), "");
      mkdirSync(join(dir, "2026-12-01-round-1.md"));
      expect(listCheckRecords(dir)).toEqual(paths("2026-12-24-round-2.md"));
    });
  });

  describe("readCheckRecords", () => {
    it("gives the round and the date when the name has them, only the name otherwise", () => {
      put("手写的.md", "2026-12-24-round-2.md", "2026-12-23-round-10.md", "2026-12-24-round-x.md");
      expect(readCheckRecords(dir)).toEqual([
        { path: join(dir, "2026-12-23-round-10.md"), round: 10, date: "2026-12-23" },
        { path: join(dir, "2026-12-24-round-2.md"), round: 2, date: "2026-12-24" },
        { path: join(dir, "2026-12-24-round-x.md"), name: "2026-12-24-round-x.md" },
        { path: join(dir, "手写的.md"), name: "手写的.md" },
      ]);
    });
  });

  describe("versionCheckRecords", () => {
    it("puts its own first and the merged ones after, each with the latest round first", () => {
      const putIn = (folder: string, name: string) => {
        const checks = join(base, folder, "checks");
        mkdirSync(checks, { recursive: true });
        writeFileSync(join(checks, name), "随便写的");
        return join(checks, name);
      };
      const own = putIn(".", "2026-12-24-round-2.md");
      const ownFirst = putIn(".", "2026-12-22-round-1.md");
      const merged = putIn("from-V5", "2026-12-19-round-1.md");
      const mergedLater = putIn("from-V5", "2026-12-25-round-3.md");
      const byHand = putIn("from-V5", "手写的.md");
      const nested = putIn("from-V5/from-V3", "2026-12-18-round-1.md");
      expect(versionCheckRecords(base)).toEqual([
        { path: own, round: 2, date: "2026-12-24" },
        { path: ownFirst, round: 1, date: "2026-12-22" },
        { path: mergedLater, round: 3, date: "2026-12-25", from: "V5" },
        { path: merged, round: 1, date: "2026-12-19", from: "V5" },
        { path: byHand, name: "手写的.md", from: "V5" },
        { path: nested, round: 1, date: "2026-12-18", from: "V3" },
      ]);
    });
  });

  describe("nextCheckRecord", () => {
    it("starts at round 1 and does not make the folder", () => {
      now(2026, 0, 5, 12, 0);
      expect(nextCheckRecord(dir)).toBe(join(dir, "2026-01-05-round-1.md"));
      expect(existsSync(dir)).toBe(false);
    });

    it("adds one to the largest round whatever the dates and the gaps", () => {
      now(2026, 11, 23, 12, 0);
      put("2026-12-22-round-2.md", "2026-12-20-round-10.md", "2026-12-23-round-9.md");
      expect(nextCheckRecord(dir)).toBe(join(dir, "2026-12-23-round-11.md"));
    });

    it("counts only this folder's files named the right way", () => {
      now(2026, 11, 23, 12, 0);
      put("随手记.md", "2026-12-24-round-x.md", "2026-12-24-round-8.txt");
      mkdirSync(join(dir, "from-V5"));
      writeFileSync(join(dir, "from-V5", "2026-12-20-round-7.md"), "");
      expect(nextCheckRecord(dir)).toBe(join(dir, "2026-12-23-round-1.md"));
    });

    it.each([
      { zone: "Asia/Shanghai", at: "2026-12-22T17:30:00Z", local: "2026-12-23" },
      { zone: "America/Los_Angeles", at: "2026-12-23T03:30:00Z", local: "2026-12-22" },
    ])("takes the local day, not the UTC one: $zone", ({ zone, at, local }) => {
      vi.stubEnv("TZ", zone);
      vi.useFakeTimers({ toFake: ["Date"], now: new Date(at) });
      expect(at.slice(0, 10)).not.toBe(local);
      expect(nextCheckRecord(dir)).toBe(join(dir, `${local}-round-1.md`));
    });
  });
});
