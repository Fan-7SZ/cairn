import { PencilIcon } from "lucide-react";
import type { ObjectBrief, RelationKind } from "#core/services/related.ts";
import { t } from "#core/utils/i18n.ts";
import { useOwnerUrl } from "../edit.ts";
import type { DialogControl } from "../submit.ts";
import { IconButton } from "../ui/button.tsx";
import { TextLink } from "../ui/link.tsx";
import { PropertyEmpty, PropertyItem, PropertyPair, PropertyText } from "../ui/property-list.tsx";
import { EpicDialog, RelationDialog } from "./content-dialogs.tsx";
import { ObjectStateBadge, type PickableObject } from "./object-picker.tsx";

// 右侧的分组、依赖、关联, 和点铅笔出来的弹框

/** 画打开弹框的铅笔, name 是弹框的标题 */
function EditButton({ name, onClick }: { name: string; onClick: () => void }) {
  return (
    <IconButton variant="ghost" aria-label={name} onClick={onClick}>
      <PencilIcon />
    </IconButton>
  );
}

/** 描述一个分组的编号和名称 */
export type EpicOption = { id: string; name: string };

/** 画卡片的分组 */
export function EpicProperty({
  epic,
  epics,
  control,
  onConfirm,
}: {
  /** 现在在哪个分组, 没有分组是 null */
  epic: EpicOption | null;
  epics: EpicOption[];
  control: DialogControl;
  onConfirm: (epic: string | null) => void;
}) {
  return (
    <>
      <PropertyItem
        name={t("web.property.epic")}
        action={
          <EditButton
            name={t("web.dialog.epic.title")}
            onClick={() => control.onOpenChange(true)}
          />
        }
      >
        {epic === null ? (
          <PropertyEmpty>{t("web.property.none")}</PropertyEmpty>
        ) : (
          <PropertyText>{`${epic.id} ${epic.name}`}</PropertyText>
        )}
      </PropertyItem>
      <EpicDialog control={control} epic={epic?.id ?? null} epics={epics} onConfirm={onConfirm} />
    </>
  );
}

/** 返回依赖、关联各自的名称和弹框标题 */
function relationTexts(kind: RelationKind) {
  switch (kind) {
    case "blockedBy":
      return { name: t("web.property.dependencies"), edit: t("web.dialog.relation.blockedBy") };
    case "links":
      return { name: t("web.property.links"), edit: t("web.dialog.relation.links") };
  }
}

/** 画一个依赖或关联的编号, 点了打开它 */
function ObjectLink({ object: { kind, id } }: { object: ObjectBrief }) {
  return <TextLink to={useOwnerUrl({ kind, id })}>{id}</TextLink>;
}

/** 画卡片、Task 的依赖或关联, 依赖带上状态 */
export function RelationProperty({
  kind,
  related,
  objects,
  control,
  onEdit,
  onConfirm,
}: {
  kind: RelationKind;
  related: ObjectBrief[];
  /** 弹框里能搜到的 */
  objects: PickableObject[];
  control: DialogControl;
  /** 点了铅笔, 弹框由外面打开 */
  onEdit: () => void;
  /** ids 是改完以后的全部编号 */
  onConfirm: (ids: string[]) => void;
}) {
  const texts = relationTexts(kind);
  return (
    <>
      <PropertyItem name={texts.name} action={<EditButton name={texts.edit} onClick={onEdit} />}>
        {related.length === 0 && <PropertyEmpty>{t("web.property.none")}</PropertyEmpty>}
        {related.map((object) => (
          <PropertyPair key={object.id}>
            <ObjectLink object={object} />
            {kind === "blockedBy" && <ObjectStateBadge object={object} />}
          </PropertyPair>
        ))}
      </PropertyItem>
      <RelationDialog
        control={control}
        kind={kind}
        related={related}
        objects={objects}
        onConfirm={onConfirm}
      />
    </>
  );
}

/** 画直接依赖它的卡片和 Task, 一个都没有时不画 */
export function DependentsProperty({ dependents }: { dependents: ObjectBrief[] }) {
  if (dependents.length === 0) return null;
  return (
    <PropertyItem name={t("web.property.dependents")}>
      {dependents.map((object) => (
        <PropertyPair key={object.id}>
          <ObjectLink object={object} />
          <ObjectStateBadge object={object} />
        </PropertyPair>
      ))}
    </PropertyItem>
  );
}
