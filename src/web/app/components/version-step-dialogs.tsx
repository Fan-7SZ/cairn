import { useState } from "react";
import type { Assignment } from "#core/domain/assignee.ts";
import { isVersionNumber, type VersionType, versionTypeName } from "#core/domain/version.ts";
import type { Seen } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Alert, AlertText } from "../ui/alert.tsx";
import { DialogDescription, DialogFact, DialogFacts, DialogGroup } from "../ui/dialog.tsx";
import { Field, FieldColumns, FieldError, FieldLabel } from "../ui/field.tsx";
import { Input } from "../ui/input.tsx";
import { ListItemContent } from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";
import { Textarea } from "../ui/textarea.tsx";
import { ActionForm, dialogOf, workingText } from "./action-dialog.tsx";
import { ItemList } from "./item-list.tsx";
import { versionStateChanged } from "./version-actions.tsx";
import { acceptedVersion, type VersionOption, VersionPicker } from "./version-picker.tsx";

// 推进、合并、删除版本之前的弹框

/** 描述几种弹框共有的属性 */
type VersionStepProps = {
  control: DialogControl<Seen>;
  id: string;
  /** 谁在核的标记和核对的结果, 没标过是 null */
  assignment: Assignment | null;
  /** 上次提交时页面看到的样子 */
  before: Seen;
  onConfirm: () => void;
};

/** 返回上次提交时变了的那一句, 分状态变了和内容变了 */
export function versionChangedText({ now }: DialogControl<Seen>, before: Seen): string | undefined {
  if (now === undefined) return undefined;
  return versionStateChanged(before, now) ? t("web.dialog.stateChanged") : t("web.text.changed");
}

/** 说明确认达成前要提醒核对没通过, 不用提醒时返回 undefined */
function checkFailedText(assignment: Assignment | null): string | undefined {
  return assignment?.result === "failed" ? t("web.dialog.verifyVersion.checkFailed") : undefined;
}

/** 判断确认达成前要不要先弹框 */
export function asksBeforeVerify(assignment: Assignment | null): boolean {
  return (workingText(assignment, "check") ?? checkFailedText(assignment)) !== undefined;
}

/** 判断撤掉确认前要不要先弹框 */
export function asksBeforeUnverify(assignment: Assignment | null): boolean {
  return workingText(assignment, "check") !== undefined;
}

function VerifyVersionForm({ control, id, assignment, before, onConfirm }: VersionStepProps) {
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.verifyVersion.title", { id })}
      warnings={[versionChangedText(control, before), workingText(assignment, "check")]}
      notices={[checkFailedText(assignment)]}
      confirm={
        asksBeforeVerify(assignment)
          ? t("web.dialog.verifyVersion.force")
          : t("web.step.verifyVersion")
      }
      onConfirm={onConfirm}
    />
  );
}

/** 画确认一个版本达成之前的弹框 */
export const VerifyVersionDialog = dialogOf(VerifyVersionForm, { hasFields: false });

function UnverifyVersionForm({ control, id, assignment, before, onConfirm }: VersionStepProps) {
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.unverifyVersion.title", { id })}
      warnings={[versionChangedText(control, before), workingText(assignment, "check")]}
      confirm={
        asksBeforeUnverify(assignment)
          ? t("web.dialog.unverifyVersion.force")
          : t("web.step.unverifyVersion")
      }
      onConfirm={onConfirm}
    />
  );
}

/** 画撤掉一个版本的确认之前的弹框 */
export const UnverifyVersionDialog = dialogOf(UnverifyVersionForm, { hasFields: false });

/** 描述已确认的版本的样子, 比没确认的多带发布要用的几样 */
export type VerifiedSeen = Seen &
  Required<Pick<Seen, "cards" | "number" | "uncheckedGates" | "build" | "tag">>;

/** 描述发布时填的内容: 起始版本号改过才有, 构建号、git 标签没填是空串 */
export type FilledRelease = { message: string; startNumber?: string; build: string; tag: string };

type ReleaseProps = {
  control: DialogControl<Seen>;
  id: string;
  type: VersionType;
  /** 上一个版本号, 没发布过是 null */
  previous: string | null;
  seen: VerifiedSeen;
  /** 上次提交时页面看到的样子 */
  before: Seen;
  onConfirm: (filled: FilledRelease) => void;
};

/** 画没勾的检查点, 只看不勾 */
function UncheckedGates({ gates }: { gates: string[] }) {
  return (
    <DialogGroup>
      <Alert>
        <AlertText>{t("web.dialog.release.unchecked", { count: gates.length })}</AlertText>
      </Alert>
      <ItemList items={gates}>
        {(gate) => ({
          content: (
            <ListItemContent>
              <Body as="span">{gate}</Body>
            </ListItemContent>
          ),
        })}
      </ItemList>
    </DialogGroup>
  );
}

/** 画第一次发布时先问的起始版本号, number 是先填好的 */
function StartNumberForm({
  control,
  number,
  onConfirm,
}: {
  control: DialogControl<Seen>;
  number: string;
  onConfirm: (number: string) => void;
}) {
  const [filled, setFilled] = useState(number);
  const trimmed = filled.trim();
  const valid = isVersionNumber(trimmed);
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.startNumber.title")}
      confirm={t("web.dialog.startNumber.submit")}
      ready={valid}
      onConfirm={() => onConfirm(trimmed)}
    >
      <Field invalid={!valid}>
        <FieldLabel>{t("web.property.versionNumber")}</FieldLabel>
        <Input value={filled} onValueChange={setFilled} />
        {!valid && <FieldError>{t("web.dialog.startNumber.format")}</FieldError>}
      </Field>
    </ActionForm>
  );
}

