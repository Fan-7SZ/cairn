import { Accessibility } from "@dnd-kit/dom";
import { DragDropProvider } from "@dnd-kit/react";
import { isSortable, useSortable } from "@dnd-kit/react/sortable";
import { GripVerticalIcon } from "lucide-react";
import { type ComponentProps, type ReactNode, useState } from "react";
import { t } from "#core/utils/i18n.ts";
import { List, ListItem, ListItemActions, ListItemMark } from "./list.tsx";

// 能拖动排序的列表: 按住把手拖, 或者焦点在把手上时用键盘排

type ProviderProps = ComponentProps<typeof DragDropProvider>;
type Announcements = NonNullable<ConstructorParameters<typeof Accessibility>[1]>["announcements"];
type Position = { position: number; total: number };

/** 描述放下前读屏软件读什么 */
const announcements: Announcements = {
  dragstart: ({ operation: { source } }, manager) =>
    isSortable(source)
      ? t("web.sortable.lifted", positionOf(source.index, manager.registry.droppables))
      : undefined,
  dragover: ({ operation: { source, target } }, manager) =>
    isSortable(target) && target.id !== source?.id
      ? t("web.sortable.moved", positionOf(target.index, manager.registry.droppables))
      : undefined,
  dragend: ({ canceled, operation: { source } }, manager) => {
    if (canceled) return t("web.sortable.canceled");
    return isSortable(source)
      ? t("web.sortable.dropped", positionOf(source.index, manager.registry.droppables))
      : undefined;
  },
};

function positionOf(index: number, all: Iterable<unknown>): Position {
  return { position: index + 1, total: [...all].length };
}

/** 换掉库自带的英文读屏文字 */
const plugins: ProviderProps["plugins"] = (defaults) => [
  ...defaults.filter((plugin) => plugin !== Accessibility),
  Accessibility.configure({
    announcements,
    screenReaderInstructions: { draggable: t("web.sortable.instructions") },
  }),
];

/** 给每一项一个不重复的 id, 名字一样的按第几次出现区分 */
function withIds<T>(items: T[], nameOf: (item: T) => string): { id: string; item: T }[] {
  const seen = new Map<string, number>();
  return items.map((item) => {
    const name = nameOf(item);
    const nth = seen.get(name) ?? 0;
    seen.set(name, nth + 1);
    return { id: `${nth} ${name}`, item };
  });
}

/** 画能拖动排序的列表, children 画一项, index 从 0 数; 放下后只报告移动, 顺序以 items 为准 */
export function SortableList<T>({
  items,
  nameOf = JSON.stringify,
  onMove,
  footer,
  children,
}: {
  items: T[];
  /** 靠什么认出是同一项, 默认是全部内容; 认不出时这一行会重建, 焦点跟着丢 */
  nameOf?: (item: T) => string;
  onMove: (from: number, to: number) => void;
  /** 排在最后、不参加拖动的一行 */
  footer?: ReactNode;
  children: (item: T, sortable: { key: string; id: string; index: number }) => ReactNode;
}) {
  const [dragged, setDragged] = useState<{ id: string; item: T }[]>();
  const rows = dragged ?? withIds(items, nameOf);
  const onDragOver: ProviderProps["onDragOver"] = (event) => {
    // 不让库自己改 DOM 的顺序, 不然放下以后 items 没变时, 页面和 React 记的对不上
    event.preventDefault();
    const { source, target } = event.operation;
    if (!isSortable(source) || !isSortable(target) || source.index === target.index) return;
    setDragged(rows.toSpliced(source.index, 1).toSpliced(target.index, 0, rows[source.index]));
  };
  const onDragEnd: ProviderProps["onDragEnd"] = ({ canceled, operation: { source } }) => {
    setDragged(undefined);
    if (canceled || !isSortable(source) || source.initialIndex === source.index) return;
    onMove(source.initialIndex, source.index);
  };
  return (
    <DragDropProvider plugins={plugins} onDragOver={onDragOver} onDragEnd={onDragEnd}>
      <List>
        {rows.map(({ id, item }, index) => children(item, { key: id, id, index }))}
        {footer}
      </List>
    </DragDropProvider>
  );
}

/** 描述没有图标、序号的行把手在哪: 行首的空白里, 行尾的按钮前面 */
export type HandlePlace = "start" | "end";

/** 画能拖的一行, mark 是平时行首的图标或序号, 停上去、有焦点、拖动中换成把手; 不给 mark 时把手在 handleAt, 平时不出现 */
export function SortableItem({
  id,
  index,
  mark,
  handleAt = "end",
  actions,
  children,
}: {
  id: string;
  index: number;
  mark?: ReactNode;
  handleAt?: HandlePlace;
  /** 行尾的按钮 */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const { ref, handleRef } = useSortable({ id, index });
  const handle = {
    ref: handleRef,
    type: "button",
    "aria-label": t("web.sortable.handle"),
  } as const;
  return (
    <ListItem ref={ref} interactive>
      {mark !== undefined && (
        <button
          {...handle}
          className="group/handle relative z-1 flex cursor-grab self-start rounded-sm outline-none after:absolute after:inset-y-0 after:-right-1.5 after:-left-3 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset"
        >
          <span className="contents group-hover/item:hidden group-focus-visible/handle:hidden group-data-dnd-dragging/item:hidden">
            <ListItemMark>{mark}</ListItemMark>
          </span>
          <span className="hidden group-hover/item:contents group-focus-visible/handle:contents group-data-dnd-dragging/item:contents">
            <ListItemMark>
              <GripVerticalIcon />
            </ListItemMark>
          </span>
        </button>
      )}
      {mark === undefined && handleAt === "start" && (
        <button
          {...handle}
          // 占行首的内边距, 文字不用往右让; 图标靠左一些, 和文字之间空得开
          className="absolute top-0 left-0 z-1 flex h-10.75 w-2.25 cursor-grab items-center justify-center text-muted-foreground opacity-0 outline-none after:absolute after:inset-y-0 after:-right-2.25 after:left-0 group-hover/item:opacity-100 focus-visible:opacity-100 focus-visible:after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring/50 focus-visible:after:ring-inset group-data-dnd-dragging/item:opacity-100"
        >
          <GripVerticalIcon className="size-3.5 shrink-0 stroke-[2.29px]" />
        </button>
      )}
      {children}
      <ListItemActions>
        {mark === undefined && handleAt === "end" && (
          <button
            {...handle}
            className="flex size-7 cursor-grab items-center justify-center rounded-md text-muted-foreground opacity-0 outline-none group-hover/item:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/50 group-data-dnd-dragging/item:opacity-100"
          >
            <GripVerticalIcon className="size-4" />
          </button>
        )}
        {actions}
      </ListItemActions>
    </ListItem>
  );
}
