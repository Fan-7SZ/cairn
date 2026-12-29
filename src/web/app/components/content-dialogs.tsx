import { type RefObject, useEffect, useRef, useState } from "react";
import type { Item } from "#core/domain/items.ts";
import type { Material } from "#core/domain/materials.ts";
import type { RelationKind } from "#core/services/related.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledCheckpoint, FilledItem, FilledMaterial } from "../edit-request.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import { DialogDescription, DialogQuote } from "../ui/dialog.tsx";
import { Field, FieldHeader, FieldLabel, FieldRow } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group.tsx";
import { Textarea } from "../ui/textarea.tsx";
import {
  ActionDialog,
  ActionForm,
  contentChangedText,
  dialogOf,
  materialChangedText,
} from "./action-dialog.tsx";
import { ObjectSearch, type PickableObject, PickedObjects } from "./object-picker.tsx";

// 改内容的弹框: 资料、列表里的一条、检查点、分组、依赖和关联

/** 描述选文件的结果: 选中了, 取消了, 窗口弹不出来 */
export type FileChoice =
  | { kind: "chosen"; path: string }
  | { kind: "canceled" }
  | { kind: "unavailable" };

/** 弹出系统的选文件窗口, 路径是绝对路径; signal 中止时关掉窗口 */
export type ChooseFile = (signal: AbortSignal) => Promise<FileChoice>;

/** 管选文件的过程: 窗口关掉之前不能再点, 弹框关掉时窗口跟着关掉, 弹不出来时给一句提示 */
function useChooseFile(onChooseFile: ChooseFile, onChosen: (path: string) => void) {
  const [choosing, setChoosing] = useState(false);
  const [unavailable, setUnavailable] = useState(false);
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);
  const choose = async () => {
    setChoosing(true);
    request.current = new AbortController();
    const choice = await onChooseFile(request.current.signal);
    setChoosing(false);
    setUnavailable(choice.kind === "unavailable");
    if (choice.kind === "chosen") onChosen(choice.path);
  };
  return {
    choosing,
    choose,
    notice: unavailable ? t("web.dialog.fileUnavailable") : undefined,
  };
}

/** 描述一项资料属于哪个列表 */
export type MaterialKind = "materials" | "productDocs";

/** 返回资料弹框里两种列表不一样的文字 */
export function materialTexts(kind: MaterialKind) {
  switch (kind) {
    case "materials":
      return {
        add: t("web.dialog.material.add"),
        edit: t("web.dialog.material.edit"),
        remove: t("web.dialog.material.remove"),
        removeHint: t("web.dialog.material.removeHint"),
        tagHint: t("web.dialog.material.tagHint"),
      };
    case "productDocs":
      return {
        add: t("web.dialog.productDoc.add"),
        edit: t("web.dialog.productDoc.edit"),
        remove: t("web.dialog.productDoc.remove"),
        removeHint: t("web.dialog.productDoc.removeHint"),
        tagHint: t("web.dialog.productDoc.tagHint"),
      };
  }
}

type MaterialProps = {
  control: DialogControl;
  kind: MaterialKind;
  /** 正在编辑的那一项, 不给就是添加 */
  material?: Material;
  onChooseFile: ChooseFile;
  onConfirm: (material: FilledMaterial) => void;
};

function MaterialForm({ control, kind, material, onChooseFile, onConfirm }: MaterialProps) {
  const texts = materialTexts(kind);
  const [source, setSource] = useState(material?.source ?? "");
  const [description, setDescription] = useState(material?.description ?? "");
  const [tag, setTag] = useState(material?.tag ?? "");
  const { choosing, choose, notice } = useChooseFile(onChooseFile, setSource);
  return (
    <ActionForm
      control={control}
      title={material ? texts.edit : texts.add}
      warnings={[materialChangedText(control)]}
      notices={[notice]}
      confirm={material ? t("web.dialog.save") : t("web.dialog.add")}
      ready={source.trim() !== ""}
      onConfirm={() => onConfirm({ source, description, tag })}
    >
      <Field>
        <FieldLabel>{t("web.dialog.material.source")}</FieldLabel>
        <FieldRow>
          <Input
            placeholder={t("web.dialog.material.sourceHint")}
            value={source}
            onValueChange={setSource}
          />
          <Button variant="outline" disabled={choosing} onClick={choose}>
            {t("web.dialog.material.chooseFile")}
          </Button>
        </FieldRow>
      </Field>
      <Field>
        <FieldLabel optional>{t("web.dialog.material.description")}</FieldLabel>
        <Input
          placeholder={t("web.dialog.material.descriptionHint")}
          value={description}
          onValueChange={setDescription}
        />
      </Field>
      <Field>
        <FieldLabel optional>{t("web.dialog.tag")}</FieldLabel>
        <Input placeholder={texts.tagHint} value={tag} onValueChange={setTag} />
      </Field>
    </ActionForm>
  );
}

/** 画添加、编辑一项资料的弹框 */
export const MaterialDialog = dialogOf(MaterialForm);

