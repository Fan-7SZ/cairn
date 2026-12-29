import { Text, type TextProps } from "ink";
import { createContext, use } from "react";

// 选择条: 一句问句跟着一排选项

type SelectBarData = {
  /** 当前项的 value */
  value: string;
  /** 问句和第一个选项之间空几格 */
  gap: number;
};

const SelectBarContext = createContext<SelectBarData | null>(null);

/** 取选择条的当前项和间距 */
function useSelectBar(): SelectBarData {
  const bar = use(SelectBarContext);
  if (bar === null) throw new Error("useSelectBar must be used within a <SelectBar />");
  return bar;
}

export type SelectBarProps = TextProps & {
  /** 当前项的 value */
  value: string;
  /** 问句和第一个选项之间空几格 */
  gap?: number;
};

/** 画出选择条的根 */
export function SelectBar({ value, gap = 2, ...props }: SelectBarProps) {
  // 整条是一段字, 不用横排的 Box: 放不下时和原来一样按词折行, 不按选项折
  return (
    <SelectBarContext value={{ value, gap }}>
      <Text {...props} />
    </SelectBarContext>
  );
}

/** 画出选择条的问句 */
export function SelectBarLabel({ children, ...props }: TextProps) {
  const { gap } = useSelectBar();
  // 每个选项前面自己带一格, 这里补上其余的
  return (
    <Text {...props}>
      {children}
      {" ".repeat(gap - 1)}
    </Text>
  );
}

export type SelectBarItemProps = TextProps & {
  value: string;
  /** 标成危险色: 不是当前项时红字, 是当前项时红底白字 */
  danger?: boolean;
};

/** 画出一个选项, 当前项反色 */
export function SelectBarItem({ value, danger = false, children, ...props }: SelectBarItemProps) {
  const current = useSelectBar().value === value;
  const style: TextProps = danger
    ? { color: current ? "white" : "red", backgroundColor: current ? "red" : undefined }
    : { inverse: current };
  return (
    <Text>
      {" "}
      <Text {...style} {...props}>
        {" "}
        {children}{" "}
      </Text>
    </Text>
  );
}