function ReleaseVersionForm({
  control,
  id,
  type,
  previous,
  seen,
  before,
  startNumber,
  onConfirm,
}: ReleaseProps & { startNumber: string | undefined }) {
  const { assignment, cards, number, uncheckedGates } = seen;
  const [message, setMessage] = useState("");
  // 没动过的一直跟着 seen 走, 动过的才留着填的
  const [edited, setEdited] = useState<Partial<Pick<FilledRelease, "build" | "tag">>>({});
  const { build, tag } = { build: seen.build ?? "", tag: seen.tag ?? "", ...edited };
  const working = workingText(assignment, "check");
  const countOf = (state: "done" | "dropped") =>
    cards.filter((card) => card.state === state).length;
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.release.title", { id })}
      warnings={[versionChangedText(control, before), working]}
      confirm={
        working !== undefined || uncheckedGates.length > 0
          ? t("web.dialog.release.force")
          : t("web.step.release")
      }
      ready={message.trim() !== ""}
      onConfirm={() => onConfirm({ message, startNumber, build, tag })}
    >
      <DialogFacts>
        <DialogFact
          name={t("web.property.versionNumber")}
          note={
            previous === null ? undefined : t("web.dialog.release.previous", { number: previous })
          }
        >
          {startNumber ?? number}
        </DialogFact>
        <DialogFact name={t("web.property.type")}>{versionTypeName(type)}</DialogFact>
        <DialogFact name={t("web.section.cards")}>
          {t("web.dialog.release.cards", {
            total: cards.length,
            done: countOf("done"),
            dropped: countOf("dropped"),
          })}
        </DialogFact>
      </DialogFacts>
      {uncheckedGates.length > 0 && <UncheckedGates gates={uncheckedGates} />}
      <Field>
        <FieldLabel>{t("web.section.releaseNotes")}</FieldLabel>
        <Textarea
          // 从起始版本号换过来时, 焦点跟着原来的按钮没了
          autoFocus
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </Field>
      <FieldColumns>
        <Field>
          <FieldLabel optional>{t("web.property.build")}</FieldLabel>
          <Input
            placeholder={t("web.dialog.release.buildHint")}
            value={build}
            onValueChange={(value) => setEdited({ ...edited, build: value })}
          />
        </Field>
        <Field>
          <FieldLabel optional>{t("web.property.gitTag")}</FieldLabel>
          <Input
            placeholder={t("web.dialog.release.gitTagHint")}
            value={tag}
            onValueChange={(value) => setEdited({ ...edited, tag: value })}
          />
        </Field>
      </FieldColumns>
      <DialogDescription>{t("web.dialog.release.hint")}</DialogDescription>
    </ActionForm>
  );
}

/** 画发布的两步: 还没发布过版本时先问起始版本号 */
function ReleaseSteps(props: ReleaseProps) {
  const { control, previous, seen } = props;
  const [asked, setAsked] = useState(previous !== null);
  const [startNumber, setStartNumber] = useState<string>();
  const onStart = (number: string) => {
    // 没改过的不记, 后面跟着 seen 走
    if (number !== seen.number) setStartNumber(number);
    setAsked(true);
  };
  if (!asked) return <StartNumberForm control={control} number={seen.number} onConfirm={onStart} />;
  // 填的时候别的版本先发布了, 起始版本号就用不上了
  return (
    <ReleaseVersionForm {...props} startNumber={previous === null ? startNumber : undefined} />
  );
}

/** 画发布一个版本之前的弹框 */
export const ReleaseVersionDialog = dialogOf(ReleaseSteps, { size: "medium" });

type MergeProps = Omit<VersionStepProps, "onConfirm"> & {
  /** 别的没发布的版本, 收不进去的带原因 */
  options: VersionOption[];
  onConfirm: (into: string) => void;
};

function MergeVersionForm({ control, id, assignment, before, options, onConfirm }: MergeProps) {
  const [picked, setPicked] = useState<string | null>(null);
  const into = acceptedVersion(options, picked);
  const working = workingText(assignment, "check");
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.merge.title", { id })}
      warnings={[versionChangedText(control, before), working]}
      confirm={working ? t("web.dialog.merge.force") : t("web.dialog.merge.submit")}
      ready={into !== undefined}
      onConfirm={() => into && onConfirm(into.id)}
    >
      {options.length > 0 && <VersionPicker options={options} picked={picked} onPick={setPicked} />}
      {into && <Body>{t("web.dialog.merge.hint", { id, into: into.id })}</Body>}
      {into?.checked && (
        <DialogDescription>{t("web.dialog.merge.recheck", { into: into.id })}</DialogDescription>
      )}
    </ActionForm>
  );
}

/** 画合并到其他版本的弹框 */
export const MergeVersionDialog = dialogOf(MergeVersionForm, { size: "medium" });

function RemoveVersionForm({
  control,
  id,
  before,
  onConfirm,
}: Omit<VersionStepProps, "assignment">) {
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.removeVersion.title", { id })}
      warnings={[versionChangedText(control, before)]}
      confirm={t("web.step.remove")}
      destructive
      onConfirm={onConfirm}
    >
      <DialogDescription>{t("web.dialog.removeVersion.hint")}</DialogDescription>
    </ActionForm>
  );
}

/** 画删除一个版本之前的弹框 */
export const RemoveVersionDialog = dialogOf(RemoveVersionForm, { hasFields: false });
