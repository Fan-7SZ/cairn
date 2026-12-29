import { XIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { TERMINAL_STATES } from "#core/domain/card.ts";
import type { ObjectBrief } from "#core/services/related.ts";
import { t } from "#core/utils/i18n.ts";
import { Badge } from "../ui/badge.tsx";
import { IconButton } from "../ui/button.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxFooter,
  ComboboxInput,
  ComboboxItem,
  ComboboxItemText,
  ComboboxList,
} from "../ui/combobox.tsx";
import {
  List,
  ListEmpty,
  ListItem,
  ListItemActions,
  ListItemId,
  ListItemText,
} from "../ui/list.tsx";
import { Body } from "../ui/text.tsx";
import { CardStateBadge, TaskStateBadge } from "./state-badge.tsx";

// 在弹框里搜卡片和 Task, 挑中的列在下面

/** 描述能搜到的一张卡片或一个 Task, blocked 是不能挑它的原因 */
export type PickableObject = ObjectBrief & { blocked?: string };

const SHOWN = 5;

/** 按编号和标题搜, 编号完全一致的排第一, 没结束的在前, 其他的先后不变 */
export function searchObjects<Found extends PickableObject>(
  objects: Found[],
  query: string,
): Found[] {
  const word = query.trim().toLowerCase();
  const rank = ({ id, state }: PickableObject) => {
    if (id.toLowerCase() === word) return 0;
    return (TERMINAL_STATES as readonly string[]).includes(state) ? 2 : 1;
  };
  return objects
    .filter(({ id, title }) => [id, title].some((text) => text.toLowerCase().includes(word)))
    .toSorted((a, b) => rank(a) - rank(b));
}

/** 画一张卡片或一个 Task 的状态 */
export function ObjectStateBadge({ object }: { object: ObjectBrief }) {
  switch (object.kind) {
    case "card":
      return <CardStateBadge state={object.state} />;
    case "task":
      return <TaskStateBadge state={object.state} />;
  }
}

/** 画搜索框和结果, 挑中以后清空搜索框; picked 里的已经挑过, endOf 画没挑过的右边写什么, 不给就是状态 */
export function ObjectSearch<Found extends PickableObject>({
  objects,
  picked,
  endOf = (object) => <ObjectStateBadge object={object} />,
  onPick,
}: {
  objects: Found[];
  picked: PickableObject[];
  endOf?: (object: Found) => ReactNode;
  onPick: (object: Found) => void;
}) {
  const [query, setQuery] = useState("");
  const found = searchObjects(objects, query);
  const shown = found.slice(0, SHOWN);
  const isPicked = ({ id }: PickableObject) => picked.some((each) => each.id === id);
  return (
    <Combobox
      items={shown}
      query={query}
      onQueryChange={setQuery}
      onSelect={(object) => {
        if (isPicked(object)) return;
        onPick(object);
        setQuery("");
      }}
    >
      <ComboboxInput
        // 不归外面的表单管, 在这里按回车不会提交
        form=""
        placeholder={t("web.picker.search")}
        aria-label={t("web.picker.search")}
      />
      <ComboboxContent>
        <ComboboxList>
          {shown.map((object) => (
            <ComboboxItem key={object.id} value={object} disabled={object.blocked !== undefined}>
              <ListItemId>{object.id}</ListItemId>
              <ComboboxItemText hint={object.blocked}>{object.title}</ComboboxItemText>
              {isPicked(object) ? (
                <Badge variant="outline">{t("web.picker.added")}</Badge>
              ) : (
                endOf(object)
              )}
            </ComboboxItem>
          ))}
        </ComboboxList>
        <ComboboxEmpty>{t("web.picker.noResult")}</ComboboxEmpty>
        {found.length > SHOWN && (
          <ComboboxFooter>{t("web.picker.rest", { count: found.length - SHOWN })}</ComboboxFooter>
        )}
      </ComboboxContent>
    </Combobox>
  );
}

/** 画挑中的几个, 点叉移除 */
export function PickedObjects({
  objects,
  onRemove,
}: {
  objects: PickableObject[];
  onRemove: (id: string) => void;
}) {
  return (
    <List>
      {objects.length === 0 && <ListEmpty>{t("web.picker.none")}</ListEmpty>}
      {objects.map((object) => (
        <ListItem key={object.id}>
          <ListItemId>{object.id}</ListItemId>
          <ListItemText>
            <Body as="span">{object.title}</Body>
          </ListItemText>
          <ObjectStateBadge object={object} />
          <ListItemActions>
            <IconButton
              variant="ghost"
              aria-label={t("web.picker.remove", { id: object.id })}
              onClick={() => onRemove(object.id)}
            >
              <XIcon />
            </IconButton>
          </ListItemActions>
        </ListItem>
      ))}
    </List>
  );
}
