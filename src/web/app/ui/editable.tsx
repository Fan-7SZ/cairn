import { clsx } from "cn";
import {
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
  type Ref,
  useEffect,
  useRef,
  useState,
} from "react";
import { t } from "#core/utils/i18n.ts";
import { Button, FoldButton } from "./button.tsx";
import { Body, Title } from "./text.tsx";
import { useTextClick } from "./text-click.ts";
import { Textarea } from "./textarea.tsx";

// 原地改的文字: 平时是一段字, 编辑时换成输入框, 字的位置不变

/** 画一段字, 给 onEdit 时点一下、按回车或空格进入编辑; 按住拖动只是选中 */
export function EditableText({
  ref,
  onEdit,
  children,
}: {
  ref?: Ref<HTMLSpanElement>;
  onEdit?: () => void;
  children: ReactNode;
}) {
  const click = useTextClick(() => onEdit?.());
  const wrap = "whitespace-pre-wrap wrap-anywhere";
  if (!onEdit) return <span className={wrap}>{children}</span>;
  return (
    // biome-ignore lint/a11y/useSemanticElements: button 里的字选不中
    <span
      ref={ref}
      role="button"
      tabIndex={0}
      className={clsx(
        wrap,
        "block w-fit max-w-full cursor-text rounded-xs focus-visible:outline-2 focus-visible:outline-offset-4",
      )}
      {...click}
      onKeyDown={(event) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        // 不拦的话这个键会接着落进刚打开的输入框
        event.preventDefault();
        onEdit();
      }}
    >
      {children}
    </span>
  );
}

/** 限制一段话最多多宽 */
export function TextColumn({ children }: { children: ReactNode }) {
  return <div className="max-w-200">{children}</div>;
}

/** 画跟在一段字后面的说明, 放不下时整句折到下一行 */
export function TextNote({ children }: { children: ReactNode }) {
  return (
    <>
      {/* 空格折行时留在上一行的末尾, 下一行不缩进 */}
      {"   "}
      <span className="inline-block">
        <Body as="span" tone="muted">
          {children}
        </Body>
      </span>
    </>
  );
}

const LINES = 3;

/** 量一段字有几行, 收起来的也算 */
function lineCount(element: HTMLElement): number {
  const range = document.createRange();
  // 第一个子节点是正文, 后面可能还跟着说明
  range.selectNode(element.firstChild as Node);
  const lineHeight = Number.parseFloat(getComputedStyle(element).lineHeight);
  return Math.round(range.getBoundingClientRect().height / lineHeight);
}

/** 画一段可能很长的字, 超过三行时先收起, 下面多一个展开的按钮; note 跟在字的后面, 收起时另起一行 */
export function LongText({
  ref,
  onEdit,
  note,
  children,
}: {
  ref?: Ref<HTMLSpanElement>;
  onEdit?: () => void;
  note?: string;
  children: string;
}) {
  const text = useRef<HTMLSpanElement>(null);
  // 没量之前先按长的收起, 不然很长的字会先整段闪一下
  const [long, setLong] = useState<boolean>();
  const [open, setOpen] = useState(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: 换了内容、框没变大小时也要重新量
  useEffect(() => {
    const element = text.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setLong(lineCount(element) > LINES));
    observer.observe(element);
    return () => observer.disconnect();
  }, [children]);
  return (
    <div className="flex flex-col items-start gap-1">
      <EditableText ref={ref} onEdit={onEdit}>
        <span className={clsx("*:block", open || long === false ? "block" : "line-clamp-3")}>
          <Body as="span" ref={text}>
            {children}
            {note && !long && <TextNote>{note}</TextNote>}
          </Body>
        </span>
      </EditableText>
      {long && (
        <FoldButton open={open} onClick={() => setOpen(!open)}>
          {open ? t("web.list.collapse") : t("web.list.expand")}
        </FoldButton>
      )}
      {note && long && <Body tone="muted">{note}</Body>}
    </div>
  );
}

/** 判断这个键是不是输入法在用 */
function isComposing({ nativeEvent, keyCode }: KeyboardEvent): boolean {
  // Safari 上屏的那一下 isComposing 已经是 false, 只有 keyCode 认得出
  return nativeEvent.isComposing || keyCode === 229;
}

/** 画输入框和下面的取消、保存, 按 Esc 等于取消; ready 是能保存 */
export function EditForm({
  ready = true,
  onCancel,
  onSubmit,
  children,
}: {
  ready?: boolean;
  onCancel: () => void;
  onSubmit: () => void;
  children: ReactNode;
}) {
  return (
    // 左右各让出输入框的边框和留白, 里面的字才和平时在同一个位置
    <form
      data-slot="edit-form"
      className="-mx-2.75 flex flex-col gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (ready) onSubmit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !isComposing(event)) onCancel();
      }}
    >
      {children}
      <div className="flex justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onCancel}>
          {t("web.dialog.cancel")}
        </Button>
        <Button size="sm" type="submit" disabled={!ready}>
          {t("web.dialog.save")}
        </Button>
      </div>
    </form>
  );
}

/** 把光标放到内容末尾 */
function focusEnd(input: HTMLTextAreaElement | null) {
  input?.focus();
  input?.setSelectionRange(input.value.length, input.value.length);
}

type EditInputProps = {
  "aria-label": string;
  value: string;
  onValueChange: (value: string) => void;
};

/** 画标题的输入框, 放不下时折行, 按回车提交 */
export function EditTitleInput({
  size = "large",
  onValueChange,
  ...props
}: EditInputProps & { size?: "large" | "medium" }) {
  const onKeyDown: ComponentProps<"textarea">["onKeyDown"] = (event) => {
    if (event.key !== "Enter" || isComposing(event)) return;
    event.preventDefault();
    event.currentTarget.form?.requestSubmit();
  };
  return (
    <Title size={size}>
      <textarea
        ref={focusEnd}
        rows={1}
        {...props}
        className="-mt-1.25 block field-sizing-content w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-1 wrap-anywhere transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
        // 粘贴进来的换行换成空格
        onChange={(event) => onValueChange(event.target.value.replace(/\s*\n\s*/g, " "))}
        onKeyDown={onKeyDown}
      />
    </Title>
  );
}

/** 画一段话的输入框, 按回车换行 */
export function EditTextInput({ onValueChange, ...props }: EditInputProps) {
  return (
    <div className="-mt-2.25">
      <Textarea ref={focusEnd} {...props} onChange={(event) => onValueChange(event.target.value)} />
    </div>
  );
}
