import { confirm, isCancel, select, text } from "@clack/prompts";
import pc from "picocolors";
import type { CardType } from "../../domain/card.ts";
import {
  fitsType,
  isVersionNumber,
  type PickBlockReason,
  type PickChoice,
  type PickOption,
  VERSION_TYPES,
  type VersionType,
  versionTypeName,
} from "../../domain/version.ts";
import type { GateQuestion } from "../../services/versions.ts";
import { t } from "../../utils/i18n.ts";
import { orExit } from "./common.ts";

// 版本相关的提问

/** 返回版本类型后面的说明 */
function typeHint(type: VersionType): string {
  switch (type) {
    case "x":
      return t("version.typeHint.x");
    case "y":
      return t("version.typeHint.y");
    case "z":
      return t("version.typeHint.z");
  }
}

/** 拼出选版本类型的选项: 名称后面跟说明, 这类卡片放不进的置灰 */
export function versionTypeOptions(cardType: CardType | null) {
  return VERSION_TYPES.map((type) => {
    // 说明写进 label: clack 只在光标那一项画 hint, 三项的说明要一直看得见
    const label = `${versionTypeName(type)}  ${typeHint(type)}`;
    return fitsType(cardType, type)
      ? { value: type, label }
      : { value: type, label, hint: t("version.prompt.storyNotInPatch"), disabled: true };
  });
}

/** 问新版本的类型, 光标先停在 Y; 给了卡片类型时放不进的置灰 */
export async function askVersionType(cardType: CardType | null): Promise<VersionType> {
  return orExit(
    await select<VersionType>({
      message: t("version.prompt.typeQuestion"),
      options: versionTypeOptions(cardType),
      initialValue: "y",
    }),
  );
}

/** 问新版本的目标, 直接回车返回空字符串 */
export async function askGoal(id: string): Promise<string> {
  return orExit(await text({ message: t("version.prompt.goalQuestion", { id }) })) ?? "";
}

/** 描述 card pick 用的 clack select 选项 */
type PickSelectOption = Parameters<typeof select<PickChoice>>[0]["options"][number];

/** 返回 card pick 置灰项后面的提示文字 */
function pickHint(reason: PickBlockReason): string {
  switch (reason) {
    case "storyNotInPatch":
      return t("version.prompt.storyNotInPatch");
    case "verified":
      return t("version.prompt.verifiedUnverifyFirst");
    case "checking":
      return t("version.prompt.checkingReviewerFirst");
  }
}

/** 返回 card pick 一项的文字: 版本写编号、类型和目标 */
function pickLabel(o: PickOption): string {
  if (o.version !== undefined) {
    const { id, type, goal } = o.version;
    return [id, versionTypeName(type), ...(goal ? [goal] : [])].join("  ");
  }
  return o.choice.kind === "product"
    ? t("version.prompt.productLayer")
    : t("version.prompt.newVersion");
}

/** 拼出 card pick 的去处选项 */
export function pickVersionOptions(options: readonly PickOption[]): PickSelectOption[] {
  return options.map((o) => {
    const label = pickLabel(o);
    const option = o.allowed
      ? { value: o.choice, label }
      : { value: o.choice, label, hint: pickHint(o.reason), disabled: true };
    // value 是整个 PickChoice 联合, clack 的选项类型要求按每一支分开写; 值就是 pickOptions 给的去处, 直接断言
    return option as PickSelectOption;
  });
}

/** 问 card pick 挑进哪个去处 */
export async function askPickVersion(options: readonly PickOption[]): Promise<PickChoice> {
  return orExit(
    await select<PickChoice>({
      message: t("version.prompt.pickQuestion"),
      options: pickVersionOptions(options),
    }),
  );
}

/** 有没勾的检查点时问一句, No 就退出 */
export async function confirmUncheckedGates(): Promise<void> {
  const answer = await confirm({
    message: t("version.prompt.releaseAnyway"),
    active: t("common.yes"),
    inactive: t("common.no"),
  });
  if (!orExit(answer)) process.exit(0);
}

/** 问一个检查点勾上没, 取消返回 null */
export async function askGateCheck(q: GateQuestion): Promise<boolean | null> {
  const answer = await confirm({
    message: t("version.prompt.gateCheckQuestion", { number: pc.bold(`${q.no}.`), item: q.item }),
    initialValue: q.check,
    active: t("common.yes"),
    inactive: t("common.no"),
  });
  return isCancel(answer) ? null : answer;
}

/** 问第一次发布的版本号, number 是先填好的 */
export async function askStartNumber(number: string): Promise<string> {
  const answer = orExit(
    await text({
      message: t("version.prompt.startNumber"),
      initialValue: number,
      validate: (value) =>
        isVersionNumber((value ?? "").trim()) ? undefined : t("version.prompt.numberFormat"),
    }),
  );
  return answer.trim();
}

/** 看完摘要确认一次, No 就退出 */
export async function confirmRelease(id: string, number: string): Promise<void> {
  const answer = await confirm({
    message: t("version.prompt.releaseQuestion", { id, number }),
    active: t("common.yes"),
    inactive: t("common.no"),
  });
  if (!orExit(answer)) process.exit(0);
}
