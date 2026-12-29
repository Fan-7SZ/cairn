import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

// 按文件名认 checks/ 里一轮一个的核对记录

/** 描述一份核对记录, 文件名认不出轮次和日期的只有文件名 */
export type CheckRecord = { path: string } & ({ round: number; date: string } | { name: string });

/** 列出目录这一层的核对记录, 认得出来的带轮次和日期: 合写法的在前, 最新一轮在最上面, 其余 md 按文件名排在后 */
export function readCheckRecords(dir: string): CheckRecord[] {
  const { rounds, others } = readRecords(dir);
  return [
    ...rounds.toReversed().map(({ name, round, date }) => ({ path: join(dir, name), round, date })),
    ...others.map((name) => ({ path: join(dir, name), name })),
  ];
}

/** 列出目录这一层的核对记录的路径 */
export function listCheckRecords(dir: string): string[] {
  return readCheckRecords(dir).map((record) => record.path);
}

/** 计算下一轮核对记录的轮次、日期和该写的路径 */
export function nextCheckRound(dir: string): { path: string; round: number; date: string } {
  // 排好序后最后一个的轮次最大
  const round = (readRecords(dir).rounds.at(-1)?.round ?? 0) + 1;
  const date = today();
  return { path: join(dir, `${date}-round-${round}.md`), round, date };
}

/** 计算下一轮核对记录该写的路径 */
export function nextCheckRecord(dir: string): string {
  return nextCheckRound(dir).path;
}

type Round = { name: string; date: string; round: number };

/** 读出目录这一层的 md 文件, 按文件名合不合写法分成两份并排好序 */
function readRecords(dir: string): { rounds: Round[]; others: string[] } {
  if (!existsSync(dir)) return { rounds: [], others: [] };
  const names = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
    .map((entry) => entry.name);
  const rounds = names
    .map((name) => /^(\d{4}-\d{2}-\d{2})-round-(\d+)\.md$/.exec(name))
    .filter((match) => match !== null)
    .map((match) => ({ name: match[0], date: match[1] ?? "", round: Number(match[2]) }))
    .sort((a, b) => a.round - b.round || a.date.localeCompare(b.date));
  const matched = new Set(rounds.map((r) => r.name));
  return { rounds, others: names.filter((name) => !matched.has(name)).sort() };
}

/** 返回本地时间的当天, 写成 YYYY-MM-DD */
function today(): string {
  const now = new Date();
  const two = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}
