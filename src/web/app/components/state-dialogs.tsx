import { useState } from "react";
import type { Assignment } from "#core/domain/assignee.ts";
import type { DropImpact } from "#core/services/related.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { DialogDescription, DialogGroup } from "../ui/dialog.tsx";
import { Field, FieldLabel } from "../ui/field.tsx";
import { RadioGroup, RadioGroupItem } from "../ui/radio-group.tsx";
import { Body } from "../ui/text.tsx";
import { Textarea } from "../ui/textarea.tsx";
import {
  ActionForm,
  dialogOf,
  stateChangedText,
  type WorkStep,
  workingText,
} from "./action-dialog.tsx";
import { type ListedObject, ObjectList } from "./object-list.tsx";
import { ObjectSearch, type PickableObject, PickedObjects } from "./object-picker.tsx";

// 推进、退回、废弃、删除之前的弹框: 写结论和原因

/** 描述几种弹框共有的属性 */
type StateDialogProps = {
  control: DialogControl;
  id: string;
  /** 谁在做的标记, agent、子 agent 会多一句提醒 */
  assignment: Assignment | null;
  /** 标着的人在做哪一步 */
  step: WorkStep;
};

function isFilled(text: string): boolean {
  return text.trim() !== "";
}

/** 画要写的一段话 */
function TextField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Textarea
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </Field>
  );
}

/** 描述完成时跳过了什么: 没核对过, 核对没通过, 或者没经过验证、确认就直接完成 */
export type Skipped = "check" | "failedCheck" | "validation";

/** 从核对的结果判断完成时跳过了什么, 核对通过、需要人工操作的没有 */
export function skippedCheck(assignment: Assignment | null): Skipped | undefined {
  if (assignment === null) return "check";
  return assignment.result === "failed" ? "failedCheck" : undefined;
}

type FinishProps = StateDialogProps & {
  kind: "card" | "task";
  skipped?: Skipped;
  /** 缺少实施文档, 只有 Task 有 */
  noImplementation?: boolean;
  onConfirm: (conclusion: string) => void;
};

function skippedText(kind: "card" | "task", skipped: Skipped | undefined): string | undefined {
  switch (skipped) {
    case undefined:
      return undefined;
    case "check":
      return kind === "card"
        ? t("web.dialog.finish.unchecked")
        : t("web.dialog.finish.taskUnchecked");
    case "failedCheck":
      return kind === "card"
        ? t("web.dialog.finish.checkFailed")
        : t("web.dialog.finish.taskCheckFailed");
    case "validation":
      return kind === "card"
        ? t("web.dialog.finish.notValidated")
        : t("web.dialog.finish.notVerified");
  }
}

/** 返回完成前黄色的一句, 直接完成的连没经过验证、确认一起说 */
function finishWarning({
  kind,
  assignment,
  step,
  direct,
}: Pick<FinishProps, "kind" | "assignment" | "step"> & { direct: boolean }) {
  const working = workingText(assignment, step);
  if (working === undefined || !direct) return working;
  return kind === "card"
    ? t("web.dialog.working.notValidated", { working })
    : t("web.dialog.working.notVerified", { working });
}

function FinishForm({
  control,
  id,
  kind,
  assignment,
  step,
  skipped,
  noImplementation = false,
  onConfirm,
}: FinishProps) {
  const [conclusion, setConclusion] = useState("");
  const direct = skipped === "validation";
  const working = finishWarning({ kind, assignment, step, direct });
  const missing = noImplementation ? t("web.dialog.finish.noImplementation") : undefined;
  const title = direct
    ? t(working ? "web.dialog.finish.confirmDirect" : "web.dialog.finish.direct", { id })
    : t(working ? "web.dialog.finish.confirm" : "web.dialog.finish.title", { id });
  return (
    <ActionForm
      control={control}
      title={title}
      warnings={[stateChangedText(control), working, working && missing]}
      // 有人正在核对时不再说没核对
      notices={working ? [] : [skippedText(kind, skipped), missing]}
      confirm={working ? t("web.dialog.finish.force") : t("web.dialog.finish.submit")}
      ready={isFilled(conclusion)}
      onConfirm={() => onConfirm(conclusion)}
    >
      <TextField label={t("web.dialog.conclusion")} value={conclusion} onChange={setConclusion} />
      {kind === "card" && <DialogDescription>{t("web.dialog.finish.hint")}</DialogDescription>}
    </ActionForm>
  );
}

