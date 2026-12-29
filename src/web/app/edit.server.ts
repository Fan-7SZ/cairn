import type { GateItem } from "#core/domain/gates.ts";
import { type Item, type ItemChange, itemNoOf } from "#core/domain/items.ts";
import type { Material, MaterialChange } from "#core/domain/materials.ts";
import {
  changeCardAcceptance,
  changeCardMaterials,
  listCardAcceptance,
  listCardMaterials,
  prepareEditCard,
  setCard,
} from "#core/services/cards.ts";
import type { Ctx } from "#core/services/context.ts";
import {
  addEpic,
  attachCards,
  changeEpicCards,
  detachCards,
  epicCardIds,
  epicInfo,
  removeEpic,
  requireEpicName,
  updateEpic,
} from "#core/services/epics.ts";
import {
  addTemplateGate,
  listTemplateGates,
  moveTemplateGate,
  removeTemplateGate,
  renameTemplateGate,
} from "#core/services/gate-template.ts";
import {
  changeMaterials,
  prepareEditProject,
  projectInfo,
  setProject,
} from "#core/services/project.ts";
import { changeRelated, relatedIds } from "#core/services/related.ts";
import {
  changeTaskMaterials,
  changeTaskVerification,
  listTaskMaterials,
  listTaskVerification,
  prepareEditTask,
  setTask,
} from "#core/services/tasks.ts";
import {
  type Changed,
  type Done,
  editIfUnchanged,
  editItemIfUnchanged,
  type Gone,
} from "#core/services/unchanged.ts";
import {
  addVersionGate,
  changeVersionCriteria,
  changeVersionMaterials,
  checkVersionGate,
  getVersion,
  listVersionCriteria,
  listVersionGates,
  listVersionMaterials,
  moveVersionGate,
  prepareEditVersion,
  removeVersionGate,
  renameVersionGate,
  setVersion,
  versionDetail,
} from "#core/services/versions.ts";
import { getRowById } from "#core/store/db/cards.ts";
import { NotFoundError } from "#core/store/db/ids.ts";
import type {
  EditRequest,
  FilledCheckpoint,
  FilledEpicInfo,
  ItemOwner,
  ListEdit,
  Owner,
  TextTarget,
} from "./edit-request.ts";

// 改内容: 先和页面看到的比, 一样才调用例去写, 添加一条不用比; 中间不能等, 不然比完以后别处还能改

/** 读出一段文字现在的样子, 没写是空串; 不能改时抛错 */
function readText(ctx: Ctx, target: TextTarget): string {
  switch (target.kind) {
    case "card":
      return prepareEditCard(ctx, target.id).data[target.field] ?? "";
    case "task":
      return prepareEditTask(ctx, target.id).data[target.field] ?? "";
    case "version":
      // 构建号、git 标签在确认、发布之后还能改
      return target.field === "goal"
        ? (prepareEditVersion(ctx, target.id).data.goal ?? "")
        : (versionDetail(ctx, target.id)[target.field] ?? "");
    case "project":
      return prepareEditProject(ctx).data[target.field];
  }
}

function writeText(ctx: Ctx, target: TextTarget, value: string): unknown {
  switch (target.kind) {
    case "card":
      return setCard(ctx, target.id, { [target.field]: value });
    case "task":
      return setTask(ctx, target.id, { [target.field]: value });
    case "version":
      return setVersion(ctx, target.id, { [target.field]: value });
    case "project":
      return setProject(ctx, { [target.field]: value });
  }
}

function readMaterials(ctx: Ctx, owner: Owner): Material[] {
  switch (owner.kind) {
    case "card":
      return listCardMaterials(ctx, owner.id).items;
    case "task":
      return listTaskMaterials(ctx, owner.id).items;
    case "version":
      return listVersionMaterials(ctx, owner.id).items;
    case "project":
      return projectInfo(ctx).materials;
  }
}

