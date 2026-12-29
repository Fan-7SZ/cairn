import { Fragment, useState } from "react";
import type { CardWithEpic, EpicInfo, EpicWithCards } from "#core/services/epics.ts";
import { t } from "#core/utils/i18n.ts";
import type { FilledEpicInfo } from "../edit-request.ts";
import type { DialogControl } from "../submit.ts";
import { ComboboxItemNote } from "../ui/combobox.tsx";
import { DialogDescription } from "../ui/dialog.tsx";
import { Field, FieldLabel, FieldTitle } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";
import { ActionForm, contentChangedText, dialogOf } from "./action-dialog.tsx";
import { ObjectSearch, PickedObjects } from "./object-picker.tsx";

// 分组的弹框: 新建、编辑名称和描述、管理卡片、删除

type EpicInfoProps = {
  control: DialogControl;
  /** 正在编辑的分组, 不给就是新建 */
  epic?: EpicInfo;
  onConfirm: (filled: FilledEpicInfo) => void;
};

function EpicInfoForm({ control, epic, onConfirm }: EpicInfoProps) {
  const [name, setName] = useState(epic?.name ?? "");
  const [description, setDescription] = useState(epic?.description ?? "");
  return (
    <ActionForm
      control={control}
      title={epic ? t("web.dialog.epicInfo.edit") : t("web.dialog.epicInfo.create")}
      warnings={[contentChangedText(control)]}
      confirm={epic ? t("web.dialog.save") : t("web.dialog.epicInfo.submit")}
      ready={name.trim() !== ""}
      onConfirm={() => onConfirm({ name, description })}
    >
      <Field>
        <FieldLabel>{t("web.dialog.epicInfo.name")}</FieldLabel>
        <Input value={name} onValueChange={setName} />
      </Field>
      <Field>
        <FieldLabel optional>{t("web.dialog.epicInfo.description")}</FieldLabel>
        <Input value={description} onValueChange={setDescription} />
      </Field>
    </ActionForm>
  );
}

/** 画新建分组、编辑分组信息的弹框 */
export const EpicInfoDialog = dialogOf(EpicInfoForm);

type EpicCardsProps = {
  control: DialogControl;
  epic: EpicWithCards;
  /** 能搜到的全部卡片 */
  candidates: CardWithEpic[];
  /** ids 是改完以后的全部编号 */
  onConfirm: (ids: string[]) => void;
};

/** 写出分组的编号和名称 */
function epicLabel({ id, name }: { id: string; name: string }): string {
  return `${id} ${name}`;
}

function EpicCardsForm({ control, epic, candidates, onConfirm }: EpicCardsProps) {
  // 只记加了哪几张、移除了哪几张: 别处改过以后 epic 会换成新的, 别处加的也要列出来
  const [added, setAdded] = useState<CardWithEpic[]>([]);
  const [removed, setRemoved] = useState<string[]>([]);
  const kept = epic.cards.filter(({ id }) => !removed.includes(id));
  const extra = added.filter(({ id }) => epic.cards.every((card) => card.id !== id));
  const picked = [...extra, ...kept].map((card) => ({ kind: "card" as const, ...card }));
  const pick = (card: CardWithEpic) => {
    setRemoved(removed.filter((id) => id !== card.id));
    setAdded([card, ...added]);
  };
  const remove = (id: string) => {
    setRemoved([...removed, id]);
    setAdded(added.filter((card) => card.id !== id));
  };
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.epicCards.title", { id: epic.id })}
      warnings={[contentChangedText(control)]}
      confirm={t("web.dialog.save")}
      ready={kept.length < epic.cards.length || extra.length > 0}
      onConfirm={() => onConfirm(picked.map(({ id }) => id))}
    >
      <Field>
        <FieldLabel>{t("web.dialog.epicCards.add")}</FieldLabel>
        <ObjectSearch
          objects={candidates.map((card) => ({ kind: "card" as const, ...card }))}
          picked={picked}
          endOf={(card) => (
            <ComboboxItemNote>
              {card.epic ? epicLabel(card.epic) : t("web.dialog.epic.none")}
            </ComboboxItemNote>
          )}
          onPick={pick}
        />
      </Field>
      <Field>
        <FieldTitle count={picked.length}>{t("web.dialog.epicCards.cards")}</FieldTitle>
        <PickedObjects objects={picked} onRemove={remove} />
      </Field>
      {extra.some((card) => card.epic) && (
        <DialogDescription>
          {extra.map(
            (card) =>
              card.epic && (
                <Fragment key={card.id}>
                  {t("web.dialog.epicCards.moved", { id: card.id, epic: epicLabel(card.epic) })}
                  <br />
                </Fragment>
              ),
          )}
        </DialogDescription>
      )}
    </ActionForm>
  );
}

/** 画管理一个分组里的卡片的弹框 */
export const EpicCardsDialog = dialogOf(EpicCardsForm, { size: "medium" });

type RemoveEpicProps = {
  control: DialogControl;
  id: string;
  onConfirm: () => void;
};

function RemoveEpicForm({ control, id, onConfirm }: RemoveEpicProps) {
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.remove.title", { name: id })}
      confirm={t("web.dialog.remove.submit")}
      destructive
      onConfirm={onConfirm}
    >
      <DialogDescription>{t("web.dialog.remove.hint")}</DialogDescription>
    </ActionForm>
  );
}

/** 画删除分组前的确认 */
export const RemoveEpicDialog = dialogOf(RemoveEpicForm, { hasFields: false });
