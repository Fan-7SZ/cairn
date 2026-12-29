import { Box } from "ink";
import { t } from "../../../../utils/i18n.ts";
import {
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  useSelectItem,
} from "../shared/select-group.tsx";
import { type BlockKey, type Pressed, useBlockInput, useBoard } from "./block.ts";
import { Input, inputHints, Name, Wrapped } from "./parts.tsx";

// 普通字段的块: 名字一列, 值一列, Enter 开输入框改值

/** 描述文本块的状态 */
export type TextState = {
  /** 开着的输入框: 框里的字, 回车时有没有没通过校验; 没开是 null */
  input: { value: string; error: boolean } | null;
};

/** 算出文本块按一个键或输入框改了字之后的结果 */
export function press(
  state: TextState,
  key: BlockKey | { input: string },
  value: string | undefined,
  check: (value: string | undefined) => boolean,
): Pressed<TextState, string | undefined> {
  const { input } = state;
  if (input === null) {
    switch (key) {
      case "enter":
        return { state: { input: { value: value ?? "", error: false } }, handled: true };
      case "up":
      case "down":
        return { state, leave: key, handled: true };
      default:
        return { state, handled: false };
    }
  }
  if (typeof key === "object") {
    return { state: { input: { value: key.input, error: false } }, handled: true };
  }
  switch (key) {
    case "enter": {
      // 只有空白算没填
      const next = input.value.trim() === "" ? undefined : input.value;
      return check(next)
        ? { state: { input: null }, write: { value: next }, handled: true }
        : { state: { input: { ...input, error: true } }, handled: true };
    }
    case "esc":
      return { state: { input: null }, handled: true };
    default:
      // 字由 ink-text-input 收, 别的键在输入框里都不做事
      return { state, handled: true };
  }
}

/** 返回文本块此刻的按键提示 */
export function hints(state: TextState): string[] {
  return state.input === null
    ? [
        t("common.edit.hint.select"),
        t("common.edit.hint.nextField"),
        t("common.edit.hint.edit"),
        t("common.edit.hint.resetField"),
      ]
    : inputHints();
}

/** 画出值, 正在改时是输入框, 没有值时是暗色的 — */
function Value({
  value,
  input,
  onInput,
}: {
  value: string | undefined;
  /** 开着的输入框, 只画在当前项上 */
  input: TextState["input"];
  onInput: (text: string) => void;
}) {
  const open = useSelectItem() ? input : null;
  if (open !== null) return <Input value={open.value} error={open.error} onChange={onInput} />;
  if (value === undefined || value === "") return <SelectItemText dimColor>—</SelectItemText>;
  return (
    <Wrapped>
      <SelectItemText>{value}</SelectItemText>
    </Wrapped>
  );
}

export type TextBlockProps = {
  name: string;
  value: string | undefined;
  changed: boolean;
  /** 字段名那一列的宽度 */
  nameWidth: number;
  state: TextState;
  onState: (state: TextState) => void;
  onChange: (value: string | undefined) => void;
};

/** 画出普通字段, 收这一块的键 */
export function TextBlock({
  name,
  value,
  changed,
  nameWidth,
  state,
  onState,
  onChange,
}: TextBlockProps) {
  const board = useBoard();
  const check = (next: string | undefined) => board.check(name, next);
  const apply = (key: BlockKey | { input: string }) => {
    const pressed = press(state, key, value, check);
    onState(pressed.state);
    if (pressed.write !== undefined) onChange(pressed.write.value);
    if (pressed.leave !== undefined) board.leave(pressed.leave);
    return pressed.handled;
  };
  useBlockInput(name, apply);
  return (
    <SelectItem value={name}>
      <SelectItemIndicator />
      <Box width={nameWidth} flexShrink={0}>
        <Name name={name} changed={changed} />
      </Box>
      <Box>
        <Value value={value} input={state.input} onInput={(text) => apply({ input: text })} />
      </Box>
    </SelectItem>
  );
}
