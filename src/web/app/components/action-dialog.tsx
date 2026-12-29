import type { ComponentType, ReactNode, RefObject } from "react";
import { type Assignment, assigneeName } from "#core/domain/assignee.ts";
import { t } from "#core/utils/i18n.ts";
import type { DialogControl } from "../submit.ts";
import { Alert, AlertText } from "../ui/alert.tsx";
import { Button } from "../ui/button.tsx";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogGroup,
  type DialogSize,
  DialogTitle,
} from "../ui/dialog.tsx";

// 各种弹框共用的外壳: 标题、提醒、内容、取消和主按钮

/** 描述 agent、子 agent 可能正在做的事 */
export type WorkStep = "implement" | "verify" | "check";

/** 返回「可能仍在进行中」这一句; 没有标记、标着人的返回 undefined */
export function workingText(assignment: Assignment | null, step: WorkStep): string | undefined {
  if (assignment === null || assignment.assignee === "user") return undefined;
  const who = assigneeName(assignment);
  switch (step) {
    case "implement":
      return t("web.dialog.working.implement", { who });
    case "verify":
      return t("web.dialog.working.verify", { who });
    case "check":
      return t("web.dialog.working.check", { who });
  }
}

/** 返回上次提交时状态变了的那一句 */
export function stateChangedText({ changed }: DialogControl): string | undefined {
  return changed ? t("web.dialog.stateChanged") : undefined;
}

/** 返回上次提交时资料变了的那一句 */
export function materialChangedText({ changed }: DialogControl): string | undefined {
  return changed ? t("web.dialog.contentChanged") : undefined;
}

/** 返回上次提交时资料以外的内容变了的那一句 */
export function contentChangedText({ changed }: DialogControl): string | undefined {
  return changed ? t("web.text.changed") : undefined;
}

/** 画能开关的弹框; 关掉以后内容才卸载, 填的东西跟着清空 */
export function ActionDialog({
  control: { open, onOpenChange, finalFocus },
  hasFields = true,
  size,
  initialFocus,
  children,
}: {
  control: DialogControl;
  /** 有东西要填、要选, 点外面不关, 不然填好的就丢了 */
  hasFields?: boolean;
  size?: DialogSize;
  /** 打开时光标落在哪, 不给就是内容里第一个能聚焦的 */
  initialFocus?: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange} disablePointerDismissal={hasFields}>
      <DialogContent size={size} initialFocus={initialFocus} finalFocus={finalFocus}>
        {children}
      </DialogContent>
    </Dialog>
  );
}

/** 把弹框里的内容包成能开关的弹框, 只有一句话的写 hasFields: false */
export function dialogOf<Props extends { control: DialogControl }>(
  Content: ComponentType<Props>,
  { hasFields, size }: { hasFields?: boolean; size?: DialogSize } = {},
) {
  return function ContentDialog(props: Props) {
    return (
      <ActionDialog control={props.control} hasFields={hasFields} size={size}>
        <Content {...props} />
      </ActionDialog>
    );
  };
}

/** 画标题、提醒、内容和底部按钮; detail 是标题下面的灰字, warnings 是黄色的提醒, warned 是提醒说的那几个, notices 是灰色的提醒 */
export function ActionForm({
  control: { refused },
  title,
  detail,
  warnings = [],
  warned,
  notices = [],
  confirm,
  destructive = false,
  ready = true,
  onConfirm,
  children,
}: {
  control: DialogControl;
  title: string;
  detail?: string;
  warnings?: (string | undefined)[];
  warned?: ReactNode;
  notices?: (string | undefined)[];
  confirm: string;
  destructive?: boolean;
  /** 必填的都填了 */
  ready?: boolean;
  onConfirm: () => void;
  children?: ReactNode;
}) {
  const warningTexts = warnings.filter((text) => text !== undefined);
  const noticeTexts = notices.filter((text) => text !== undefined);
  return (
    // 包成表单: 在单行输入框里按回车等于点主按钮
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onConfirm();
      }}
    >
      <DialogTitle detail={detail}>{title}</DialogTitle>
      <DialogBody>
        {refused !== undefined && (
          <Alert variant="destructive">
            <AlertText>{refused}</AlertText>
          </Alert>
        )}
        {warningTexts.length > 0 && (
          <DialogGroup>
            <Alert variant="warning">
              {warningTexts.map((text) => (
                <AlertText key={text}>{text}</AlertText>
              ))}
            </Alert>
            {warned}
          </DialogGroup>
        )}
        {noticeTexts.length > 0 && (
          <Alert>
            {noticeTexts.map((text) => (
              <AlertText key={text}>{text}</AlertText>
            ))}
          </Alert>
        )}
        {children}
      </DialogBody>
      <DialogFooter>
        <DialogClose render={<Button variant="outline">{t("web.dialog.cancel")}</Button>} />
        <Button variant={destructive ? "destructive" : "default"} type="submit" disabled={!ready}>
          {confirm}
        </Button>
      </DialogFooter>
    </form>
  );
}