/** 画完成一张卡片、一个 Task 的弹框 */
export const FinishDialog = dialogOf(FinishForm);

type VerifyProps = Omit<StateDialogProps, "step"> & { onConfirm: () => void };

function VerifyForm({ control, id, assignment, onConfirm }: VerifyProps) {
  const working = workingText(assignment, "implement");
  return (
    <ActionForm
      control={control}
      title={t(working ? "web.dialog.verify.confirm" : "web.dialog.verify.title", { id })}
      warnings={[stateChangedText(control), working]}
      confirm={working ? t("web.dialog.verify.force") : t("web.dialog.verify.submit")}
      onConfirm={onConfirm}
    />
  );
}

/** 画提交一个 Task 验证之前的确认 */
export const VerifyDialog = dialogOf(VerifyForm, { hasFields: false });

/** 返回「以下 Task 可能仍在进行中」这一句, 一个都没有时返回 undefined */
function workingTasksText(tasks: ListedObject[]): string | undefined {
  return tasks.length > 0 ? t("web.dialog.working.tasks") : undefined;
}

/** 描述退回时能选的一个去处, name 是状态的显示名, hint 是有几个去处时后面的灰字 */
export type BackTarget = { state: string; name: string; hint?: string };

type BackProps = StateDialogProps & {
  kind: "card" | "task";
  /** 能退回到的状态, 第一个是默认的 */
  targets: [BackTarget, ...BackTarget[]];
  /** 卡片下面 agent 还在做的 Task */
  workingTasks?: ListedObject[];
  onConfirm: (back: { to: string; reason: string }) => void;
};

function BackForm({
  control,
  id,
  kind,
  assignment,
  step,
  targets,
  workingTasks = [],
  onConfirm,
}: BackProps) {
  const [chosen, setChosen] = useState<string>();
  const [reason, setReason] = useState("");
  const working = workingText(assignment, step) ?? workingTasksText(workingTasks);
  const [first, ...others] = targets;
  // 状态变过以后去处也会变, 选过的不在了就换回默认的
  const { state: to } = targets.find(({ state }) => state === chosen) ?? first;
  return (
    <ActionForm
      control={control}
      title={t(working ? "web.dialog.back.confirm" : "web.dialog.back.title", { id })}
      warnings={[stateChangedText(control), working]}
      warned={workingTasks.length > 0 && <ObjectList objects={workingTasks} />}
      confirm={working ? t("web.dialog.back.force") : t("web.dialog.back.submit")}
      ready={isFilled(reason)}
      onConfirm={() => onConfirm({ to, reason })}
    >
      {others.length > 0 && (
        <Field>
          <FieldLabel>{t("web.dialog.back.to")}</FieldLabel>
          <RadioGroup value={to} onValueChange={setChosen}>
            {targets.map(({ state, name, hint }) => (
              <RadioGroupItem key={state} value={state} hint={hint}>
                {name}
              </RadioGroupItem>
            ))}
          </RadioGroup>
        </Field>
      )}
      <TextField label={t("web.dialog.reason")} value={reason} onChange={setReason} />
      {others.length === 0 && (
        <DialogDescription>
          {kind === "card"
            ? t("web.dialog.back.cardTo", { state: first.name })
            : t("web.dialog.back.taskTo", { state: first.name })}
        </DialogDescription>
      )}
    </ActionForm>
  );
}

/** 画退回一张卡片、一个 Task 的弹框, 只有一个去处时不用选 */
export const BackDialog = dialogOf(BackForm);

type DelayProps = StateDialogProps & {
  /** 从哪个版本移出, 绑定产品层的是 null */
  version: string | null;
  /** 卡片下面 agent 还在做的 Task */
  workingTasks?: ListedObject[];
  onConfirm: (reason: string) => void;
};

