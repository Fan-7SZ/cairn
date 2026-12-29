import type { ReactNode } from "react";
import type { GateItem } from "#core/domain/gates.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledCheckpoint } from "../edit-request.ts";
import { ListItemCheckbox, ListItemContent } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";
import { CheckpointDialog, RemoveCheckpointDialog } from "./content-dialogs.tsx";
import { ContentSection, type SectionEdit } from "./content-sections.tsx";
import { ItemList } from "./item-list.tsx";

// 检查点一整节: 版本的, 设置里的模板

/** 画一个检查点的勾选框和名称, 不给 onCheck 时点不动 */
export function CheckpointBox({
  gate: { item, check },
  onCheck,
}: {
  gate: GateItem;
  onCheck?: (check: boolean) => void;
}) {
  return (
    <ListItemCheckbox checked={check} readOnly={onCheck === undefined} onCheckedChange={onCheck}>
      <Body as="span">{item}</Body>
    </ListItemCheckbox>
  );
}

/** 画版本的检查点, lock 是锁上的原因; children 画能点的勾选框, 不给就点不动 */
export function CheckpointSection({
  gates,
  edit,
  lock,
  children = (gate) => <CheckpointBox gate={gate} />,
}: {
  gates: GateItem[];
  edit?: SectionEdit<GateItem, FilledCheckpoint>;
  lock?: string;
  children?: (gate: GateItem) => ReactNode;
}) {
  return (
    <ContentSection
      title={t("web.section.checkpoints")}
      addLabel={t("web.dialog.add")}
      items={gates}
      edit={edit}
      lock={lock}
      form={({ control, old, onConfirm }) => (
        <CheckpointDialog control={control} checkpoint={old?.item} onConfirm={onConfirm} />
      )}
      removal={({ old, ...props }) => <RemoveCheckpointDialog {...props} checkpoint={old.item} />}
    >
      {(actions) => (
        // 按名称认, 勾一下不会重建这一行
        <ItemList items={gates} nameOf={({ item }) => item} actions={actions}>
          {(gate) => ({ content: children(gate) })}
        </ItemList>
      )}
    </ContentSection>
  );
}

/** 画检查点模板, 只有名称, 没有勾选框 */
export function CheckpointTemplateSection({
  names,
  edit,
}: {
  names: string[];
  edit?: SectionEdit<string, FilledCheckpoint>;
}) {
  return (
    <ContentSection
      title={t("web.settings.checkpointTemplate")}
      hint={t("web.settings.checkpointTemplateHint")}
      addLabel={t("web.dialog.add")}
      items={names}
      edit={edit}
      form={({ control, old, onConfirm }) => (
        <CheckpointDialog control={control} checkpoint={old} onConfirm={onConfirm} />
      )}
      removal={({ old, ...props }) => <RemoveCheckpointDialog {...props} checkpoint={old} />}
    >
      {(actions) => (
        <ItemList
          items={names}
          actions={actions}
          handleAt="start"
          empty={t("web.settings.noCheckpoints")}
        >
          {(name) => ({
            content: (
              <ListItemContent>
                <Body as="span">{name}</Body>
              </ListItemContent>
            ),
          })}
        </ItemList>
      )}
    </ContentSection>
  );
}