/** 描述一条内容属于哪个列表 */
export type ItemKind = "acceptance" | "verification" | "criteria";

/** 返回三种列表各自的弹框标题 */
function itemTitles(kind: ItemKind) {
  switch (kind) {
    case "acceptance":
      return {
        add: t("web.dialog.item.addAcceptance"),
        edit: t("web.dialog.item.editAcceptance"),
        remove: t("web.dialog.item.removeAcceptance"),
      };
    case "verification":
      return {
        add: t("web.dialog.item.addVerification"),
        edit: t("web.dialog.item.editVerification"),
        remove: t("web.dialog.item.removeVerification"),
      };
    case "criteria":
      return {
        add: t("web.dialog.item.addCriteria"),
        edit: t("web.dialog.item.editCriteria"),
        remove: t("web.dialog.item.removeCriteria"),
      };
  }
}

type ItemProps = {
  control: DialogControl;
  kind: ItemKind;
  /** 正在编辑的那一条, 不给就是添加 */
  item?: Item;
  onChooseFile: ChooseFile;
  onConfirm: (item: FilledItem) => void;
};

function ItemForm({
  control,
  kind,
  item,
  textarea,
  onChooseFile,
  onConfirm,
}: ItemProps & { textarea: RefObject<HTMLTextAreaElement | null> }) {
  const isNew = item === undefined;
  const old = typeof item === "object" ? item : { text: item ?? "", tag: "" };
  const [text, setText] = useState(old.text);
  const [tag, setTag] = useState(old.tag);
  const titles = itemTitles(kind);
  const { choosing, choose, notice } = useChooseFile(onChooseFile, (path) => {
    const input = textarea.current;
    if (input === null) return;
    input.setRangeText(path, input.selectionStart, input.selectionEnd, "end");
    setText(input.value);
    input.focus();
  });
  return (
    <ActionForm
      control={control}
      title={isNew ? titles.add : titles.edit}
      warnings={[contentChangedText(control)]}
      notices={[notice]}
      confirm={isNew ? t("web.dialog.add") : t("web.dialog.save")}
      ready={text.trim() !== ""}
      onConfirm={() => onConfirm({ text, tag: tag.trim() })}
    >
      <Field>
        <FieldHeader>
          <FieldLabel>{t("web.dialog.item.text")}</FieldLabel>
          <Button variant="outline" size="sm" disabled={choosing} onClick={choose}>
            {t("web.dialog.item.insertFile")}
          </Button>
        </FieldHeader>
        <Textarea
          ref={textarea}
          value={text}
          placeholder={kind === "criteria" ? t("web.dialog.item.criteriaHint") : undefined}
          onChange={(event) => setText(event.target.value)}
        />
      </Field>
      <Field>
        <FieldLabel optional>{t("web.dialog.tag")}</FieldLabel>
        <Input value={tag} onValueChange={setTag} />
      </Field>
    </ActionForm>
  );
}

/** 画添加、编辑一条验收标准、验证方式、怎样算达成的弹框 */
export function ItemDialog(props: ItemProps) {
  const textarea = useRef<HTMLTextAreaElement>(null);
  return (
    // 「插入文件」排在内容框前面, 不指定就落在它上面
    <ActionDialog control={props.control} initialFocus={textarea}>
      <ItemForm {...props} textarea={textarea} />
    </ActionDialog>
  );
}

type RemoveItemProps = {
  control: DialogControl;
  title: string;
  /** 要删的那一条的内容 */
  content: string;
  /** 删掉以后会怎样 */
  hint: string;
  /** 上次提交时变了的那一句 */
  warning: string | undefined;
  onConfirm: () => void;
};

function RemoveItemForm({ control, title, content, hint, warning, onConfirm }: RemoveItemProps) {
  return (
    <ActionForm
      control={control}
      title={title}
      warnings={[warning]}
      confirm={t("web.dialog.remove.submit")}
      destructive
      onConfirm={onConfirm}
    >
      <DialogQuote>{content}</DialogQuote>
      <DialogDescription>{hint}</DialogDescription>
    </ActionForm>
  );
}

const RemoveItemBase = dialogOf(RemoveItemForm, { hasFields: false });

/** 画删除一项资料前的确认 */
export function RemoveMaterialDialog({
  kind,
  material,
  ...props
}: Omit<RemoveItemProps, "title" | "content" | "hint" | "warning"> & {
  kind: MaterialKind;
  material: Material;
}) {
  const texts = materialTexts(kind);
  return (
    <RemoveItemBase
      {...props}
      title={texts.remove}
      content={material.source}
      hint={texts.removeHint}
      warning={materialChangedText(props.control)}
    />
  );
}

