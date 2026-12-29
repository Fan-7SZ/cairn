import { Text, Transform } from "ink";
import TextInput from "ink-text-input";
import type { ReactNode } from "react";
import { t } from "../../../../utils/i18n.ts";
import { SelectItemText } from "../shared/select-group.tsx";

// 两种块都要画的零件: 字段名、输入框、去掉续行开头的空格

/** 返回输入框开着时的按键提示 */
export function inputHints(): string[] {
  return [t("common.edit.hint.done"), t("common.edit.hint.cancel")];
}

const ESC = "\u001b";
/** 反色的开头, 输入框的光标是反色的一格 */
const INVERSE = `${ESC}[7m`;

/** 去掉折行后续行开头的空格 */
function trimContinuation(line: string, index: number): string {
  if (index === 0) return line;
  let start = 0;
  // 光标落在行首的空格上时停下, 空格去掉光标就没了
  while (line.startsWith(`${ESC}[`, start) && !line.startsWith(INVERSE, start)) {
    start = line.indexOf("m", start) + 1;
  }
  return line.slice(0, start) + line.slice(start).trimStart();
}

/** 包住值那一块, 去掉续行开头的空格 */
export function Wrapped({ children }: { children: ReactNode }) {
  return <Transform transform={trimContinuation}>{children}</Transform>;
}

/** 画出输入框, 回车没通过校验时后面跟红色 required */
export function Input({
  value,
  error,
  onChange,
}: {
  value: string;
  error: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <Wrapped>
      <Text>
        <TextInput value={value} onChange={onChange} />
        {error && <Text color="red">{t("common.edit.required")}</Text>}
      </Text>
    </Wrapped>
  );
}

/** 画出字段名, 改过的后面标暗色 * */
export function Name({ name, changed }: { name: string; changed: boolean }) {
  return (
    <SelectItemText>
      {name}
      {changed && <Text dimColor> *</Text>}
    </SelectItemText>
  );
}
