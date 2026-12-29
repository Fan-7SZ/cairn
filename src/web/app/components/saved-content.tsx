import { useEffect, useRef } from "react";
import type { Item } from "#core/domain/items.ts";
import type { Material } from "#core/domain/materials.ts";
import type { EditAccess } from "#core/services/context.ts";
import { useEditSubmit, useEditUrl, useFileWindow, useOwnerUrl } from "../edit.ts";
import type {
  EditRequest,
  FilledItem,
  FilledMaterial,
  ItemOwner,
  ListEdit,
  Owner,
  TextTarget,
} from "../edit-request.ts";
import { type Subject, useSortSubmit } from "../submit.ts";
import { ItemSection, MaterialSection, type SectionEdit } from "./content-sections.tsx";
import { EditableDescription, EditableTitle } from "./inline-edit.tsx";
import { lockReason, materialLockReason, unlockHint } from "./lock-texts.ts";
import type { ListedMaterial } from "./material-list.tsx";

// 几个页面共用的内容, 改了就存进文件

type TextProps = {
  target: TextTarget;
  value: string;
  access: EditAccess;
};

/** 管一段文字的保存 */
export function useTextEdit({ target, value }: Omit<TextProps, "access">) {
  const { control, submit } = useEditSubmit();
  const { open, changed } = control;
  // 改到一半时, 这一页别处的保存也会换掉 value; 提示过已更新才算看到了新的
  const seen = useRef(value);
  useEffect(() => {
    if (!open || changed) seen.current = value;
  }, [open, changed, value]);
  const onSave = (text: string) =>
    submit({ what: "text", target, seen: seen.current, value: text });
  return { control, onSave };
}

/** 管一段可能不能改的文字的保存, 不能改时返回 undefined */
function useAllowedEdit({ access, ...props }: TextProps) {
  const edit = useTextEdit(props);
  // 改到一半变成不能改时, 输入框留着, 不然填的和原因都看不到
  return access.can === "all" || edit.control.open ? edit : undefined;
}

/** 画标题、项目名称 */
export function SavedTitle({ size, ...props }: TextProps & { size?: "large" | "medium" }) {
  return (
    <EditableTitle
      kind={props.target.kind === "project" ? "projectName" : "title"}
      size={size}
      value={props.value}
      edit={useAllowedEdit(props)}
      lock={lockReason(props.access)}
    />
  );
}

/** 画描述、版本的目标, 项目的描述必填 */
export function SavedDescription(props: TextProps) {
  return (
    <EditableDescription
      kind={props.target.kind === "version" ? "goal" : "description"}
      value={props.value}
      edit={useAllowedEdit(props)}
      required={props.target.kind === "project"}
      note={unlockHint(props.access)}
    />
  );
}

/** 管一整节的保存: shown 是画出来的列表, seen 是文件里的样子; 返回的 items 跟着拖动先换顺序 */
export function useSectionEdit<Shown, Old, Filled>({
  owner,
  subject,
  shown,
  seen,
  can,
  requestOf,
}: {
  owner: Owner;
  subject: Subject;
  shown: Shown[];
  seen: Old[];
  can: EditAccess["can"];
  requestOf: (edit: ListEdit<Old, Filled>) => EditRequest;
}): { items: Shown[]; edit: SectionEdit<Old, Filled> | undefined } {
  const add = useEditSubmit(subject);
  const modify = useEditSubmit(subject);
  const remove = useEditSubmit(subject);
  const { items, onMove } = useSortSubmit(
    shown,
    (move) => requestOf({ kind: "mv", seen, ...move }),
    { action: useEditUrl(), subject },
  );
  // 弹框开着时变成不能改, 弹框留着, 不然填的和原因都看不到
  const canChange = can === "all" || modify.control.open || remove.control.open;
  const canAdd = canChange || can === "add" || add.control.open;
  const change = {
    edit: {
      control: modify.control,
      onSubmit: (old: Old, filled: Filled) =>
        modify.submit(requestOf({ kind: "modify", seen, old, filled })),
    },
    remove: {
      control: remove.control,
      onSubmit: (old: Old) => remove.submit(requestOf({ kind: "rm", seen, old })),
    },
    onMove,
  };
  const edit = {
    onChooseFile: useFileWindow(owner),
    add: {
      control: add.control,
      onSubmit: (filled: Filled) => add.submit(requestOf({ kind: "add", filled })),
    },
    change: canChange ? change : undefined,
  };
  return { items, edit: canAdd ? edit : undefined };
}

/** 画资料、产品层文档 */
export function SavedMaterials({
  owner,
  materials,
  access,
}: {
  owner: Owner;
  materials: ListedMaterial[];
  access: EditAccess;
}) {
  const { items, edit } = useSectionEdit<ListedMaterial, Material, FilledMaterial>({
    owner,
    subject: "materials",
    shown: materials,
    // missing 是读的时候算出来的, 文件里没有
    seen: materials.map(({ missing, ...material }) => material),
    can: access.can,
    requestOf: (edit) => ({ what: "materials", owner, edit }),
  });
  return (
    <MaterialSection
      kind={owner.kind === "project" ? "productDocs" : "materials"}
      owner={useOwnerUrl(owner)}
      materials={items}
      edit={edit}
      lock={materialLockReason(access)}
    />
  );
}

/** 返回这种对象的条目叫什么 */
function itemKind({ kind }: ItemOwner) {
  switch (kind) {
    case "card":
      return "acceptance";
    case "task":
      return "verification";
    case "version":
      return "criteria";
  }
}

/** 画验收标准、验证方式、怎样算达成, files 是里面写到的真有的文件 */
export function SavedItems({
  owner,
  items: seen,
  files,
  access,
}: {
  owner: ItemOwner;
  items: Item[];
  files: string[];
  access: EditAccess;
}) {
  const { items, edit } = useSectionEdit<Item, Item, FilledItem>({
    owner,
    subject: "content",
    shown: seen,
    seen,
    // 只能添加的只有资料
    can: access.can === "all" ? "all" : "none",
    requestOf: (edit) => ({ what: "items", owner, edit }),
  });
  return (
    <ItemSection
      kind={itemKind(owner)}
      owner={useOwnerUrl(owner)}
      files={files}
      items={items}
      edit={edit}
      lock={lockReason(access)}
      note={unlockHint(access)}
    />
  );
}
