import { PlusIcon } from "lucide-react";
import { useState } from "react";
import type { CardType } from "#core/domain/card.ts";
import {
  fitsType,
  type PickChoice,
  type PickOption,
  VERSION_TYPES,
  type VersionType,
  versionTypeName,
} from "#core/domain/version.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Alert, AlertText } from "../ui/alert.tsx";
import { Button } from "../ui/button.tsx";
import { DialogDescription } from "../ui/dialog.tsx";
import { Field, FieldLabel } from "../ui/field.tsx";
import { RadioCard, RadioGroup, RadioGroupItem } from "../ui/radio-group.tsx";
import { Body } from "../ui/text.tsx";
import { Textarea } from "../ui/textarea.tsx";
import { ActionForm, dialogOf, stateChangedText } from "./action-dialog.tsx";
import { acceptedVersion, VersionPicker } from "./version-picker.tsx";

// 版本的弹框: 新建, 给卡片选一个

/** 描述弹框里填好的版本, 目标没填是空串 */
export type FilledVersion = { type: VersionType; goal: string };

type NewVersionProps = {
  control: DialogControl;
  /** 已经发布过 1.0.0 */
  hasMajor: boolean;
  /** 从挑版本那里打开时, 正在挑的那张卡片 */
  card?: { id: string; type: CardType | null };
  onConfirm: (version: FilledVersion) => void;
};

function NewVersionForm({ control, hasMajor, card, onConfirm }: NewVersionProps) {
  const [type, setType] = useState<VersionType | null>(null);
  const [goal, setGoal] = useState("");
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.newVersion.title")}
      warnings={[stateChangedText(control)]}
      confirm={card ? t("web.dialog.newVersion.submitAndPick") : t("web.dialog.newVersion.submit")}
      ready={type !== null}
      onConfirm={() => type && onConfirm({ type, goal })}
    >
      <Field>
        <FieldLabel>{t("web.dialog.newVersion.type")}</FieldLabel>
        <RadioGroup value={type} onValueChange={setType}>
          {VERSION_TYPES.toReversed().map((each) => (
            <RadioGroupItem
              key={each}
              value={each}
              reason={
                card && !fitsType(card.type, each)
                  ? t("web.dialog.pick.storyNotInPatch")
                  : undefined
              }
            >
              {versionTypeName(each)}
            </RadioGroupItem>
          ))}
        </RadioGroup>
      </Field>
      {type === "x" && !hasMajor && (
        <Alert>
          <AlertText>{t("web.dialog.newVersion.firstMajor")}</AlertText>
        </Alert>
      )}
      <Field>
        <FieldLabel optional>{t("web.dialog.newVersion.goal")}</FieldLabel>
        <Textarea value={goal} onChange={(event) => setGoal(event.target.value)} />
      </Field>
      {card && (
        <DialogDescription>{t("web.dialog.newVersion.picks", { id: card.id })}</DialogDescription>
      )}
    </ActionForm>
  );
}

/** 画新建版本的弹框 */
export const NewVersionDialog = dialogOf(NewVersionForm, { size: "medium" });

/** 描述挑进哪个已有的版本, 或者产品层 */
type PickedPlace = Exclude<PickChoice, { kind: "new" }>;

const PRODUCT = "product";

type PickVersionProps = {
  control: DialogControl;
  options: PickOption[];
  /** 选中的版本编号或产品层, 没选是 null */
  picked: string | null;
  onPick: (picked: string | null) => void;
  /** 点了新建版本 */
  onNew: () => void;
  onConfirm: (place: PickedPlace) => void;
};

function PickVersionForm({ control, options, picked, onPick, onNew, onConfirm }: PickVersionProps) {
  const versions = options.flatMap(({ version, ...accepts }) =>
    version ? [{ version, ...accepts }] : [],
  );
  const hasProduct = options.some(({ choice }) => choice.kind === "product");
  const accepted = acceptedVersion(versions, picked);
  return (
    <ActionForm
      control={control}
      title={hasProduct ? t("web.dialog.pick.titleWithProduct") : t("web.dialog.pick.title")}
      warnings={[stateChangedText(control)]}
      confirm={t("web.dialog.pick.submit")}
      ready={picked === PRODUCT || accepted !== undefined}
      onConfirm={() =>
        picked &&
        onConfirm(picked === PRODUCT ? { kind: PRODUCT } : { kind: "existing", id: picked })
      }
    >
      {(versions.length > 0 || hasProduct) && (
        <VersionPicker options={versions} picked={picked} onPick={onPick}>
          {hasProduct && (
            <RadioCard value={PRODUCT}>
              <Body as="span" strong>
                {t("web.property.productLayer")}
              </Body>
            </RadioCard>
          )}
        </VersionPicker>
      )}
      <Button variant="outline" onClick={onNew}>
        <PlusIcon />
        {t("web.dialog.newVersion.title")}
      </Button>
      {accepted?.checked && (
        <DialogDescription>{t("web.dialog.pick.recheck", { id: accepted.id })}</DialogDescription>
      )}
    </ActionForm>
  );
}

/** 画选择版本的弹框 */
export const PickVersionDialog = dialogOf(PickVersionForm);
