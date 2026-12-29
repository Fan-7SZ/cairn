import { PlusIcon } from "lucide-react";
import { useState } from "react";
import type { CardType } from "#core/domain/card.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Field, FieldGroup, FieldLabel } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group.tsx";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger } from "../ui/select.tsx";
import { Textarea } from "../ui/textarea.tsx";
import { ActionForm, dialogOf } from "./action-dialog.tsx";
import { CardTypeSelect } from "./card-type-select.tsx";
import type { EpicOption } from "./relation-properties.tsx";

// 卡片的弹框: 新建

/** 描述新卡片放进哪个分组 */
export type FilledEpic =
  | { kind: "none" }
  | { kind: "found"; id: string }
  | { kind: "new"; name: string; description: string };

/** 描述弹框里填好的卡片, 描述没填是空串 */
export type FilledCard = {
  title: string;
  type: CardType | null;
  epic: FilledEpic;
  description: string;
  state: "inbox" | "pool";
};

type NewCardProps = {
  control: DialogControl;
  /** 能选的全部分组 */
  epics: EpicOption[];
  onConfirm: (card: FilledCard) => void;
};

/** 分组下拉里不是分组的两项 */
const NO_EPIC = "none";
const NEW_EPIC = "new";

function NewCardForm({ control, epics, onConfirm }: NewCardProps) {
  const [title, setTitle] = useState("");
  const [type, setType] = useState<CardType | null>(null);
  /** 选中的那一项: 分组编号, 或者上面两个之一 */
  const [epic, setEpic] = useState<string>(NO_EPIC);
  const [epicName, setEpicName] = useState("");
  const [epicDescription, setEpicDescription] = useState("");
  const [description, setDescription] = useState("");
  const [state, setState] = useState<FilledCard["state"]>("inbox");

  const existing = [
    { value: NO_EPIC, label: t("web.dialog.epic.none") },
    ...epics.map(({ id, name }) => ({ value: id, label: `${id} ${name}` })),
  ];
  const newEpic = { value: NEW_EPIC, label: t("web.dialog.newCard.newEpic") };

  const filledEpic = (): FilledEpic => {
    switch (epic) {
      case NO_EPIC:
        return { kind: "none" };
      case NEW_EPIC:
        return { kind: "new", name: epicName, description: epicDescription };
      default:
        return { kind: "found", id: epic };
    }
  };
  const ready =
    title.trim() !== "" &&
    (state === "inbox" || type !== null) &&
    (epic !== NEW_EPIC || epicName.trim() !== "");
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.newCard.title")}
      confirm={t("web.dialog.newCard.submit")}
      ready={ready}
      onConfirm={() => onConfirm({ title, type, epic: filledEpic(), description, state })}
    >
      <Field>
        <FieldLabel>{t("web.dialog.newCard.cardTitle")}</FieldLabel>
        <Input value={title} onValueChange={setTitle} />
      </Field>
      <Field>
        <FieldLabel optional={state === "inbox"}>{t("web.dialog.newCard.type")}</FieldLabel>
        <CardTypeSelect value={type} onValueChange={setType} />
      </Field>
      <Field>
        <FieldLabel optional>{t("web.dialog.newCard.epic")}</FieldLabel>
        <Select
          items={[...existing, newEpic]}
          value={epic}
          onValueChange={(value) => value !== null && setEpic(value)}
        >
          <SelectTrigger />
          <SelectContent>
            <SelectGroup>
              {existing.map(({ value, label }) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectGroup>
              <SelectItem value={newEpic.value} icon={<PlusIcon />}>
                {newEpic.label}
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      </Field>
      {epic === NEW_EPIC && (
        <FieldGroup>
          <Field>
            <FieldLabel>{t("web.dialog.newCard.epicName")}</FieldLabel>
            <Input value={epicName} onValueChange={setEpicName} />
          </Field>
          <Field>
            <FieldLabel optional>{t("web.dialog.newCard.epicDescription")}</FieldLabel>
            <Input value={epicDescription} onValueChange={setEpicDescription} />
          </Field>
        </FieldGroup>
      )}
      <Field>
        <FieldLabel optional>{t("web.dialog.newCard.description")}</FieldLabel>
        <Textarea value={description} onChange={(event) => setDescription(event.target.value)} />
      </Field>
      <Field>
        <FieldLabel>{t("web.dialog.newCard.addTo")}</FieldLabel>
        <RadioGroup orientation="horizontal" value={state} onValueChange={setState}>
          <RadioGroupItem value="inbox">{t("web.page.inbox")}</RadioGroupItem>
          <RadioGroupItem value="pool">{t("web.dialog.newCard.pool")}</RadioGroupItem>
        </RadioGroup>
      </Field>
    </ActionForm>
  );
}

/** 画新建卡片的弹框 */
export const NewCardDialog = dialogOf(NewCardForm, { size: "medium" });
