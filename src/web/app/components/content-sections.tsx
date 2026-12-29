import { PlusIcon } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import type { Item } from "#core/domain/items.ts";
import type { Material } from "#core/domain/materials.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledItem, FilledMaterial } from "../edit-request.ts";
import type { DialogControl } from "../submit.ts";
import { Button } from "../ui/button.tsx";
import { LockHint } from "../ui/lock-hint.tsx";
import {
  Section,
  SectionActions,
  SectionCount,
  SectionHeader,
  SectionNote,
  SectionTitle,
} from "../ui/section.tsx";
import { Body } from "../ui/text.tsx";
import {
  type ChooseFile,
  ItemDialog,
  type ItemKind,
  MaterialDialog,
  type MaterialKind,
  RemoveItemDialog,
  RemoveMaterialDialog,
} from "./content-dialogs.tsx";
import type { ItemListActions } from "./item-list.tsx";
import { type ListedMaterial, MaterialList } from "./material-list.tsx";
import { NumberedList } from "./numbered-list.tsx";

// 一整节内容: 标题、数量、添加、列表和它的弹框

/** 描述一个弹框的开关, 和点了主按钮以后怎么提交 */
export type Submission<Args extends unknown[]> = {
  control: DialogControl;
  onSubmit: (...args: Args) => void;
};

/** 描述一整节能做的事; 改和删报告的是那一条原来的内容, 不报第几条, 别处改过以后位置会变 */
export type SectionEdit<Old, Filled> = {
  onChooseFile: ChooseFile;
  add: Submission<[filled: Filled]>;
  /** 不给就只能添加 */
  change?: {
    edit: Submission<[old: Old, filled: Filled]>;
    remove: Submission<[old: Old]>;
    onMove: ItemListActions["onMove"];
  };
};

/** 按内容找出一条在第几个, 找不到是 -1 */
function placeOf<T>(items: T[], item: T): number {
  const content = JSON.stringify(item);
  return items.findIndex((each) => JSON.stringify(each) === content);
}

/** 描述标题那一行写的: 锁上的原因, 和靠右的一句说明 */
type SectionLock = { lock?: string; note?: string };

/** 画一节, 不给 edit 时只能看; hint 是标题右边的一句说明, 给了就不写数量; children 画列表, form 画添加和编辑的弹框, removal 画删除前的确认 */
export function ContentSection<Old, Filled>({
  title,
  hint,
  addLabel,
  items,
  edit,
  lock,
  note,
  children,
  form,
  removal,
}: {
  title: string;
  hint?: string;
  addLabel: string;
  items: Old[];
  edit?: SectionEdit<Old, Filled>;
  children: (actions: ItemListActions | undefined) => ReactNode;
  form: (props: {
    control: DialogControl;
    onChooseFile: ChooseFile;
    old?: Old;
    onConfirm: (filled: Filled) => void;
  }) => ReactNode;
  removal: (props: { control: DialogControl; old: Old; onConfirm: () => void }) => ReactNode;
} & SectionLock) {
  // 点了菜单时记下那一条, 弹框关掉以后也留着, 不然收起的动画里内容会先没了
  const [old, setOld] = useState<Old>();
  const addButton = useRef<HTMLButtonElement>(null);
  const menus = useRef<(HTMLButtonElement | null)[]>([]);
  // 保存时那一条在第几个: 内容改了以后这一行会换掉, 只能按位置找回来
  const saved = useRef(-1);
  const change = edit?.change;
  const pick = (index: number, { control }: { control: DialogControl }) => {
    setOld(items[index]);
    control.onOpenChange(true);
  };
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{title}</SectionTitle>
        {hint && <SectionNote>{hint}</SectionNote>}
        {!hint && items.length > 0 && <SectionCount>{items.length}</SectionCount>}
        {lock && <LockHint reason={lock} />}
        {(note || edit) && (
          <SectionActions>
            {note && (
              <Body as="span" tone="muted">
                {note}
              </Body>
            )}
            {edit && (
              <Button
                ref={addButton}
                variant="outline"
                size="sm"
                onClick={() => edit.add.control.onOpenChange(true)}
              >
                <PlusIcon />
                {addLabel}
              </Button>
            )}
          </SectionActions>
        )}
      </SectionHeader>
      {children(
        change && {
          onMove: change.onMove,
          onEdit: (index) => pick(index, change.edit),
          onDelete: (index) => pick(index, change.remove),
          menuRef: (index) => (button) => {
            menus.current[index] = button;
          },
        },
      )}
      {edit &&
        form({
          control: edit.add.control,
          onChooseFile: edit.onChooseFile,
          onConfirm: edit.add.onSubmit,
        })}
      {edit && change && old !== undefined && (
        <>
          {form({
            control: {
              ...change.edit.control,
              finalFocus: () =>
                change.edit.control.done ? (menus.current[saved.current] ?? null) : true,
            },
            onChooseFile: edit.onChooseFile,
            old,
            onConfirm: (filled) => {
              saved.current = placeOf(items, old);
              change.edit.onSubmit(old, filled);
            },
          })}
          {removal({
            control: {
              ...change.remove.control,
              finalFocus: () => (change.remove.control.done ? addButton.current : true),
            },
            old,
            onConfirm: () => change.remove.onSubmit(old),
          })}
        </>
      )}
    </Section>
  );
}