/** 画删除一条验收标准、验证方式、怎样算达成前的确认 */
export function RemoveItemDialog({
  kind,
  item,
  ...props
}: Omit<RemoveItemProps, "title" | "content" | "hint" | "warning"> & {
  kind: ItemKind;
  item: Item;
}) {
  const content = typeof item === "string" ? item : item.text;
  return (
    <RemoveItemBase
      {...props}
      title={itemTitles(kind).remove}
      content={content}
      hint={t("web.dialog.remove.hint")}
      warning={contentChangedText(props.control)}
    />
  );
}

type CheckpointProps = {
  control: DialogControl;
  /** 正在编辑的那一项的名称, 不给就是添加 */
  checkpoint?: string;
  onConfirm: (checkpoint: FilledCheckpoint) => void;
};

function CheckpointForm({ control, checkpoint, onConfirm }: CheckpointProps) {
  const isNew = checkpoint === undefined;
  const [name, setName] = useState(checkpoint ?? "");
  return (
    <ActionForm
      control={control}
      title={isNew ? t("web.dialog.checkpoint.add") : t("web.dialog.checkpoint.edit")}
      warnings={[contentChangedText(control)]}
      confirm={isNew ? t("web.dialog.add") : t("web.dialog.save")}
      ready={name.trim() !== ""}
      onConfirm={() => onConfirm({ name })}
    >
      <Field>
        <FieldLabel>{t("web.dialog.checkpoint.name")}</FieldLabel>
        <Input
          placeholder={t("web.dialog.checkpoint.nameHint")}
          value={name}
          onValueChange={setName}
        />
      </Field>
    </ActionForm>
  );
}

/** 画添加、编辑一个检查点的弹框 */
export const CheckpointDialog = dialogOf(CheckpointForm);

/** 画删除一个检查点前的确认 */
export function RemoveCheckpointDialog({
  checkpoint,
  ...props
}: Omit<RemoveItemProps, "title" | "content" | "hint" | "warning"> & { checkpoint: string }) {
  return (
    <RemoveItemBase
      {...props}
      title={t("web.dialog.checkpoint.remove")}
      content={checkpoint}
      hint={t("web.dialog.remove.hint")}
      warning={contentChangedText(props.control)}
    />
  );
}

type EpicProps = {
  control: DialogControl;
  /** 现在在哪个分组, 没有分组是 null */
  epic: string | null;
  epics: { id: string; name: string }[];
  onConfirm: (epic: string | null) => void;
};

function EpicForm({ control, epic, epics, onConfirm }: EpicProps) {
  const [chosen, setChosen] = useState(epic);
  const options = [
    { id: null, label: t("web.dialog.epic.none") },
    ...epics.map(({ id, name }) => ({ id, label: `${id} ${name}` })),
  ];
  // 现在的排第一
  const sorted = options.toSorted((a, b) => Number(b.id === epic) - Number(a.id === epic));
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.epic.title")}
      warnings={[contentChangedText(control)]}
      confirm={t("web.dialog.save")}
      ready={chosen !== epic}
      onConfirm={() => onConfirm(chosen)}
    >
      <RadioGroup aria-label={t("web.dialog.epic.title")} value={chosen} onValueChange={setChosen}>
        {sorted.map(({ id, label }) => (
          <RadioGroupItem key={id} value={id}>
            {label}
          </RadioGroupItem>
        ))}
      </RadioGroup>
    </ActionForm>
  );
}

/** 画编辑分组的弹框 */
export const EpicDialog = dialogOf(EpicForm);

type RelationProps = {
  control: DialogControl;
  kind: RelationKind;
  /** 已经加上的 */
  related: PickableObject[];
  /** 能搜到的全部卡片和 Task */
  objects: PickableObject[];
  /** ids 是改完以后的全部编号 */
  onConfirm: (ids: string[]) => void;
};

function RelationForm({ control, kind, related, objects, onConfirm }: RelationProps) {
  // 只记加了哪几个、去掉哪几个: 别处改过以后 related 会换成新的, 别处加的也要列出来
  const [added, setAdded] = useState<PickableObject[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const kept = related.filter(({ id }) => !removed.includes(id));
  const extra = added.filter(({ id }) => related.every((object) => object.id !== id));
  const picked = [...kept, ...extra];
  const pick = (object: PickableObject) => {
    setRemoved(removed.filter((id) => id !== object.id));
    setAdded([...added, object]);
  };
  const remove = (id: string) => {
    setRemoved([...removed, id]);
    setAdded(added.filter((object) => object.id !== id));
  };
  return (
    <ActionForm
      control={control}
      title={
        kind === "blockedBy" ? t("web.dialog.relation.blockedBy") : t("web.dialog.relation.links")
      }
      warnings={[contentChangedText(control)]}
      confirm={t("web.dialog.save")}
      ready={kept.length < related.length || extra.length > 0}
      onConfirm={() => onConfirm(picked.map(({ id }) => id))}
    >
      <ObjectSearch objects={objects} picked={picked} onPick={pick} />
      <PickedObjects objects={picked} onRemove={remove} />
    </ActionForm>
  );
}

/** 画编辑依赖、编辑关联的弹框 */
export const RelationDialog = dialogOf(RelationForm, { size: "large" });
