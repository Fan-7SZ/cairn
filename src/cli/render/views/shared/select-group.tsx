import {
  Box,
  type BoxProps,
  type DOMElement,
  Text,
  type TextProps,
  useFocus,
  useFocusManager,
} from "ink";
import {
  createContext,
  type PropsWithChildren,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { type Follow, Viewport } from "./scroll.tsx";

// 一组能选的项: 当前项一直看得见, 项里的组件自己知道是不是当前项
// 和 shadcn 的 SelectGroup 不是一回事: 那边是下拉列表里的一个分段

/** 限定行首光标占几格 */
const INDICATOR_WIDTH = 2;

const SelectGroupContext = createContext<Follow | null>(null);
const SelectItemContext = createContext<boolean | null>(null);

/** 取当前项和各项画在哪 */
function useSelectGroup(): Follow {
  const group = use(SelectGroupContext);
  if (group === null) throw new Error("useSelectGroup must be used within a <SelectGroup />");
  return group;
}

/** 判断所在的那一项是不是当前项 */
export function useSelectItem(): boolean {
  const current = use(SelectItemContext);
  if (current === null) throw new Error("useSelectItem must be used within a <SelectItem />");
  return current;
}

export type SelectGroupProps = PropsWithChildren<BoxProps> & {
  /** 一开始停在哪一项 */
  defaultValue: string;
};

/** 画出一组项, 有焦点的那一项是当前项, 放不下时跟着它滚 */
export function SelectGroup({ defaultValue, ...props }: SelectGroupProps) {
  const [items] = useState(() => new Map<string, DOMElement>());
  const { activeId, focus, disableFocus } = useFocusManager();
  // 刚画出来时焦点还没进这一组, 先按一开始那一项画, 第一帧就有光标
  const value = activeId !== undefined && items.has(activeId) ? activeId : defaultValue;
  const group = { value, items };
  const initial = useRef(defaultValue);
  useEffect(() => {
    // Ink 自带的 Tab 逐项走, Esc 清掉焦点, 都关掉; 关了照样能用 focus 换
    disableFocus();
    focus(initial.current);
  }, [disableFocus, focus]);
  return (
    <SelectGroupContext value={group}>
      {/* 提示和光标后面的字对齐 */}
      <Viewport follow={group} indent={INDICATOR_WIDTH} {...props} />
    </SelectGroupContext>
  );
}

export type SelectItemProps = PropsWithChildren<BoxProps> & { value: string };

/** 包住一项, 登记焦点和位置, 告诉里面的组件是不是当前项 */
export function SelectItem({ value, children, ...props }: SelectItemProps) {
  const group = useSelectGroup();
  const { items } = group;
  useFocus({ id: value });
  const box = useRef<DOMElement>(null);
  useLayoutEffect(() => {
    if (box.current === null) return;
    items.set(value, box.current);
    return () => {
      items.delete(value);
    };
  }, [items, value]);
  return (
    <Box ref={box} {...props}>
      <SelectItemContext value={group.value === value}>{children}</SelectItemContext>
    </Box>
  );
}

/** 画出行首的光标: 当前项是加粗的 ›, 别的项空着 */
export function SelectItemIndicator() {
  const current = useSelectItem();
  // 不被压缩: 同一行后面的字很长时, 光标那两格也不缩
  return (
    <Box flexShrink={0}>
      <Text bold={current}>{(current ? "›" : "").padEnd(INDICATOR_WIDTH)}</Text>
    </Box>
  );
}

/** 画出一项里的字, 当前项加粗 */
export function SelectItemText(props: TextProps) {
  return <Text bold={useSelectItem()} {...props} />;
}
