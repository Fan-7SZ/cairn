import { type Language, t } from "../utils/i18n.ts";
import { type Assignee, type Assignment, assigneeName } from "./assignee.ts";
import { CARD_TYPES, type CardState, type CardType, cardTypeName } from "./card.ts";

// 版本类型、发布时定号的规则、谁在核的标记和变更记录的生成

/** 列出版本类型: 发布时升哪一段 */
export const VERSION_TYPES = ["x", "y", "z"] as const;
export type VersionType = (typeof VERSION_TYPES)[number];

/** 把命令行写的类型转成版本类型, 大小写都认, 不对就抛错 */
export function parseVersionType(value: string): VersionType {
  const type = VERSION_TYPES.find((v) => v === value.toLowerCase());
  if (type === undefined) throw new Error(t("version.invalidType", { type: value }));
  return type;
}

/** 返回版本类型的显示名, 按输出语言 */
export function versionTypeName(type: VersionType): string {
  switch (type) {
    case "x":
      return t("version.type.x");
    case "y":
      return t("version.type.y");
    case "z":
      return t("version.type.z");
  }
}

/** 返回列表里按版本类型排在第几: Z、Y、X, 最后是 null; 只有没发布的版本给类型, 没进版本、已发布、绑定产品层的都给 null */
export function versionTypeRank(type: VersionType | null): number {
  switch (type) {
    case "z":
      return 0;
    case "y":
      return 1;
    case "x":
      return 2;
    case null:
      return 3;
  }
}

/** 检查这类卡片能不能放进这类版本 */
export function fitsType(cardType: CardType | null, type: VersionType): boolean {
  return !(type === "z" && cardType === "story");
}

/** 描述版本号拆成的三段数字 */
export type XYZ = [number, number, number];

const XYZ_PATTERN = /^(\d+)\.(\d+)\.(\d+)$/;

/** 判断是不是三段数字的版本号 */
export function isVersionNumber(text: string): boolean {
  return XYZ_PATTERN.test(text);
}

/** 把版本号拆成三段数字, 格式不对就抛错 */
export function grabXYZNumber(versionNumber: string): XYZ {
  const match = versionNumber.match(XYZ_PATTERN);
  if (!match) throw new Error(t("version.invalidNumber", { number: versionNumber }));
  const [, x, y, z] = match;
  return [Number(x), Number(y), Number(z)];
}

/** 按三段数字比较两个版本号 */
export function compareNumber(a: string, b: string): number {
  const [ax, ay, az] = grabXYZNumber(a);
  const [bx, by, bz] = grabXYZNumber(b);
  return ax - bx || ay - by || az - bz;
}

/** 按已发布的版本号和这个版本的类型, 算出基准和发布时给的版本号 */
export function releaseNumber(
  released: readonly string[],
  type: VersionType,
): { base: string; number: string } {
  const base = released.reduce((max, n) => (compareNumber(n, max) > 0 ? n : max), "0.0.0");
  const [x, y, z] = grabXYZNumber(base);
  switch (type) {
    case "x":
      return { base, number: `${x + 1}.0.0` };
    case "y":
      return { base, number: `${x}.${y + 1}.0` };
    case "z":
      return { base, number: `${x}.${y}.${z + 1}` };
  }
}

/** 描述排序用到的版本字段 */
export type VersionKey = { id: string; number: string | null };

/** 返回版本在输出里的写法: 已发布的写版本号, 没发布的写编号 */
export function versionLabel(version: VersionKey): string {
  return version.number ?? version.id;
}

/** 排列版本: 没发布的在前, 按编号从新到旧; 已发布的在后, 按版本号从大到小 */
export function sortVersions<T extends VersionKey>(versions: readonly T[]): T[] {
  return [...versions].sort((a, b) => {
    if (a.number === null || b.number === null) {
      if (a.number !== null) return 1;
      if (b.number !== null) return -1;
      return Number(b.id.slice(1)) - Number(a.id.slice(1));
    }
    return compareNumber(b.number, a.number);
  });
}

/** 描述正在核版本的一方, 停下来等人的不算 */
export type VersionChecker = Exclude<Assignee, "user">;

/** 返回正在核版本的一方, 没标记过或轮到人了是 null */
export function versionChecker(assignee: Assignee | null): VersionChecker | null {
  return assignee === "user" ? null : assignee;
}

/** 返回版本上谁在核的标签名 */
export function versionAssigneeName(assignment: Assignment): string {
  switch (assignment.assignee) {
    case "agent":
      return t("version.checking.agent");
    case "subagent":
      return t("version.checking.subagent");
    case "user":
      return assigneeName(assignment);
  }
}

/** 描述 card pick 选出来的去处 */
export type PickChoice = { kind: "existing"; id: string } | { kind: "new" } | { kind: "product" };

/** 描述挑不进那个版本的原因 */
export type PickBlockReason = "storyNotInPatch" | "verified" | "checking";

/** 描述 card pick 列出的一个进行中的版本 */
export type PickVersion = {
  id: string;
  type: VersionType;
  goal?: string;
  verified: boolean;
  /** agent 或子 agent 正在核 */
  checking: boolean;
  /** 有核对结果: 通过、没通过或需要人工操作 */
  checked: boolean;
};

/** 描述版本收不收要放进去的卡片, 不收的带原因 */
export type VersionAccepts = { allowed: true } | { allowed: false; reason: PickBlockReason };

/** 判断版本收不收要放进去的卡片, hasStory 是里面有没有 Story */
export function versionAccepts(version: PickVersion, hasStory: boolean): VersionAccepts {
  if (hasStory && !fitsType("story", version.type)) {
    return { allowed: false, reason: "storyNotInPatch" };
  }
  if (version.verified) return { allowed: false, reason: "verified" };
  if (version.checking) return { allowed: false, reason: "checking" };
  return { allowed: true };
}

/** 描述 card pick 选去处时的一个选项 */
export type PickOption = { choice: PickChoice; version?: PickVersion } & VersionAccepts;

/** 列出 card pick 选去处的选项: 进行中的版本照给的顺序, 然后新建, Spike 再加产品层 */
export function pickOptions(
  versions: readonly PickVersion[],
  cardType: CardType | null,
): PickOption[] {
  const options = versions.map(
    (version): PickOption => ({
      choice: { kind: "existing", id: version.id },
      version,
      ...versionAccepts(version, cardType === "story"),
    }),
  );
  options.push({ choice: { kind: "new" }, allowed: true });
  if (cardType === "spike") options.push({ choice: { kind: "product" }, allowed: true });
  return options;
}

/** 描述写进变更记录的一张卡 */
export type ChangelogCard = {
  id: string;
  type: CardType | null;
  state: CardState;
  title: string;
  tasks: { id: string; title: string }[];
};

/** 描述一个版本写变更记录要用的内容 */
export type ChangelogVersion = { number: string; goal?: string; cards: ChangelogCard[] };

/** 生成 release.md 的全文, 段标题按项目语言 */
export function formatChangelog(version: ChangelogVersion, language: Language): string {
  const lines = [`# ${version.number}`];
  if (version.goal) lines.push("", version.goal);
  for (const type of CARD_TYPES) {
    const done = version.cards.filter((c) => c.type === type && c.state === "done");
    if (done.length === 0) continue;
    lines.push("", `## ${cardTypeName(type, language)}`, "");
    for (const c of done) {
      lines.push(`- ${c.id} ${c.title}`);
      for (const task of c.tasks) lines.push(`  - ${task.id} ${task.title}`);
    }
  }
  return `${lines.join("\n")}\n`;
}
