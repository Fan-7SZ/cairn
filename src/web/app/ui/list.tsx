import { clsx } from "cn";
import { ChevronDownIcon, ChevronRightIcon, ChevronUpIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { t } from "#core/utils/i18n.ts";
import { FoldButton } from "./button.tsx";
import { CheckboxBox } from "./checkbox.tsx";
import type { Unstyled } from "./props.ts";
import { Body } from "./text.tsx";
import { useTextClick } from "./text-click.ts";

// 带边框的列表, 一行从左往右: 图标或序号、文字、靠右的东西

// 内容折行时, 图标、序号、按钮和第一行对齐
const firstLineClass = "flex h-10.75 shrink-0 items-center self-start";

/** 画列表的外框 */
export function List({ children }: { children: ReactNode }) {
  return (
    <ul data-slot="list" className="overflow-hidden rounded-lg border">
      {children}
    </ul>
  );
}

/** 画一行, 整行能点或者能拖的写 interactive, 正选中的写 current, 归在分组行下面的写 indented, 弹框里矮一些的写 dense, 标题不到 12 个字宽时靠右的换到下一行的写 wrap; 拖动中的样子也在这里 */
export function ListItem({
  interactive = false,
  current = false,
  indented = false,
  dense = false,
  wrap = false,
  ...props
}: Unstyled<ComponentProps<"li">> & {
  interactive?: boolean;
  current?: boolean;
  indented?: boolean;
  dense?: boolean;
  wrap?: boolean;
}) {
  return (
    <li
      data-slot="list-item"
      {...props}
      className={clsx(
        "group/item relative flex items-center gap-2.5 px-3 not-first:border-t",
        dense ? "min-h-9" : "min-h-11",
        "data-dnd-dragging:rounded-lg data-dnd-dragging:border-t data-dnd-dragging:border-transparent data-dnd-dragging:bg-popover data-dnd-dragging:text-popover-foreground data-dnd-dragging:shadow-md data-dnd-dragging:ring-1 data-dnd-dragging:ring-foreground/10",
        interactive && !current && "hover:bg-muted/50",
        current && "bg-accent",
        indented && "pl-9.5",
        // 编号一栏加 12 个字
        wrap && "flex-wrap gap-y-1 py-2 *:first:grow *:first:basis-55.5",
      )}
    />
  );
}

/** 画行首的图标或序号 */
export function ListItemMark({ children }: { children: ReactNode }) {
  return (
    <span
      className={clsx(firstLineClass, "w-4 justify-center text-muted-foreground [&_svg]:size-4")}
    >
      {children}
    </span>
  );
}

/** 画行首的短文字、标签, 后面的内容折行时和第一行对齐 */
export function ListItemLabel({ children }: { children: ReactNode }) {
  return <span className={firstLineClass}>{children}</span>;
}

/** 画点得开的文字, 点这一行的哪里都算点它 */
export function ListItemLink(props: Unstyled<ComponentProps<typeof Link>>) {
  return (
    <Link
      {...props}
      className="flex min-w-0 items-center gap-2.5 outline-none *:truncate after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
    />
  );
}

/** 画点了执行一步的文字, 点这一行的哪里都算点它, disabled 时变淡 */
export function ListItemButton(props: Unstyled<ComponentProps<"button">>) {
  return (
    <button
      type="button"
      {...props}
      className="flex min-w-0 flex-1 items-center gap-2.5 text-left outline-none *:truncate after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset disabled:opacity-50"
    />
  );
}

/** 画链接开头的编号, 几行的编号一样宽 */
export function ListItemId({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-11 shrink-0">
      <Body as="span" strong>
        {children}
      </Body>
    </span>
  );
}

/** 画编号后面的灰字, 几行要对齐的写 aligned */
export function ListItemNote({
  aligned = false,
  children,
}: {
  aligned?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={clsx("flex shrink-0", aligned && "min-w-14")}>
      <Body as="span" tone="muted">
        {children}
      </Body>
    </span>
  );
}

/** 画标题后面的灰字, 标题放不下时它不省略 */
export function ListItemDetail({ children }: { children: ReactNode }) {
  return (
    <span className="flex shrink-0 pl-0.5">
      <Body as="span" tone="muted">
        {children}
      </Body>
    </span>
  );
}

/** 画标题后面的圆点, 读屏读 label */
export function ListItemDot({ label }: { label: string }) {
  return <span role="img" aria-label={label} className="size-2 shrink-0 rounded-full bg-primary" />;
}

/** 空出上一级编号的宽度, 编号和上一级的标题对齐 */
export function ListItemIndent() {
  return <span className="min-w-11 shrink-0" />;
}

/** 画占满剩下宽度的文字, 放不下时省略 */
export function ListItemText({ children }: { children: ReactNode }) {
  return <span className="flex min-w-0 flex-1 *:truncate">{children}</span>;
}

/** 画占满剩下宽度的文字, 放不下时折行 */
export function ListItemContent({ children }: { children: ReactNode }) {
  return (
    <span className="min-w-0 flex-1 py-2.75 whitespace-pre-wrap wrap-anywhere *:block">
      {children}
    </span>
  );
}

/** 画占满剩下宽度的几句, 上下排 */
export function ListItemStack({ children }: { children: ReactNode }) {
  return <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-3">{children}</div>;
}

/** 画一行末尾的长文字, 放不下时先省略, 点这一行展开, 全文另起一行; label 是前面的短文字 */
export function ListFoldItem({ label, children }: { label: ReactNode; children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(false);
  const [open, setOpen] = useState(false);
  const click = useTextClick(() => setOpen(!open));
  useEffect(() => {
    const text = ref.current?.firstElementChild;
    if (!text || open) return;
    const observer = new ResizeObserver(() => setOverflow(text.scrollWidth > text.clientWidth));
    observer.observe(text);
    return () => observer.disconnect();
  }, [open]);
  const Icon = open ? ChevronUpIcon : ChevronDownIcon;
  return (
    <ListItem interactive={overflow} {...(overflow && click)}>
      <div className={clsx("flex min-w-0 flex-1 items-center gap-x-2.5", open && "flex-wrap")}>
        {label}
        <span
          ref={ref}
          className={clsx(
            "*:block",
            open
              ? "order-last -mt-0.75 basis-full pb-3 whitespace-pre-wrap wrap-anywhere"
              : "min-w-0 flex-1 *:truncate",
          )}
        >
          {children}
        </span>
        {overflow && (
          <span className={clsx(firstLineClass, "ml-auto")}>
            {/* 点它也是点这一行, 不另写 onClick */}
            <button
              type="button"
              aria-expanded={open}
              aria-label={open ? t("web.list.collapse") : t("web.list.expand")}
              className="relative rounded-sm text-muted-foreground outline-none after:absolute after:-inset-2 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50"
            >
              <Icon className="size-4" />
            </button>
          </span>
        )}
      </div>
    </ListItem>
  );
}

/** 画行首的勾选框和它的文字, 点文字也能勾, 文字放不下时折行 */
export function ListItemCheckbox({
  children,
  ...props
}: Unstyled<ComponentProps<typeof CheckboxBox>>) {
  return (
    // biome-ignore lint/a11y/noLabelWithoutControl: 勾选框自己带着 input
    <label className="flex min-w-0 gap-2.5">
      <ListItemLabel>
        <CheckboxBox {...props} />
      </ListItemLabel>
      <ListItemContent>{children}</ListItemContent>
    </label>
  );
}

/** 画靠右的一段: 标签、日期 */
export function ListItemEnd({ children }: { children: ReactNode }) {
  return <span className="ml-auto flex shrink-0 items-center gap-2.5 pr-1">{children}</span>;
}

/** 画靠右的所属一栏, 几行对齐, 没有内容时空着; 英文的词长, 要放宽 */
export function ListItemParent({ children }: { children?: ReactNode }) {
  return (
    <span className="ml-auto flex min-w-12 shrink-0 [&:lang(en)]:min-w-21">
      <Body as="span" tone="muted">
        {children}
      </Body>
    </span>
  );
}

/** 画所属后面的标签一栏, 几行对齐, 没有标签时空着 */
export function ListItemBadges({ children }: { children?: ReactNode }) {
  return <span className="mr-1 flex min-w-38 shrink-0 justify-end gap-2">{children}</span>;
}

/** 画名称、说明和行尾的一排单选, 说明不到 20 个字宽时单选换到下一行 */
export function ListItemChoices({
  choices,
  children,
}: {
  choices: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 self-stretch pb-2.75">
      {/* 说明先按 20 个字算宽度, 再占满剩下的; 它的下留白挪到外层, 换行后的两行才不会隔得太开 */}
      <div className="-mb-2.75 flex min-w-0 grow items-center gap-2.5 self-stretch *:last:w-70">
        {children}
      </div>
      <div className="flex min-w-0 pt-2.75 pr-2.5 *:gap-x-4">{choices}</div>
    </div>
  );
}

/** 放行尾的下拉选择, 几行一样宽 */
export function ListItemSelect({ children }: { children: ReactNode }) {
  return <span className="mr-2.5 ml-auto flex w-24 shrink-0">{children}</span>;
}

/** 画行尾的灰字, 说明这一行怎么样, 要删掉的写 destructive, 画成红字 */
export function ListItemStatus({
  destructive = false,
  children,
}: {
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <span className={clsx("ml-auto flex shrink-0 pr-2.5", destructive && "text-destructive")}>
      <Body as="span" tone={destructive ? undefined : "muted"}>
        {children}
      </Body>
    </span>
  );
}

/** 画占满剩下宽度的文字和行尾的灰字, 文字放不下时折行, 灰字和第一行对齐, 要删掉的写 destructive, 灰字换成红字 */
export function ListItemTextStatus({
  status,
  destructive,
  children,
}: {
  status: ReactNode;
  destructive?: boolean;
  children: ReactNode;
}) {
  return (
    <span className="flex min-w-0 flex-1 items-start gap-2.5 py-1.75">
      <span className="min-w-0 flex-1 wrap-anywhere *:block">{children}</span>
      <ListItemStatus destructive={destructive}>{status}</ListItemStatus>
    </span>
  );
}

/** 画行尾的一处变化, 从什么变成什么 */
export function ListItemChange({ from, to }: { from: string; to: string }) {
  return (
    <span className="ml-auto flex shrink-0 items-center gap-2.5 pr-2.5">
      <Body as="span" tone="muted">
        {from}
      </Body>
      <ChevronRightIcon className="size-3.5 stroke-[2.29px] text-muted-foreground" />
      <Body as="span" strong>
        {to}
      </Body>
    </span>
  );
}

/** 画靠右那一段最后的进度, 几行的右边和左边都对齐 */
export function ListItemProgress({ children }: { children: ReactNode }) {
  return (
    <span className="flex min-w-23 justify-end tabular-nums">
      <Body as="span" tone="muted">
        {children}
      </Body>
    </span>
  );
}

/** 画行尾的按钮, 整行能点时它单独能点 */
export function ListItemActions({ children }: { children: ReactNode }) {
  return <span className={clsx(firstLineClass, "z-1 -mr-1.5 ml-auto")}>{children}</span>;
}

/** 画没有内容时的一行, 归在分组行下面的写 indented, action 是文字后面的按钮 */
export function ListEmpty({
  indented,
  action,
  children,
}: {
  indented?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ListItem indented={indented}>
      <Body as="span" tone="muted">
        {children}
      </Body>
      {action}
    </ListItem>
  );
}

/** 画最后一行的「查看全部」和「收起」, 点这一行的哪里都行 */
export function ListMore({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <ListItem>
      <span className="*:after:absolute *:after:inset-0">
        <FoldButton open={open} onClick={onClick}>
          {open ? t("web.list.collapse") : t("web.tree.showAll")}
        </FoldButton>
      </span>
    </ListItem>
  );
}

/** 画能收起的一组行, 不给 open 时自己记着展开没有; detail 是名称后面的数量或说明, end 是靠右的文字, actions 是行尾的按钮 */
export function ListGroup({
  id,
  name,
  detail,
  end,
  actions,
  defaultOpen = true,
  open: givenOpen,
  onOpenChange,
  children,
}: {
  /** 网址的 # 后面写它就滚到这一行 */
  id?: string;
  name: string;
  detail?: ReactNode;
  end?: ReactNode;
  actions?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
}) {
  const [ownOpen, setOwnOpen] = useState(defaultOpen);
  const open = givenOpen ?? ownOpen;
  const Arrow = open ? ChevronDownIcon : ChevronRightIcon;
  return (
    <>
      <li
        id={id}
        data-slot="list-group"
        className="relative flex h-11 items-center gap-2.5 bg-muted/50 px-3 not-first:border-t"
      >
        <button
          type="button"
          aria-expanded={open}
          className="flex min-w-0 items-center gap-2.5 outline-none after:absolute after:inset-0 focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
          onClick={() => {
            setOwnOpen(!open);
            onOpenChange?.(!open);
          }}
        >
          <Arrow className="size-4 shrink-0 text-muted-foreground" />
          <span className="flex min-w-0 *:truncate">
            <Body as="span" strong>
              {name}
            </Body>
          </span>
        </button>
        <ListItemText>
          <Body as="span" tone="muted">
            {detail}
          </Body>
        </ListItemText>
        {end && (
          <span className={clsx("flex shrink-0", !actions && "pr-1")}>
            <Body as="span" tone="muted">
              {end}
            </Body>
          </span>
        )}
        {actions && <ListItemActions>{actions}</ListItemActions>}
      </li>
      {open && children}
    </>
  );
}