function DelayForm({
  control,
  id,
  assignment,
  step,
  version,
  workingTasks = [],
  onConfirm,
}: DelayProps) {
  const [reason, setReason] = useState("");
  const working = workingText(assignment, step) ?? workingTasksText(workingTasks);
  return (
    <ActionForm
      control={control}
      title={t(working ? "web.dialog.delay.confirm" : "web.dialog.delay.title", { id })}
      warnings={[stateChangedText(control), working]}
      warned={workingTasks.length > 0 && <ObjectList objects={workingTasks} />}
      confirm={working ? t("web.dialog.delay.force") : t("web.dialog.delay.submit")}
      ready={isFilled(reason)}
      onConfirm={() => onConfirm(reason)}
    >
      <TextField label={t("web.dialog.reason")} value={reason} onChange={setReason} />
      <DialogDescription>
        {version === null
          ? t("web.dialog.delay.productHint")
          : t("web.dialog.delay.hint", { version })}
      </DialogDescription>
    </ActionForm>
  );
}

/** 画推迟一张卡片的弹框 */
export const DelayDialog = dialogOf(DelayForm);

/** 描述为什么废弃: 写了原因, 或者和另一张卡片重复 */
export type DropReason = { reason: string } | { duplicateOf: string };

type DropCardProps = StateDialogProps & {
  /** 能选作重复的卡片 */
  cards: PickableObject[];
  impact: DropImpact;
  onConfirm: (drop: DropReason) => void;
};

function DropCardForm({
  control,
  id,
  assignment,
  step,
  cards,
  impact: { tasks, dependents },
  onConfirm,
}: DropCardProps) {
  const [why, setWhy] = useState<"unneeded" | "duplicate">("unneeded");
  const [reason, setReason] = useState("");
  const [original, setOriginal] = useState<PickableObject>();
  const working = workingText(assignment, step);
  const drop = (): DropReason | undefined => {
    switch (why) {
      case "unneeded":
        return isFilled(reason) ? { reason } : undefined;
      case "duplicate":
        return original && { duplicateOf: original.id };
    }
  };
  const ready = drop();
  return (
    <ActionForm
      control={control}
      title={t(working ? "web.dialog.drop.confirm" : "web.dialog.drop.title", { id })}
      warnings={[stateChangedText(control), working]}
      confirm={working ? t("web.dialog.drop.force") : t("web.dialog.drop.submit")}
      destructive
      ready={ready !== undefined}
      onConfirm={() => ready && onConfirm(ready)}
    >
      <RadioGroup
        orientation="horizontal"
        aria-label={t("web.dialog.reason")}
        value={why}
        onValueChange={setWhy}
      >
        <RadioGroupItem value="unneeded">{t("web.dialog.drop.unneeded")}</RadioGroupItem>
        <RadioGroupItem value="duplicate">{t("web.dialog.drop.duplicate")}</RadioGroupItem>
      </RadioGroup>
      {why === "unneeded" ? (
        <TextField label={t("web.dialog.reason")} value={reason} onChange={setReason} />
      ) : (
        <>
          <Field>
            <FieldLabel>{t("web.dialog.drop.original")}</FieldLabel>
            <ObjectSearch
              objects={cards}
              picked={original ? [original] : []}
              onPick={setOriginal}
            />
          </Field>
          {original && (
            <PickedObjects objects={[original]} onRemove={() => setOriginal(undefined)} />
          )}
        </>
      )}
      {tasks.length > 0 && (
        <DialogGroup label={t("web.dialog.drop.tasks")}>
          <ObjectList objects={tasks} />
        </DialogGroup>
      )}
      {dependents.length > 0 && (
        <DialogGroup label={t("web.dialog.drop.dependents")}>
          <ObjectList objects={dependents} />
        </DialogGroup>
      )}
      <DialogDescription>{t("web.dialog.drop.hint")}</DialogDescription>
    </ActionForm>
  );
}

/** 画废弃一张卡片的弹框 */
export const DropCardDialog = dialogOf(DropCardForm);

/** 返回「可能仍在进行中, 请先停止相关会话」这一句 */
function stopFirstText(assignment: Assignment | null, step: WorkStep): string | undefined {
  const working = workingText(assignment, step);
  return working && t("web.dialog.working.stopFirst", { working });
}

/** 画依赖它的一列, 没有就什么都没有 */
function Dependents({ label, objects }: { label: string; objects: ListedObject[] }) {
  if (objects.length === 0) return null;
  return (
    <DialogGroup label={label}>
      <ObjectList objects={objects} />
    </DialogGroup>
  );
}