function writeMaterials(ctx: Ctx, owner: Owner, change: MaterialChange): unknown {
  switch (owner.kind) {
    case "card":
      return changeCardMaterials(ctx, owner.id, change);
    case "task":
      return changeTaskMaterials(ctx, owner.id, change);
    case "version":
      return changeVersionMaterials(ctx, owner.id, change);
    case "project":
      return changeMaterials(ctx, change);
  }
}

function readItems(ctx: Ctx, owner: ItemOwner): Item[] {
  switch (owner.kind) {
    case "card":
      return listCardAcceptance(ctx, owner.id).items;
    case "task":
      return listTaskVerification(ctx, owner.id).items;
    case "version":
      return listVersionCriteria(ctx, owner.id).items;
  }
}

function writeItems(ctx: Ctx, owner: ItemOwner, change: ItemChange): unknown {
  switch (owner.kind) {
    case "card":
      return changeCardAcceptance(ctx, owner.id, change);
    case "task":
      return changeTaskVerification(ctx, owner.id, change);
    case "version":
      return changeVersionCriteria(ctx, owner.id, change);
  }
}

/** 描述没写或写了的结果 */
type Outcome = Done<unknown> | Changed<unknown> | Gone<unknown>;

/** 描述资料和条目共用的一次改动, 序号照命令行从 1 数 */
type ListChange<Filled> =
  | ({ kind: "add" } & Filled)
  | ({ kind: "modify"; no: string } & Filled)
  | { kind: "rm"; no: string }
  | { kind: "mv"; no: string; to: number };

/** 改一个列表: 添加直接加在最后, 编辑和删除按那一条的内容找位置 */
function editList<Old, Filled>(
  edit: ListEdit<Old, Filled>,
  read: () => Old[],
  write: (change: ListChange<Filled>) => unknown,
): Outcome {
  switch (edit.kind) {
    case "add":
      return { kind: "done", value: write({ kind: "add", ...edit.filled }) };
    case "modify":
      return editItemIfUnchanged(read, edit.seen, edit.old, (no) =>
        write({ kind: "modify", no: `${no}`, ...edit.filled }),
      );
    case "rm":
      return editItemIfUnchanged(read, edit.seen, edit.old, (no) =>
        write({ kind: "rm", no: `${no}` }),
      );
    case "mv":
      return editIfUnchanged(read, edit.seen, () =>
        write({ kind: "mv", no: `${edit.from + 1}`, to: edit.to + 1 }),
      );
  }
}

function writeCheckpoints(ctx: Ctx, version: string, change: ListChange<FilledCheckpoint>) {
  switch (change.kind) {
    case "add":
      return addVersionGate(ctx, version, change.name);
    case "modify":
      return renameVersionGate(ctx, version, Number(change.no), change.name);
    case "rm":
      return removeVersionGate(ctx, version, Number(change.no));
    case "mv":
      return moveVersionGate(ctx, version, Number(change.no), change.to);
  }
}

function writeTemplate(ctx: Ctx, change: ListChange<FilledCheckpoint>): unknown {
  switch (change.kind) {
    case "add":
      return addTemplateGate(ctx, change.name);
    case "modify":
      return renameTemplateGate(ctx, Number(change.no), change.name);
    case "rm":
      return removeTemplateGate(ctx, Number(change.no));
    case "mv":
      return moveTemplateGate(ctx, Number(change.no), change.to);
  }
}

/** 勾上或取消一个检查点, 别的项变了不管 */
function checkCheckpoint(ctx: Ctx, version: string, seen: GateItem, check: boolean): Outcome {
  const now = listVersionGates(ctx, version).gates;
  const no = itemNoOf(now, seen);
  if (no === undefined) return { kind: "gone", now };
  return { kind: "done", value: checkVersionGate(ctx, version, no, check) };
}

/** 读出卡片现在在哪个分组 */
function readEpic(ctx: Ctx, card: string): string | null {
  return getRowById(ctx.db, card).epic_id;
}

/** 执行 write, 找不到挑中的东西时只当成不能做的原因 */
export function writePicked<T>(write: () => T): T {
  try {
    return write();
  } catch (error) {
    // 找不到的是挑中的那个, 不是正在改的对象; 不换掉的话弹框会当成对象不在了, 直接关掉
    throw error instanceof NotFoundError ? new Error(error.message) : error;
  }
}

