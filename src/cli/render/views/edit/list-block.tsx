import { Box, Text } from "ink";
import TextInput from "ink-text-input";
import { type Material, modifyMaterial } from "../../../../domain/materials.ts";
import { t } from "../../../../utils/i18n.ts";
import {
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  useSelectItem,
} from "../shared/select-group.tsx";
import { Tag } from "../shared/units.tsx";
import {
  type BlockKey,
  itemValue,
  type OpenInput,
  type Pressed,
  useBlockInput,
  useBoard,
} from "./block.ts";
import type { ListEntry, ListKind } from "./model.ts";
import { Input, inputHints, Name, Wrapped } from "./parts.tsx";

// 列表字段的块: 标题行、各项、+ add, 在块里走行, 改、加、删、排序、打 tag

/** 列表项前面的缩进 */
const ITEM_INDENT = "  ";

/** 判断一项是不是资料 */
const isMaterial = (entry: ListEntry): entry is Material =>
  typeof entry !== "string" && "source" in entry;

/** 返回一项的内容, 资料是来源 */
export function textOf(entry: ListEntry): string {
  if (typeof entry === "string") return entry;
  return isMaterial(entry) ? entry.source : entry.text;
}

/** 返回一项的 tag, 没有返回 undefined */
export const tagOf = (entry: ListEntry): string | undefined =>
  typeof entry === "string" ? undefined : entry.tag;

/** 返回一项的描述, 只有资料有 */
export const descriptionOf = (entry: ListEntry): string | undefined =>
  isMaterial(entry) ? entry.description : undefined;

/** 用输入的字拼出新的一项 */
export function newEntry(kind: ListKind, text: string): ListEntry {
  switch (kind) {
    case "list":
      return text;
    case "materials":
      return { source: text };
  }
}

/** 换内容, 别的字段留着 */
export function withText(entry: ListEntry, text: string): ListEntry {
  if (typeof entry === "string") return text;
  return isMaterial(entry) ? modifyMaterial(entry, { source: text }) : { tag: entry.tag, text };
}

/** 换一项的 tag, 空的就去掉 */
export function withTag(entry: ListEntry, tag: string): ListEntry {
  if (isMaterial(entry)) return modifyMaterial(entry, { tag });
  return tag.trim() === "" ? textOf(entry) : { tag, text: textOf(entry) };
}

/** 描述列表块的状态 */
export type ListState = {
  /** 光标在列表的第几项, 在 + add 上是新项将要占的位置; 在标题行是 null */
  index: number | null;
  /** 开着的输入框, 没开是 null */
  input: OpenInput | null;
};

/** 返回限制在列表里的光标位置 */
// 重置让列表变短后, 光标落在 + add
export const indexIn = (index: number | null, items: ListEntry[]) =>
  index === null ? null : Math.min(index, items.length);

/** 算出列表块按一个键或输入框改了字之后的结果 */
export function press(
  state: ListState,
  key: BlockKey | { input: string },
  kind: ListKind,
  items: ListEntry[],
  check: (items: ListEntry[]) => boolean,
): Pressed<ListState, ListEntry[]> {
  const index = indexIn(state.index, items);
  const { input } = state;
  const at = (next: number | null): ListState => ({ index: next, input: null });
  // 标题行不是列表里的项, 只能走开
  if (index === null) {
    switch (key) {
      case "up":
        return { state: at(null), leave: "up", handled: true };
      case "down":
        return { state: at(0), handled: true };
      default:
        return { state, handled: false };
    }
  }
  const item = items.at(index);
  if (input === null) {
    switch (key) {
      case "up":
        return { state: at(index === 0 ? null : index - 1), handled: true };
      case "down":
        return index === items.length
          ? { state: at(index), leave: "down", handled: true }
          : { state: at(index + 1), handled: true };
      case "shift-up":
      case "shift-down": {
        const to = index + (key === "shift-up" ? -1 : 1);
        if (item === undefined || to < 0 || to >= items.length) return { state, handled: false };
        const moved = [...items];
        [moved[index], moved[to]] = [moved[to], moved[index]];
        return { state: at(to), write: { value: moved }, handled: true };
      }
      case "d":
        return item === undefined
          ? { state, handled: false }
          : {
              state: at(index),
              write: { value: items.filter((_, i) => i !== index) },
              handled: true,
            };
      case "enter":
        if (item !== undefined) {
          return {
            state: { index, input: { target: "value", value: textOf(item), error: false } },
            handled: true,
          };
        }
        return index === items.length
          ? { state: { index, input: { target: "value", value: "", error: false } }, handled: true }
          : { state, handled: false };
      case "e":
        return item !== undefined && isMaterial(item)
          ? {
              state: {
                index,
                input: { target: "description", value: item.description ?? "", error: false },
              },
              handled: true,
            }
          : { state, handled: false };
      case "t":
        return item === undefined
          ? { state, handled: false }
          : {
              state: { index, input: { target: "tag", value: tagOf(item) ?? "", error: false } },
              handled: true,
            };
      default:
        return { state, handled: false };
    }
  }
  if (typeof key === "object") {
    return { state: { index, input: { ...input, value: key.input, error: false } }, handled: true };
  }
  switch (key) {
    case "enter": {
      // 改描述、tag 不校验, 清空就去掉
      if (input.target === "description" && item !== undefined && isMaterial(item)) {
        return {
          state: at(index),
          write: { value: items.with(index, modifyMaterial(item, { description: input.value })) },
          handled: true,
        };
      }
      if (input.target === "tag" && item !== undefined) {
        return {
          state: at(index),
          write: { value: items.with(index, withTag(item, input.value)) },
          handled: true,
        };
      }
      const next =
        item === undefined
          ? [...items, newEntry(kind, input.value)]
          : items.with(index, withText(item, input.value));
      return check(next)
        ? { state: at(index), write: { value: next }, handled: true }
        : { state: { index, input: { ...input, error: true } }, handled: true };
    }
    case "esc":
      return { state: at(index), handled: true };
    default:
      // 字由 ink-text-input 收, 别的键在输入框里都不做事
      return { state, handled: true };
  }
}