/** 返回两种资料列表各自的标题、按钮文字和上限 */
function materialSection(kind: MaterialKind) {
  switch (kind) {
    case "materials":
      return { title: t("web.tree.materials"), addLabel: t("web.dialog.add"), limit: 7 };
    case "productDocs":
      return {
        title: t("web.tree.productDocs"),
        addLabel: t("web.dialog.productDoc.add"),
        limit: 5,
      };
  }
}

/** 画资料、产品层文档一整节, owner 是它们所属页面的地址 */
export function MaterialSection({
  kind = "materials",
  owner,
  materials,
  edit,
  lock,
}: {
  kind?: MaterialKind;
  owner: string;
  materials: ListedMaterial[];
  edit?: SectionEdit<Material, FilledMaterial>;
  lock?: string;
}) {
  const { title, addLabel, limit } = materialSection(kind);
  return (
    <ContentSection
      title={title}
      addLabel={addLabel}
      // missing 是页面算出来的, 不是这一条的内容
      items={materials.map(({ missing, ...material }): Material => material)}
      edit={edit}
      lock={lock}
      form={({ old, ...props }) => <MaterialDialog {...props} kind={kind} material={old} />}
      removal={({ old, ...props }) => (
        <RemoveMaterialDialog {...props} kind={kind} material={old} />
      )}
    >
      {(actions) => (
        <MaterialList
          key={owner}
          owner={owner}
          materials={materials}
          actions={actions}
          limit={limit}
        />
      )}
    </ContentSection>
  );
}

function itemSectionTitle(kind: ItemKind): string {
  switch (kind) {
    case "acceptance":
      return t("web.section.acceptance");
    case "verification":
      return t("web.section.verification");
    case "criteria":
      return t("web.section.criteria");
  }
}

/** 画验收标准、验证方式、怎样算达成一整节, owner 是它们所属页面的地址, files 是里面写到的真有的文件, newTab 时文件开新标签页 */
export function ItemSection({
  kind,
  owner,
  files,
  newTab,
  items,
  edit,
  lock,
  note,
}: {
  kind: ItemKind;
  owner: string;
  files: string[];
  newTab?: boolean;
  items: Item[];
  edit?: SectionEdit<Item, FilledItem>;
} & SectionLock) {
  return (
    <ContentSection
      title={itemSectionTitle(kind)}
      addLabel={t("web.dialog.add")}
      items={items}
      edit={edit}
      lock={lock}
      note={note}
      form={({ old, ...props }) => <ItemDialog {...props} kind={kind} item={old} />}
      removal={({ old, ...props }) => <RemoveItemDialog {...props} kind={kind} item={old} />}
    >
      {(actions) => (
        <NumberedList owner={owner} files={files} newTab={newTab} items={items} actions={actions} />
      )}
    </ContentSection>
  );
}
