import pc from "picocolors";
import type { Assignment } from "../../domain/assignee.ts";
import { type VersionType, versionTypeName } from "../../domain/version.ts";
import { t } from "../../utils/i18n.ts";
import { success } from "./shared/badge.ts";

// 版本的字符串画法

/** 拼出检查点改动之后的 Success 行 */
export function gatesEdited(label: string, line: string): string {
  return success(`${label}: ${line}`);
}

/** 拼出新建版本之后的输出 */
export function renderCreatedVersion(id: string, type: VersionType, json: string): string {
  return `${success(t("version.created", { id, type: versionTypeName(type) }))}\n  ${json}`;
}

/** 拼出发布之后的输出 */
export function renderReleased(
  id: string,
  number: string,
  releaseMd: string,
  record: { build?: string },
): string {
  const lines = [success(t("version.released", { id, number })), `  ${releaseMd}`];
  if (record.build === undefined) {
    lines.push(pc.dim(`  ${t("version.addBuildLater", { number })}`));
  }
  return lines.join("\n");
}

/** 说出版本标记成谁在核 */
function assignedText(id: string, { assignee, result }: Assignment): string {
  switch (assignee) {
    case "agent":
      return t("version.assigned.agent", { id });
    case "subagent":
      return t("version.assigned.subagent", { id });
    case "user":
      if (result === "passed") return t("version.assigned.passed", { id });
      if (result === "failed") return t("version.assigned.failed", { id });
      return t("version.assigned.user", { id });
  }
}

/** 复述版本上谁在核的标记 */
export function versionAssigned(id: string, assignment: Assignment): string {
  return success(assignedText(id, assignment));
}

/** 拼出改成了什么, 清空的只写名称 */
function changeText(name: string, value: string): string {
  return value === "" ? name : `${name} ${value}`;
}

/** 拼出 version set 的 Success 行 */
export function renderVersionRecord(record: {
  label: string;
  type?: VersionType;
  goal?: string;
  build?: string;
  tag?: string;
}): string {
  const changes: string[] = [];
  if (record.type !== undefined) changes.push(`type ${versionTypeName(record.type)}`);
  if (record.goal !== undefined) changes.push(changeText("goal", record.goal));
  if (record.build !== undefined) changes.push(changeText("build", record.build));
  if (record.tag !== undefined) changes.push(changeText("tag", record.tag));
  return success(t("version.recordUpdated", { number: record.label, changes: changes.join(", ") }));
}