/** 返回列表块此刻光标行的按键提示 */
export function hints(state: ListState, items: ListEntry[]): string[] {
  if (state.input !== null) return inputHints();
  const index = indexIn(state.index, items);
  if (index === null) {
    return [
      t("common.edit.hint.select"),
      t("common.edit.hint.nextField"),
      t("common.edit.hint.resetList"),
    ];
  }
  const item = items.at(index);
  if (item === undefined) {
    return [
      t("common.edit.hint.select"),
      t("common.edit.hint.nextField"),
      t("common.edit.hint.add"),
      t("common.edit.hint.resetList"),
    ];
  }
  return [
    t("common.edit.hint.select"),
    t("common.edit.hint.nextField"),
    t("common.edit.hint.edit"),
    ...(isMaterial(item) ? [t("common.edit.hint.description")] : []),
    t("common.edit.hint.tag"),
    t("common.edit.hint.delete"),
    t("common.edit.hint.move"),
    t("common.edit.hint.resetList"),
  ];
}

type LineProps = {
  index: number;
  /** 开着的输入框, 只画在当前项上 */
  input: OpenInput | null;
  onInput: (text: string) => void;
};

/** 画出编号 */
function Prefix({ index }: { index: number }) {
  return (
    <Box flexShrink={0}>
      <SelectItemText>{`${ITEM_INDENT}${index + 1}. `}</SelectItemText>
    </Box>
  );
}

/** 画出一项: 编号、tag、内容、描述, 正在改的那一段是输入框 */
function ItemLine({ item, index, input, onInput }: LineProps & { item: ListEntry }) {
  const current = useSelectItem();
  const open = current ? input : null;
  const tag = tagOf(item);
  const description = descriptionOf(item);
  return (
    <>
      <Prefix index={index} />
      {open?.target === "tag" ? (
        <Box flexShrink={0}>
          <Text dimColor>[</Text>
          <TextInput value={open.value} onChange={onInput} />
          <Text dimColor>]</Text>
          <Text> </Text>
        </Box>
      ) : (
        // [tag] 自己带粗体和暗色, 不嵌在别的粗体里, 和值之间隔一个不带样式的空格:
        // Ink 合并样式时, 加粗里套暗色, 暗色的结束码 (22) 连加粗一起关掉, 后面的值就不粗了; 隔开以后值那里重新打开粗体
        tag !== undefined && (
          <Box flexShrink={0}>
            <Tag bold={current}>{tag}</Tag>
            <Text> </Text>
          </Box>
        )
      )}
      <Box>
        <Wrapped>
          <Text>
            {open?.target === "value" ? (
              <Input value={open.value} error={open.error} onChange={onInput} />
            ) : (
              <SelectItemText>{textOf(item)}</SelectItemText>
            )}
            {open?.target === "description" ? (
              <>
                {" "}
                <Input value={open.value} error={open.error} onChange={onInput} />
              </>
            ) : (
              description !== undefined && (
                <>
                  {" "}
                  <Text dimColor>{description}</Text>
                </>
              )
            )}
          </Text>
        </Wrapped>
      </Box>
    </>
  );
}

/** 画出 + add, 正在加时是新项的编号和输入框 */
function AddLine({ index, input, onInput }: LineProps) {
  const open = useSelectItem() ? input : null;
  if (open === null) {
    return (
      <SelectItemText>
        {ITEM_INDENT}
        <Text dimColor>{t("common.edit.addItem")}</Text>
      </SelectItemText>
    );
  }
  return (
    <>
      <Prefix index={index} />
      <Box>
        <Input value={open.value} error={open.error} onChange={onInput} />
      </Box>
    </>
  );
}

export type ListBlockProps = {
  name: string;
  kind: ListKind;
  items: ListEntry[];
  changed: boolean;
  state: ListState;
  onState: (state: ListState) => void;
  onChange: (items: ListEntry[]) => void;
};

/** 画出列表字段, 收这一块的键 */
export function ListBlock({
  name,
  kind,
  items,
  changed,
  state,
  onState,
  onChange,
}: ListBlockProps) {
  const board = useBoard();
  const check = (next: ListEntry[]) => board.check(name, next);
  const apply = (key: BlockKey | { input: string }) => {
    const pressed = press(state, key, kind, items, check);
    onState(pressed.state);
    if (pressed.write !== undefined) onChange(pressed.write.value);
    if (pressed.leave !== undefined) board.leave(pressed.leave);
    return pressed.handled;
  };

  useBlockInput(name, apply);

  const line = { input: state.input, onInput: (text: string) => apply({ input: text }) };
  return (
    <Box flexDirection="column">
      <SelectItem value={name}>
        <SelectItemIndicator />
        <Name name={name} changed={changed} />
      </SelectItem>
      {/* + add 是最后一个位置, 和各项在一串里: 加一项时那个位置变成新项, 焦点还在上面 */}
      {[...items, null].map((item, i) => (
        <SelectItem
          // biome-ignore lint/suspicious/noArrayIndexKey: 项没有编号, 只能按位置区分
          key={i}
          value={itemValue(name, i)}
        >
          <SelectItemIndicator />
          {item === null ? (
            <AddLine index={i} {...line} />
          ) : (
            <ItemLine item={item} index={i} {...line} />
          )}
        </SelectItem>
      ))}
    </Box>
  );
}
