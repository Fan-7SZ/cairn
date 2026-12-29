import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename } from "node:path";
import writeFileAtomic from "write-file-atomic";
import type { Item } from "../domain/items.ts";
import { versionLabel } from "../domain/version.ts";
import { nextCheckRound, readCheckRecords } from "../store/check-records.ts";
import { getRowById } from "../store/db/cards.ts";
import type { HistoryKind } from "../store/db/history.ts";
import { NotFoundError } from "../store/db/ids.ts";
import { getTaskById } from "../store/db/tasks.ts";
import { cardPaths, taskPaths, versionPaths } from "../store/paths.ts";
import { readVersion } from "../store/schemas/version.ts";
import { t } from "../utils/i18n.ts";
import { cardAccess, getEditable as getEditableCard, listCardAcceptance } from "./cards.ts";
import type { Ctx, EditAccess } from "./context.ts";
import { getEditable as getEditableTask, listTaskVerification, taskAccess } from "./tasks.ts";
import { type Changed, type Done, editIfUnchanged } from "./unchanged.ts";
import {
  getUnreleased,
  getVersion,
  type VersionCheckRecord,
  versionCheckRecords,
} from "./versions.ts";

// 核对记录的用例: 列出、读一轮、加一轮、改最后一轮, 卡片、Task、版本共用

/** 指明一份核对记录: 文件名, 合并进来的带原来版本的编号 */
export type CheckRecordRef = { file: string; from?: string };

/** 描述列出来的一份核对记录 */
export type ListedCheckRecord = VersionCheckRecord & { file: string };

/** 描述读出来的一份核对记录, last 是不是最后一轮 */
export type CheckRecordDetail = ListedCheckRecord & { text: string; last: boolean };

/** 描述核对时对照的内容: 要核的条目, 版本没写怎样算达成时是目标 */
export type ToCheck = { items: Item[] } | { goal: string };

/** 描述写好的一轮: 所属对象的编号、文件路径和轮次 */
export type WrittenCheckRecord = { id: string; path: string; round: number };

/** 查出对象的编号和它的 checks/ 目录, 不存在就抛错 */
function findOwner(ctx: Ctx, kind: HistoryKind, id: string): { id: string; checks: string } {
  switch (kind) {
    case "card": {
      const row = getRowById(ctx.db, id);
      return { id: row.id, checks: cardPaths(ctx.root, row.id).checks };
    }
    case "task": {
      const row = getTaskById(ctx.db, id);
      return { id: row.id, checks: taskPaths(ctx.root, row.card_id, row.id).checks };
    }
    case "version": {
      const row = getVersion(ctx, id);
      return { id: row.id, checks: versionPaths(ctx.root, row.id).checks };
    }
  }
}

/** 检查对象的核对记录能不能加和改, 不能就抛错 */
function requireWritable(ctx: Ctx, kind: HistoryKind, id: string): void {
  switch (kind) {
    case "card":
      getEditableCard(ctx.db, id);
      return;
    case "task":
      getEditableTask(ctx.db, id);
      return;
    case "version":
      getUnreleased(ctx, id);
      return;
  }
}

/** 判断对象的核对记录现在能不能加和改 */
export function checkRecordAccess(ctx: Ctx, kind: HistoryKind, id: string): EditAccess {
  switch (kind) {
    case "card":
      return cardAccess(getRowById(ctx.db, id));
    case "task":
      return taskAccess(getTaskById(ctx.db, id));
    case "version":
      // 已确认的照样能加、能改
      return getVersion(ctx, id).released_at === null
        ? { can: "all" }
        : { can: "none", lock: "released" };
  }
}

// ---------- 看 ----------

/** 列出对象的核对记录, 版本的先是自己的, 再是合并进来的 */
export function checkRecordsOf(ctx: Ctx, kind: HistoryKind, id: string): ListedCheckRecord[] {
  const owner = findOwner(ctx, kind, id);
  const records: VersionCheckRecord[] =
    kind === "version"
      ? versionCheckRecords(versionPaths(ctx.root, owner.id).dir)
      : readCheckRecords(owner.checks);
  return records.map((record) => ({ ...record, file: basename(record.path) }));
}

/** 读出对象的一份核对记录, 不存在就抛错 */
export function readCheckRecord(
  ctx: Ctx,
  kind: HistoryKind,
  id: string,
  { file, from }: CheckRecordRef,
): CheckRecordDetail {
  const records = checkRecordsOf(ctx, kind, id);
  const record = records.find((r) => r.file === file && r.from === from);
  if (!record) throw new NotFoundError(file, t("web.error.notFound", { id: file }));
  // 自己的排在前面, 最新一轮在最上面
  const last = records.find((r) => r.from === undefined && "round" in r);
  return { ...record, text: readFileSync(record.path, "utf8"), last: record === last };
}

/** 返回核对的对象叫什么: 编号, 已发布的版本是版本号 */
export function checkOwnerName(ctx: Ctx, kind: HistoryKind, id: string): string {
  return kind === "version" ? versionLabel(getVersion(ctx, id)) : findOwner(ctx, kind, id).id;
}

/** 读出核对对象时对照的内容 */
export function readToCheck(ctx: Ctx, kind: HistoryKind, id: string): ToCheck {
  switch (kind) {
    case "card":
      return { items: listCardAcceptance(ctx, id).items };
    case "task":
      return { items: listTaskVerification(ctx, id).items };
    case "version": {
      const { json } = versionPaths(ctx.root, getVersion(ctx, id).id);
      const { criteria = [], goal = "" } = readVersion(json);
      return criteria.length > 0 ? { items: criteria } : { goal };
    }
  }
}

/** 计算对象下一轮核对记录的轮次和日期 */
export function nextRoundOf(
  ctx: Ctx,
  kind: HistoryKind,
  id: string,
): { round: number; date: string } {
  const { round, date } = nextCheckRound(findOwner(ctx, kind, id).checks);
  return { round, date };
}

// ---------- 写 ----------

/** 把内容写成对象新的一轮核对记录 */
export function addCheckRecord(
  ctx: Ctx,
  kind: HistoryKind,
  id: string,
  text: string,
): WrittenCheckRecord {
  requireWritable(ctx, kind, id);
  const owner = findOwner(ctx, kind, id);
  mkdirSync(owner.checks, { recursive: true });
  const { path, round } = nextCheckRound(owner.checks);
  // wx: 文件已存在就报错, 不盖掉别人刚写的一轮
  writeFileSync(path, text, { flag: "wx" });
  return { id: owner.id, path, round };
}

/** 拼出不是最后一轮、不能修改的报错, 文件名认不出轮次的写文件名 */
function notLastText(record: ListedCheckRecord): string {
  return "round" in record
    ? t("web.checkRecord.notLast", { round: record.round })
    : t("web.checkRecord.fileNotLast", { file: record.file });
}

/** 整份改写对象的最后一轮核对记录, 跟页面看到的内容一样才写 */
export function editCheckRecord(
  ctx: Ctx,
  kind: HistoryKind,
  id: string,
  ref: CheckRecordRef,
  seen: string,
  text: string,
): Done<WrittenCheckRecord> | Changed<string> {
  requireWritable(ctx, kind, id);
  const record = readCheckRecord(ctx, kind, id, ref);
  if (!record.last || !("round" in record)) throw new Error(notLastText(record));
  const { path, round } = record;
  return editIfUnchanged(
    () => record.text,
    seen,
    () => {
      writeFileAtomic.sync(path, text);
      return { id: findOwner(ctx, kind, id).id, path, round };
    },
  );
}
