import { existsSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { join } from "node:path";
import writeFileAtomic from "write-file-atomic";
import type { Assignment } from "../domain/assignee.ts";
import { TERMINAL_STATES } from "../domain/card.ts";
import {
  type GateItem,
  gateName,
  insertGate,
  moveGate,
  removeGate,
  renameGate,
  setCheck,
} from "../domain/gates.ts";
import {
  applyItemChange,
  type Item,
  type ItemChange,
  type ItemList,
  withOptional,
} from "../domain/items.ts";
import {
  applyMaterialChange,
  type Material,
  type MaterialChange,
  type MaterialList,
} from "../domain/materials.ts";
import {
  type ChangelogVersion,
  formatChangelog,
  grabXYZNumber,
  type PickVersion,
  releaseNumber,
  sortVersions,
  type VersionAccepts,
  type VersionType,
  versionAccepts,
  versionChecker,
  versionLabel,
} from "../domain/version.ts";
import { type CheckRecord, nextCheckRecord, readCheckRecords } from "../store/check-records.ts";
import { createVersion } from "../store/create.ts";
import { type CardRow, moveVersionCards } from "../store/db/cards.ts";
import { insertHistory, listHistory } from "../store/db/history.ts";
import { NotFoundError, normalizeId, peekId } from "../store/db/ids.ts";
import { listTasks } from "../store/db/tasks.ts";
import {
  findVersion,
  listVersions,
  queryCardsByVersion,
  releaseVersion,
  removeVersion,
  sealVersion,
  updateVersionAssignment,
  updateVersionType,
  updateVersionVerified,
  type VersionRow,
} from "../store/db/versions.ts";
import { cairnPaths, cardPaths, taskPaths, versionPaths } from "../store/paths.ts";
import { readCard } from "../store/schemas/card.ts";
import { readGates, readGateTemplate, writeGates } from "../store/schemas/gates.ts";
import { readTask } from "../store/schemas/task.ts";
import { readVersion, type Version, writeVersion } from "../store/schemas/version.ts";
import { t } from "../utils/i18n.ts";
import { type CardBrief, cardBrief } from "./briefs.ts";
import { projectLanguage } from "./config.ts";
import type { Ctx, EditAccess, EditTarget } from "./context.ts";
import { RefusedError } from "./errors.ts";

// 版本的用例: 看、建、删、合并、改、确认、标记谁在核、发布、检查点

/** 按编号或已发布的版本号找版本, 找不到抛错 */
export function getVersion(ctx: Ctx, ref: string): VersionRow {
  const row = findVersion(ctx.db, ref);
  if (!row) {
    const number = normalizeId(ref);
    throw new NotFoundError(number, t("version.notFound", { number }));
  }
  return row;
}

/** 列出全部版本: 没发布的在前, 按编号从新到旧; 已发布的在后, 按版本号从大到小 */
function sortedVersions(ctx: Ctx): VersionRow[] {
  return sortVersions(listVersions(ctx.db));
}

/** 读出下一个新建的版本会拿到的编号 */
export function nextVersionId(ctx: Ctx): string {
  return peekId(ctx.db, "version");
}

/** 返回填的内容, 空的、只有空格的算没填 */
function filled(text: string): string | undefined {
  return text.trim() === "" ? undefined : text;
}

/** 新建一个版本, 目标空着就不写, 返回编号和 version.json 的路径 */
export function createNewVersion(
  ctx: Ctx,
  type: VersionType,
  goal?: string,
  extraGates: string[] = [],
): { id: string; json: string } {
  const template = readGateTemplate(cairnPaths(ctx.root).gateTemplate);
  return createVersion(ctx.db, ctx.root, {
    type,
    goal: goal === undefined ? undefined : filled(goal),
    gates: [...template, ...extraGates],
  });
}

/** 列出 card pick 能选的进行中版本, 按编号从新到旧 */
export function pickVersions(ctx: Ctx): PickVersion[] {
  return sortedVersions(ctx)
    .filter((v) => v.released_at === null)
    .map((v) => {
      const { goal } = readVersion(versionPaths(ctx.root, v.id).json);
      const version = {
        id: v.id,
        type: v.type,
        verified: v.verified_at !== null,
        checking: versionChecker(v.assignee) !== null,
        checked: v.assignee === "user",
      };
      return goal === undefined ? version : { ...version, goal };
    });
}

// ---------- 看 ----------

/** 描述版本列表里的一个版本 */
export type VersionSummary = { row: VersionRow; goal?: string; cards: CardBrief[] };

/** 列出版本, 每个带目标和卡片 */
export function listVersionSummaries(
  ctx: Ctx,
  which: "unreleased" | "released" | "all",
): VersionSummary[] {
  const rows = sortedVersions(ctx).filter(
    (v) => which === "all" || (which === "released") === (v.released_at !== null),
  );
  return rows.map((row) => ({
    row,
    goal: readVersion(versionPaths(ctx.root, row.id).json).goal,
    cards: queryCardsByVersion(ctx.db, row.id).map((c) => cardBrief(ctx, c)),
  }));
}

/** 描述版本详情要显示的内容 */
export type VersionDetail = {
  row: VersionRow;
  goal?: string;
  build?: string;
  tag?: string;
  materials: Material[];
  cards: CardBrief[];
  /** 发布时写的版本说明, 没发布、发布时没写的是 null */
  notes: string | null;
  /** release.md 的每一行, 没发布、文件不在时是空的 */
  changelog: string[];
  gates: GateItem[];
  path: string;
  /** 每一轮核对记录的路径, 合并进来的版本的排在后面 */
  checkRecords: string[];
};

/** 描述版本的一份核对记录, 合并进来的带原来版本的编号 */
export type VersionCheckRecord = CheckRecord & { from?: string };

/** 列出版本目录下的核对记录: 先是自己 checks/ 里的, 再是 from-<编号>/ 里合并进来的 */
export function versionCheckRecords(dir: string): VersionCheckRecord[] {
  const merged = readdirSync(dir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => /^from-V(\d+)$/.exec(entry.name))
    .filter((match) => match !== null)
    .map((match) => ({ name: match[0], no: Number(match[1]) }))
    .sort((a, b) => a.no - b.no);
  return [
    ...readCheckRecords(join(dir, "checks")),
    ...merged.flatMap(({ name, no }) =>
      // 里面还有合并进来的, 自己带着原来的编号
      versionCheckRecords(join(dir, name)).map((record) => ({ from: `V${no}`, ...record })),
    ),
  ];
}

/** 读出发布时写的版本说明 */
function releaseNotes({ db }: Ctx, id: string): string | null {
  return listHistory(db, "version", id).find((row) => row.to_state === "released")?.message ?? null;
}

export function versionDetail(ctx: Ctx, ref: string): VersionDetail {
  const row = getVersion(ctx, ref);
  const vp = versionPaths(ctx.root, row.id);
  const { goal, build, tag, materials } = readVersion(vp.json);
  const released = row.released_at !== null && existsSync(vp.release);
  return {
    row,
    goal,
    build,
    tag,
    materials: materials ?? [],
    cards: released ? [] : queryCardsByVersion(ctx.db, row.id).map((c) => cardBrief(ctx, c)),
    notes: releaseNotes(ctx, row.id),
    changelog: released ? readFileSync(vp.release, "utf8").trimEnd().split("\n") : [],
    gates: readGates(vp.gates),
    path: released ? vp.release : vp.json,
    checkRecords: versionCheckRecords(vp.dir).map((record) => record.path),
  };
}

// ---------- 删、合并 ----------

/** 删除一个没发布、没挂卡片的版本, 返回编号 */
export function deleteVersion(ctx: Ctx, ref: string): string {
  const { db, root } = ctx;
  return db
    .transaction(() => {
      const { id } = getUnreleased(ctx, ref);
      const cards = queryCardsByVersion(db, id);
      if (cards.length > 0) {
        throw new Error(
          t("version.removeHasCards", { number: id, cards: cards.map((c) => c.id).join(", ") }),
        );
      }
      rmSync(versionPaths(root, id).dir, { recursive: true, force: true });
      removeVersion(db, id);
      return id;
    })
    .immediate();
}

/** 描述合并时能选的一个目标版本, 收不进去的带原因 */
export type MergeOption = { version: PickVersion } & VersionAccepts;

/** 列出合并一个版本时能选的目标版本: 别的没发布的版本, 按编号从新到旧 */
export function mergeOptions(ctx: Ctx, ref: string): MergeOption[] {
  const from = getVersion(ctx, ref);
  const hasStory = storiesIn(ctx, from.id).length > 0;
  return pickVersions(ctx)
    .filter((version) => version.id !== from.id)
    .map((version) => ({ version, ...versionAccepts(version, hasStory) }));
}

/** 描述合并的结果: 被并入的版本、目标版本、挪过去的卡片和目录移到的位置 */
export type MergeResult = { from: string; into: string; cards: CardBrief[]; dir: string };

/** 把一个版本的卡片全部改挂到目标版本, 清掉目标版本谁在核的标记, 再把它的目录移进目标版本; 有一条前提不满足就抛错, 什么都不改 */
export function mergeVersion(ctx: Ctx, ref: string, intoRef: string): MergeResult {
  const { db, root } = ctx;
  return db
    .transaction(() => {
      const from = getVersion(ctx, ref);
      const into = getVersion(ctx, intoRef);
      requireUnreleased(from);
      requireUnreleased(into);
      if (from.id === into.id) throw new Error(t("version.mergeSelf", { number: from.id }));
      requireAcceptsCards(into);
      if (into.type === "z") requireNoStories(ctx, from);
      const cards = queryCardsByVersion(db, from.id).map((c) => cardBrief(ctx, c));
      moveVersionCards(db, from.id, into.id);
      updateVersionAssignment(db, into.id, null);
      removeVersion(db, from.id);
      const dir = join(versionPaths(root, into.id).dir, `from-${from.id}`);
      // 放在最后: 移不动时抛错, 上面写库的跟着退回
      renameSync(versionPaths(root, from.id).dir, dir);
      return { from: from.id, into: into.id, cards, dir };
    })
    .immediate();
}

// ---------- 改类型、目标、构建号和标签 ----------

export type ReleaseRecord = { build?: string; tag?: string };

/** 描述 version set 要改的字段 */
export type VersionChange = ReleaseRecord & { type?: VersionType; goal?: string };

/** 查出版本里的 Story */
function storiesIn(ctx: Ctx, id: string): CardRow[] {
  return queryCardsByVersion(ctx.db, id).filter((c) => c.type === "story");
}

/** 检查版本里没有 Story, 有就抛错并列出 */
function requireNoStories(ctx: Ctx, row: VersionRow): void {
  const stories = storiesIn(ctx, row.id);
  if (stories.length > 0) {
    throw new Error(
      t("version.hasStories", { number: row.id, cards: stories.map((c) => c.id).join(", ") }),
    );
  }
}

/** 修改版本的类型、目标、构建号和标签; 有一项不能改就整条不写, 返回写成了什么 */
export function setVersion(
  ctx: Ctx,
  ref: string,
  change: VersionChange,
): VersionChange & { label: string } {
  const { type, goal, ...record } = change;
  const row =
    goal !== undefined
      ? getUnverified(ctx, ref)
      : type !== undefined
        ? getUnreleased(ctx, ref)
        : getVersion(ctx, ref);
  if (type === "z") requireNoStories(ctx, row);
  const rewrites = goal !== undefined || record.build !== undefined || record.tag !== undefined;
  const version = ctx.db
    .transaction(() => {
      if (type !== undefined) updateVersionType(ctx.db, row.id, type);
      if (!rewrites) return undefined;
      return rewriteVersion(ctx, row, (current) => {
        const recorded = withRecord(current, record);
        if (goal === undefined) return recorded;
        return withOptional(recorded, "goal", filled(goal));
      });
    })
    .immediate();
  return {
    label: versionLabel(row),
    ...(type === undefined ? {} : { type }),
    ...(goal === undefined ? {} : { goal: version?.goal ?? "" }),
    ...(record.build === undefined ? {} : { build: version?.build ?? "" }),
    ...(record.tag === undefined ? {} : { tag: version?.tag ?? "" }),
  };
}

/** 把构建号和标签合进版本内容, 给空的就去掉 */
function withRecord(version: Version, { build, tag }: ReleaseRecord): Version {
  const built = build === undefined ? version : withOptional(version, "build", filled(build));
  return tag === undefined ? built : withOptional(built, "tag", filled(tag));
}

// ---------- 列表字段 ----------

/** 修改 version.json, 返回写回后的内容 */
function rewriteVersion(ctx: Ctx, row: VersionRow, fn: (version: Version) => Version): Version {
  const { json } = versionPaths(ctx.root, row.id);
  writeVersion(json, fn(readVersion(json)));
  return readVersion(json);
}

/** 读出版本的资料列表 */
export function listVersionMaterials(ctx: Ctx, ref: string): MaterialList {
  const row = getVersion(ctx, ref);
  const version = readVersion(versionPaths(ctx.root, row.id).json);
  return { owner: versionLabel(row), items: version.materials ?? [] };
}

/** 修改版本的资料列表 */
export function changeVersionMaterials(
  ctx: Ctx,
  ref: string,
  change: MaterialChange,
): MaterialList {
  const row = getVersion(ctx, ref);
  const version = rewriteVersion(ctx, row, (current) =>
    withOptional(current, "materials", applyMaterialChange(current.materials ?? [], change)),
  );
  return { owner: versionLabel(row), items: version.materials ?? [] };
}

/** 读出版本的怎样算达成列表 */
export function listVersionCriteria(ctx: Ctx, ref: string): ItemList {
  const row = getVersion(ctx, ref);
  const version = readVersion(versionPaths(ctx.root, row.id).json);
  return { owner: versionLabel(row), items: version.criteria ?? [] };
}

/** 修改版本的怎样算达成列表 */
export function changeVersionCriteria(ctx: Ctx, ref: string, change: ItemChange): ItemList {
  const row = getUnverified(ctx, ref);
  const version = rewriteVersion(ctx, row, (current) =>
    withOptional(current, "criteria", applyItemChange(current.criteria ?? [], change)),
  );
  return { owner: versionLabel(row), items: version.criteria ?? [] };
}

// ---------- 编辑 version.json ----------

/** 检查版本没发布, 已发布就抛错 */
function requireUnreleased(row: VersionRow): void {
  if (row.released_at !== null) {
    throw new Error(t("version.isReleased", { number: versionLabel(row) }));
  }
}

/** 检查版本没确认, 已确认就抛错 */
function requireUnverified(row: VersionRow): void {
  if (row.verified_at !== null) {
    throw new RefusedError({ kind: "unverifyVersionFirst", number: row.id });
  }
}

/** 检查版本收不收卡, 已确认、或者 agent 或子 agent 正在核就抛错 */
export function requireAcceptsCards(row: VersionRow): void {
  requireUnverified(row);
  const checker = versionChecker(row.assignee);
  if (checker !== null) {
    throw new RefusedError({ kind: "reassignVersionFirst", number: row.id, checker });
  }
}

/** 取版本的行, 不存在或已发布就抛错 */
export function getUnreleased(ctx: Ctx, ref: string): VersionRow {
  const row = getVersion(ctx, ref);
  requireUnreleased(row);
  return row;
}

/** 检查版本的目标、怎样算达成能不能改, 不能就抛错 */
function requireEditable(row: VersionRow): void {
  requireUnreleased(row);
  requireUnverified(row);
}

/** 判断版本的目标、怎样算达成现在能不能改 */
export function versionAccess(row: VersionRow): EditAccess {
  if (row.released_at !== null) return { can: "none", lock: "released" };
  if (row.verified_at !== null) return { can: "none", lock: "verified" };
  return { can: "all" };
}

/** 取版本的行, 不存在、已发布或已确认就抛错 */
function getUnverified(ctx: Ctx, ref: string): VersionRow {
  const row = getVersion(ctx, ref);
  requireEditable(row);
  return row;
}

/** 检查版本能不能编辑, 不能就抛错 */
export function prepareEditVersion(ctx: Ctx, ref: string): EditTarget<Version> {
  const row = getUnverified(ctx, ref);
  const jsonPath = versionPaths(ctx.root, row.id).json;
  return { id: row.id, data: readVersion(jsonPath), jsonPath };
}

/** 把编辑后的内容写回 version.json */
export function commitEditVersion(ctx: Ctx, ref: string, version: Version): string {
  const row = getUnverified(ctx, ref);
  const jsonPath = versionPaths(ctx.root, row.id).json;
  writeVersion(jsonPath, version);
  return jsonPath;
}

// ---------- 发布 ----------

/** 把版本里没结束的卡片拼成文字, 一张一行 */
function openCardLines(ctx: Ctx, id: string): string[] {
  return queryCardsByVersion(ctx.db, id)
    .filter((c) => !TERMINAL_STATES.includes(c.state))
    .map((c) => {
      const { title } = readCard(cardPaths(ctx.root, c.id).json);
      const tasks = listTasks(ctx.db, { cardId: c.id }).filter(
        (t) => t.state !== "done" && t.state !== "dropped",
      );
      const tail =
        tasks.length === 0 ? "" : `: ${tasks.map((t) => `${t.id} (${t.state})`).join(", ")}`;
      return `${c.id} ${title} (${c.state})${tail}`;
    });
}

// ---------- 确认目标达成 ----------

/** 描述确认版本时要显示的内容 */
export type ReviewView = {
  row: VersionRow;
  goal?: string;
  criteria: Item[];
  materials: Material[];
  cards: CardBrief[];
  open: string[];
  /** 下一轮核对记录该写的路径 */
  nextRecord: string;
};

export function reviewView(ctx: Ctx, ref: string): ReviewView {
  const row = getVersion(ctx, ref);
  const vp = versionPaths(ctx.root, row.id);
  const { goal, criteria, materials } = readVersion(vp.json);
  return {
    row,
    goal,
    criteria: criteria ?? [],
    materials: materials ?? [],
    cards: queryCardsByVersion(ctx.db, row.id).map((c) => cardBrief(ctx, c)),
    open: openCardLines(ctx, row.id),
    nextRecord: nextCheckRecord(vp.checks),
  };
}

/** 修改版本的确认状态并记一条 history, 撤掉时清掉谁在核的标记, 确认时只清需要人工操作 */
function writeVerified({ db }: Ctx, row: VersionRow, verified: boolean): void {
  const { id } = row;
  const waitsForUser = row.assignee === "user" && row.check_result === null;
  db.transaction(() => {
    updateVersionVerified(db, id, verified);
    if (!verified || waitsForUser) updateVersionAssignment(db, id, null);
    insertHistory(db, {
      kind: "version",
      objectId: id,
      from: verified ? null : "verified",
      to: verified ? "verified" : "unverified",
    });
  }).immediate();
}

/** 检查版本里的卡片都已结束, 有没结束的就抛错并列出 */
function requireCardsEnded(ctx: Ctx, id: string): void {
  const open = openCardLines(ctx, id);
  if (open.length > 0) {
    throw new Error([t("version.openCards", { number: id }), ...open].join("\n"));
  }
}

/** 标记版本是谁在核, 换掉原来的标记, 返回编号 */
export function assignVersion(ctx: Ctx, ref: string, assignment: Assignment): string {
  const { id } = getUnreleased(ctx, ref);
  if (queryCardsByVersion(ctx.db, id).length === 0) {
    throw new Error(t("version.noCards", { number: id }));
  }
  requireCardsEnded(ctx, id);
  updateVersionAssignment(ctx.db, id, assignment);
  return id;
}

/** 把版本标为已确认 */
export function verifyVersion(ctx: Ctx, ref: string): { id: string; changed: boolean } {
  const row = getUnreleased(ctx, ref);
  if (row.verified_at !== null) return { id: row.id, changed: false };
  requireCardsEnded(ctx, row.id);
  writeVerified(ctx, row, true);
  return { id: row.id, changed: true };
}

/** 撤掉版本的确认, 返回编号 */
export function unverifyVersion(ctx: Ctx, ref: string): string {
  const row = getUnreleased(ctx, ref);
  if (row.verified_at === null) throw new Error(t("version.notVerified", { number: row.id }));
  writeVerified(ctx, row, false);
  return row.id;
}

/** 描述现在发布给的版本号和基准, first 是还没发布过版本 */
export type NextRelease = { base: string; number: string; first: boolean };

/** 描述发布前检查的结果: 编号、类型和要给的版本号 */
export type ReleasePrep = { id: string; type: VersionType } & NextRelease;

/** 列出已发布的版本号 */
function releasedNumbers(ctx: Ctx): string[] {
  return listVersions(ctx.db).flatMap((v) => (v.number === null ? [] : [v.number]));
}

/** 算出这类版本现在发布给的版本号和基准 */
export function nextRelease(ctx: Ctx, type: VersionType): NextRelease {
  const released = releasedNumbers(ctx);
  return { ...releaseNumber(released, type), first: released.length === 0 };
}

/** 判断发布过 1.0.0 没有, 没有时下一个大改版发布为 1.0.0 */
export function hasMajorRelease(ctx: Ctx): boolean {
  return nextRelease(ctx, "x").number !== "1.0.0";
}

/** 检查版本能不能发布, 能就算出要给的版本号, 不能就抛错 */
export function prepareRelease(ctx: Ctx, ref: string): ReleasePrep {
  const row = getUnreleased(ctx, ref);
  if (row.verified_at === null) {
    throw new RefusedError({ kind: "verifyVersionFirst", number: row.id });
  }
  requireCardsEnded(ctx, row.id);
  return { id: row.id, type: row.type, ...nextRelease(ctx, row.type) };
}

/** 列出版本里没勾的检查点 */
export function uncheckedGates(ctx: Ctx, id: string): string[] {
  return readGates(versionPaths(ctx.root, id).gates)
    .filter((g) => !g.check)
    .map((g) => g.item);
}

// ---------- 检查点的增删改移 ----------

/** 描述改完的检查点清单, label 是版本在输出里的写法 */
export type GatesEdit = { label: string; gates: GateItem[] };

/** 读出版本的检查点清单 */
export function listVersionGates(ctx: Ctx, ref: string): GatesEdit {
  const row = getVersion(ctx, ref);
  return { label: versionLabel(row), gates: readGates(versionPaths(ctx.root, row.id).gates) };
}

/** 取能改检查点的版本, 不存在或已发布就抛错 */
function editableGates(ctx: Ctx, ref: string): { label: string; file: string; gates: GateItem[] } {
  const row = getUnreleased(ctx, ref);
  const file = versionPaths(ctx.root, row.id).gates;
  return { label: row.id, file, gates: readGates(file) };
}

/** 往检查点清单里插一项 */
export function addVersionGate(
  ctx: Ctx,
  ref: string,
  name: string,
  at?: number,
): GatesEdit & { at: number; item: string } {
  const v = editableGates(ctx, ref);
  const item = gateName(name);
  const gates = insertGate(v.gates, item, at);
  writeGates(v.file, gates);
  return { label: v.label, gates, at: at ?? gates.length, item };
}

/** 删掉检查点清单的一项 */
export function removeVersionGate(
  ctx: Ctx,
  ref: string,
  no: number,
): GatesEdit & { no: number; item: string } {
  const v = editableGates(ctx, ref);
  const gates = removeGate(v.gates, no);
  writeGates(v.file, gates);
  return { label: v.label, gates, no, item: v.gates[no - 1].item };
}

/** 移动检查点清单的一项 */
export function moveVersionGate(
  ctx: Ctx,
  ref: string,
  no: number,
  to: number,
): GatesEdit & { no: number; to: number } {
  const v = editableGates(ctx, ref);
  const gates = moveGate(v.gates, no, to);
  writeGates(v.file, gates);
  return { label: v.label, gates, no, to };
}

/** 修改检查点清单一项的名称 */
export function renameVersionGate(
  ctx: Ctx,
  ref: string,
  no: number,
  name: string,
): GatesEdit & { no: number; from: string; to: string } {
  const v = editableGates(ctx, ref);
  const item = gateName(name);
  const gates = renameGate(v.gates, no, item);
  writeGates(v.file, gates);
  return { label: v.label, gates, no, from: v.gates[no - 1].item, to: item };
}

// ---------- 交互勾选 ----------

/** 描述交互勾选要问的一项 */
export type GateQuestion = { no: number; item: string; check: boolean };

/** 列出交互勾选要问的检查点 */
export function gatesToCheck(
  ctx: Ctx,
  ref: string,
  all: boolean,
): GatesEdit & { questions: GateQuestion[] } {
  const v = editableGates(ctx, ref);
  const questions = v.gates
    .map((g, i) => ({ no: i + 1, item: g.item, check: g.check }))
    .filter((q) => all || !q.check);
  return { label: v.label, gates: v.gates, questions };
}

/** 修改检查点清单一项的勾选 */
export function checkVersionGate(ctx: Ctx, ref: string, no: number, check: boolean): GatesEdit {
  const v = editableGates(ctx, ref);
  const gates = setCheck(v.gates, no, check);
  writeGates(v.file, gates);
  return { label: v.label, gates };
}

// ---------- 发布 ----------

/** 描述发布摘要: 编号、要给的版本号、类型、基准和版本里的卡片 */
export type ReleaseSummary = ReleasePrep & { cards: CardBrief[] };

/** 列出发布摘要要显示的内容 */
export function releaseSummary(ctx: Ctx, prep: ReleasePrep): ReleaseSummary {
  return {
    ...prep,
    cards: queryCardsByVersion(ctx.db, prep.id).map((c) => cardBrief(ctx, c)),
  };
}

/** 读出一个版本写变更记录要用的内容 */
function changelogVersion(ctx: Ctx, id: string, number: string): ChangelogVersion {
  const { goal } = readVersion(versionPaths(ctx.root, id).json);
  const cards = queryCardsByVersion(ctx.db, id).map((c) => {
    return {
      id: c.id,
      type: c.type,
      state: c.state,
      title: readCard(cardPaths(ctx.root, c.id).json).title,
      tasks: listTasks(ctx.db, { cardId: c.id, state: "done" }).map((t) => ({
        id: t.id,
        title: readTask(taskPaths(ctx.root, c.id, t.id).json).title,
      })),
    };
  });
  return { number, goal, cards };
}

/** 生成一个版本的 release.md 全文, 段标题按项目语言 */
export function buildChangelog(ctx: Ctx, id: string, number: string): string {
  return formatChangelog(changelogVersion(ctx, id, number), projectLanguage(ctx));
}

/** 描述发布时填的内容: 版本说明、构建号、标签, 还没发布过版本时可以带起始版本号 */
export type ReleaseInput = ReleaseRecord & { message: string; startNumber?: string };

/** 描述发布的结果: 给的版本号和 release.md 的路径 */
export type Released = { number: string; path: string };

/** 检查起始版本号, 已经发布过版本、格式不对就抛错 */
function requireStartNumber(ctx: Ctx, startNumber: string): void {
  if (releasedNumbers(ctx).length > 0) throw new Error(t("version.startNumberNotFirst"));
  grabXYZNumber(startNumber);
}

/** 发布一个版本: 清掉谁在核的标记、写上版本号、封存、把版本说明记进 history、写文件 */
export function commitRelease(ctx: Ctx, prep: ReleasePrep, input: ReleaseInput): Released {
  const { db, root } = ctx;
  const { message, startNumber, ...record } = input;
  if (startNumber !== undefined) requireStartNumber(ctx, startNumber);
  const number = startNumber ?? prep.number;
  const vp = versionPaths(root, prep.id);
  // 写库之前把要写的文件内容都算好: 读到坏文件时什么都不写
  const gates = readGates(vp.gates).map((g) => ({ ...g, check: true }));
  const changelog = buildChangelog(ctx, prep.id, number);
  const recorded = record.build !== undefined || record.tag !== undefined;
  const version = recorded ? withRecord(readVersion(vp.json), record) : undefined;
  db.transaction(() => {
    updateVersionAssignment(db, prep.id, null);
    releaseVersion(db, prep.id, number);
    sealVersion(db, prep.id);
    insertHistory(db, { kind: "version", objectId: prep.id, from: null, to: "released", message });
    writeGates(vp.gates, gates);
    writeFileAtomic.sync(vp.release, changelog);
    if (version) writeVersion(vp.json, version);
  }).immediate();
  return { number, path: vp.release };
}