/** 把卡片换到另一个分组, epic 是 null 就移出现在的 */
function writeEpic(ctx: Ctx, card: string, epic: string | null): void {
  const now = readEpic(ctx, card);
  if (epic !== null) writePicked(() => attachCards(ctx, epic, [card]));
  else if (now !== null) detachCards(ctx, now, [card]);
}

function createEpic(ctx: Ctx, { name, description }: FilledEpicInfo): { id: string } {
  return { id: addEpic(ctx, name.trim(), description.trim() || undefined) };
}

function writeEpicInfo(ctx: Ctx, epic: string, filled: FilledEpicInfo): void {
  const name = filled.name.trim();
  requireEpicName(name);
  updateEpic(ctx, epic, { name, desc: filled.description.trim() || null });
}

/** 改库里的一项, 比和写在同一个事务里 */
function editInDb<Now>(ctx: Ctx, read: () => Now, seen: Now, write: () => unknown): Outcome {
  return ctx.db.transaction(() => editIfUnchanged(read, seen, write)).immediate();
}

/** 按改的是哪一样执行一次提交 */
export function applyEdit(ctx: Ctx, request: EditRequest): Outcome {
  switch (request.what) {
    case "text": {
      const { target, seen, value } = request;
      return editIfUnchanged(
        () => readText(ctx, target),
        seen,
        () => writeText(ctx, target, value),
      );
    }
    case "materials": {
      const { owner, edit } = request;
      return editList(
        edit,
        () => readMaterials(ctx, owner),
        (change) => writeMaterials(ctx, owner, change),
      );
    }
    case "items": {
      const { owner, edit } = request;
      return editList(
        edit,
        () => readItems(ctx, owner),
        (change) => writeItems(ctx, owner, change),
      );
    }
    case "checkpoints": {
      const { version, edit } = request;
      return editList(
        edit,
        () => listVersionGates(ctx, version).gates,
        (change) => writeCheckpoints(ctx, version, change),
      );
    }
    case "checkpointTemplate":
      return editList(
        request.edit,
        () => listTemplateGates(ctx),
        (change) => writeTemplate(ctx, change),
      );
    case "checkpoint":
      return checkCheckpoint(ctx, request.version, request.seen, request.check);
    case "versionType": {
      const { version, seen, type } = request;
      return editInDb(
        ctx,
        () => getVersion(ctx, version).type,
        seen,
        () => setVersion(ctx, version, { type }),
      );
    }
    case "epic": {
      const { card, seen, epic } = request;
      return editInDb(
        ctx,
        () => readEpic(ctx, card),
        seen,
        () => writeEpic(ctx, card, epic),
      );
    }
    case "related": {
      const { owner, kind, seen, ids } = request;
      return editInDb(
        ctx,
        () => relatedIds(ctx, owner.id, kind),
        seen,
        () => writePicked(() => changeRelated(ctx, owner, kind, ids)),
      );
    }
    case "newEpic":
      return { kind: "done", value: createEpic(ctx, request.filled) };
    case "epicInfo": {
      const { epic, seen, filled } = request;
      return editInDb(
        ctx,
        () => epicInfo(ctx, epic),
        seen,
        () => writeEpicInfo(ctx, epic, filled),
      );
    }
    case "epicCards": {
      const { epic, seen, ids } = request;
      // 只比有哪些, 页面上的先后和库里的不一样
      return editInDb(
        ctx,
        () => epicCardIds(ctx, epic).toSorted(),
        seen.toSorted(),
        () => writePicked(() => changeEpicCards(ctx, epic, ids)),
      );
    }
    case "removeEpic": {
      const { epic } = request;
      // 页面上没有卡片的才能点删除
      return editInDb(
        ctx,
        () => epicCardIds(ctx, epic),
        [],
        () => removeEpic(ctx, epic),
      );
    }
  }
}