/** 画撤销、废弃时要写的原因 */
function CodeReasonField(props: { value: string; onChange: (value: string) => void }) {
  return (
    <TextField
      label={t("web.dialog.reason")}
      placeholder={t("web.dialog.codeReasonHint")}
      {...props}
    />
  );
}

type TaskCodeProps = StateDialogProps & {
  /** 依赖它、会受影响的卡片和 Task */
  dependents: ListedObject[];
  onConfirm: (reason: string) => void;
};

function DropTaskForm({ control, id, assignment, step, dependents, onConfirm }: TaskCodeProps) {
  const [reason, setReason] = useState("");
  const working = stopFirstText(assignment, step);
  return (
    <ActionForm
      control={control}
      title={t(working ? "web.dialog.drop.confirm" : "web.dialog.drop.title", { id })}
      warnings={[stateChangedText(control), working]}
      notices={[working ? undefined : t("web.dialog.codeUntouched")]}
      confirm={working ? t("web.dialog.drop.force") : t("web.dialog.drop.submit")}
      destructive
      ready={isFilled(reason)}
      onConfirm={() => onConfirm(reason)}
    >
      {working && <Body>{t("web.dialog.codeUntouched")}</Body>}
      <CodeReasonField value={reason} onChange={setReason} />
      <Dependents label={t("web.dialog.drop.taskDependents")} objects={dependents} />
      <DialogDescription>{t("web.dialog.drop.hint")}</DialogDescription>
    </ActionForm>
  );
}

/** 画废弃一个 Task 的弹框 */
export const DropTaskDialog = dialogOf(DropTaskForm);

function RevertForm({ control, id, assignment, step, dependents, onConfirm }: TaskCodeProps) {
  const [reason, setReason] = useState("");
  const working = stopFirstText(assignment, step);
  return (
    <ActionForm
      control={control}
      title={t(working ? "web.dialog.revert.confirm" : "web.dialog.revert.title", { id })}
      warnings={[stateChangedText(control), working]}
      notices={[working ? undefined : t("web.dialog.codeUntouched")]}
      confirm={working ? t("web.dialog.revert.force") : t("web.dialog.revert.submit")}
      ready={isFilled(reason)}
      onConfirm={() => onConfirm(reason)}
    >
      {working && <Body>{t("web.dialog.codeUntouched")}</Body>}
      <Dependents label={t("web.dialog.revert.dependents")} objects={dependents} />
      <CodeReasonField value={reason} onChange={setReason} />
      <DialogDescription>{t("web.dialog.revert.hint")}</DialogDescription>
    </ActionForm>
  );
}

/** 画撤销一个 Task 的实现的弹框 */
export const RevertDialog = dialogOf(RevertForm);

type RemoveProps = {
  control: DialogControl;
  id: string;
  /** 依赖它、还没结束的卡片和 Task */
  dependents: ListedObject[];
  onConfirm: () => void;
};

function RemoveForm({
  control,
  id,
  dependents,
  dependentsLabel,
  hint,
  onConfirm,
}: RemoveProps & {
  dependentsLabel: string;
  /** 说明会删掉什么 */
  hint: string;
}) {
  return (
    <ActionForm
      control={control}
      title={t("web.dialog.remove.title", { name: id })}
      warnings={[stateChangedText(control)]}
      confirm={t("web.dialog.remove.submit")}
      destructive
      onConfirm={onConfirm}
    >
      <Dependents label={dependentsLabel} objects={dependents} />
      <DialogDescription>{hint}</DialogDescription>
    </ActionForm>
  );
}

function RemoveCardForm(props: RemoveProps) {
  return (
    <RemoveForm
      {...props}
      dependentsLabel={t("web.dialog.drop.dependents")}
      hint={t("web.dialog.remove.cardHint")}
    />
  );
}

/** 画删除一张卡片之前的确认 */
export const RemoveCardDialog = dialogOf(RemoveCardForm, { hasFields: false });

function RemoveTaskForm(props: RemoveProps) {
  return (
    <RemoveForm
      {...props}
      dependentsLabel={t("web.dialog.drop.taskDependents")}
      hint={t("web.dialog.remove.taskHint")}
    />
  );
}

/** 画删除一个 Task 之前的确认 */
export const RemoveTaskDialog = dialogOf(RemoveTaskForm, { hasFields: false });
