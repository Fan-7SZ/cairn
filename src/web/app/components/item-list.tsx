import { EllipsisVerticalIcon, PencilIcon, Trash2Icon } from "lucide-react";
import { type ReactNode, type Ref, useState } from "react";
import { t } from "#core/utils/i18n.ts";
import { IconButton } from "../ui/button.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "../ui/dropdown-menu.tsx";
import { List, ListEmpty, ListItem, ListItemMark, ListMore } from "../ui/list.tsx";
import { type HandlePlace, SortableItem, SortableList } from "../ui/sortable.tsx";

// 资料、验收标准这类列表: 每一项能拖动排序, 菜单里有编辑、删除

/** 描述列表往外报告的操作, 第几项都从 0 数 */
export type ItemListActions = {
  onMove: (from: number, to: number) => void;
  onEdit: (index: number) => void;
  onDelete: (index: number) => void;
  /** 拿到第几项的菜单按钮 */
  menuRef?: (index: number) => Ref<HTMLButtonElement>;
};

function ItemMenu({
  ref,
  onEdit,
  onDelete,
}: {
  ref?: Ref<HTMLButtonElement>;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        ref={ref}
        render={
          <IconButton variant="ghost" aria-label={t("web.list.more")}>
            <EllipsisVerticalIcon />
          </IconButton>
        }
      />
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuItem onClick={onEdit}>
            <PencilIcon />
            {t("web.list.edit")}
          </DropdownMenuItem>
          <DropdownMenuItem variant="destructive" onClick={onDelete}>
            <Trash2Icon />
            {t("web.list.remove")}
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** 管超过上限时先收起, 变多了就展开, 不然看不到新加的 */
function useLimit(count: number, limit = Number.POSITIVE_INFINITY) {
  const [open, setOpen] = useState(false);
  const [counted, setCounted] = useState(count);
  if (count !== counted) {
    setCounted(count);
    if (count > counted) setOpen(true);
  }
  return {
    shown: open ? count : Math.min(count, limit),
    more: count > limit && <ListMore open={open} onClick={() => setOpen(!open)} />,
  };
}

/** 画列表, 不给 actions 时只能看, 超过 limit 条先收起; children 返回一项的行首和内容, 不给 mark 时把手在 handleAt */
export function ItemList<T>({
  items: all,
  nameOf,
  actions,
  handleAt,
  limit,
  empty = t("web.list.none"),
  children,
}: {
  items: T[];
  /** 靠什么认出是同一项, 默认是全部内容 */
  nameOf?: (item: T) => string;
  actions?: ItemListActions;
  handleAt?: HandlePlace;
  limit?: number;
  /** 一条都没有时写什么 */
  empty?: string;
  children: (item: T, index: number) => { mark?: ReactNode; content: ReactNode };
}) {
  const { shown, more } = useLimit(all.length, limit);
  const items = all.slice(0, shown);
  if (items.length === 0) {
    return (
      <List>
        <ListEmpty>{empty}</ListEmpty>
      </List>
    );
  }
  if (!actions) {
    return (
      <List>
        {items.map((item, index) => {
          const { mark, content } = children(item, index);
          return (
            // biome-ignore lint/suspicious/noArrayIndexKey: 只能看的列表不会换顺序, 内容可以重复
            <ListItem key={index}>
              {mark !== undefined && <ListItemMark>{mark}</ListItemMark>}
              {content}
            </ListItem>
          );
        })}
        {more}
      </List>
    );
  }
  return (
    <SortableList items={items} nameOf={nameOf} onMove={actions.onMove} footer={more}>
      {(item, { key, ...place }) => {
        const { mark, content } = children(item, place.index);
        return (
          <SortableItem
            key={key}
            {...place}
            mark={mark}
            handleAt={handleAt}
            actions={
              <ItemMenu
                ref={actions.menuRef?.(place.index)}
                onEdit={() => actions.onEdit(place.index)}
                onDelete={() => actions.onDelete(place.index)}
              />
            }
          >
            {content}
          </SortableItem>
        );
      }}
    </SortableList>
  );
}
