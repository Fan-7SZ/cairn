import type { GateItem } from "#core/domain/gates.ts";
import type { Item } from "#core/domain/items.ts";
import type { Material } from "#core/domain/materials.ts";
import type { VersionType } from "#core/domain/version.ts";
import type { EpicInfo } from "#core/services/epics.ts";
import type { RelationKind, RelationOwner } from "#core/services/related.ts";

// 改内容时提交什么: 改哪个对象的哪一样, 怎么改, 页面看到的原来的样子

/** 描述改的是哪个对象 */
export type Owner =
  | { kind: "card"; id: string }
  | { kind: "task"; id: string }
  | { kind: "version"; id: string }
  | { kind: "project" };

/** 描述能改的一段文字: 标题, 描述, 版本的目标、构建号、git 标签 */
export type TextTarget =
  | { kind: "card" | "task"; id: string; field: "title" | "description" }
  | { kind: "version"; id: string; field: "goal" | "build" | "tag" }
  | { kind: "project"; field: "title" | "description" };

/** 描述有验收标准、验证方式、怎样算达成的对象, 一种对象只有其中一样 */
export type ItemOwner = Exclude<Owner, { kind: "project" }>;

/** 描述填好的一项资料, 没填的是空串 */
export type FilledMaterial = Required<Material>;

/** 描述填好的一条内容, 没填标签时是空串 */
export type FilledItem = { text: string; tag: string };

/** 描述填好的检查点 */
export type FilledCheckpoint = { name: string };

/** 描述填好的分组, 描述没填是空串 */
export type FilledEpicInfo = { name: string; description: string };

/** 描述一个列表的一次改动: seen 是页面看到的整个列表, from、to 从 0 数 */
export type ListEdit<Old, Filled> =
  | { kind: "add"; filled: Filled }
  | { kind: "modify"; seen: Old[]; old: Old; filled: Filled }
  | { kind: "rm"; seen: Old[]; old: Old }
  | { kind: "mv"; seen: Old[]; from: number; to: number };

/** 描述一次提交, what 是改哪一样 */
export type EditRequest =
  | { what: "text"; target: TextTarget; seen: string; value: string }
  | { what: "materials"; owner: Owner; edit: ListEdit<Material, FilledMaterial> }
  | { what: "items"; owner: ItemOwner; edit: ListEdit<Item, FilledItem> }
  | { what: "checkpoints"; version: string; edit: ListEdit<GateItem, FilledCheckpoint> }
  /** 模板里只有名称 */
  | { what: "checkpointTemplate"; edit: ListEdit<string, FilledCheckpoint> }
  /** 勾一项, 只比这一项; check 是改成勾没勾 */
  | { what: "checkpoint"; version: string; seen: GateItem; check: boolean }
  | { what: "versionType"; version: string; seen: VersionType; type: VersionType }
  /** epic 是分组的编号, 未分组是 null */
  | { what: "epic"; card: string; seen: string | null; epic: string | null }
  /** seen 是页面看到的全部编号, ids 是改完以后的 */
  | { what: "related"; owner: RelationOwner; kind: RelationKind; seen: string[]; ids: string[] }
  | { what: "newEpic"; filled: FilledEpicInfo }
  | { what: "epicInfo"; epic: string; seen: EpicInfo; filled: FilledEpicInfo }
  /** seen 是页面看到的这一组的全部编号, ids 是改完以后的 */
  | { what: "epicCards"; epic: string; seen: string[]; ids: string[] }
  | { what: "removeEpic"; epic: string };
