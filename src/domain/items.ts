import { isDeepStrictEqual } from "node:util";
import { t } from "../utils/i18n.ts";

// 验收标准、验证方式、怎样算达成的增删改, 以及和资料共用的删除、移动、序号检查

/** 描述列表的一项 */
export type Item = string | { tag: string; text: string };

/** 描述列表命令的结果 */
export type ItemList = { owner?: string; items: Item[] };

/** 返回合法范围的显示文字 */
export function range(max: number): string {
  return max === 0 ? t("common.items.none") : `1-${max}`;
}

/** 检查位置在 1 到 max 之间, 不在就抛错 */
export function assertPosition(position: number, max: number): void {
  if (!Number.isInteger(position) || position < 1 || position > max) {
    throw new Error(t("common.items.positionOutOfRange", { position, range: range(max) }));
  }
}

/** 把命令行的序号转成数字, 不在范围内就抛错 */
export function parseItemNo(input: string, count: number): number {
  const no = Number(input);
  if (!Number.isInteger(no) || no < 1 || no > count) {
    throw new Error(
      t("common.items.itemNotFound", { number: input, range: range(count), total: count }),
    );
  }
  return no;
}

/** 按内容找出一项在列表里的序号, 有几项一样时取第一项, 找不到返回 undefined */
export function itemNoOf<T>(items: T[], item: T): number | undefined {
  const index = items.findIndex((each) => isDeepStrictEqual(each, item));
  return index === -1 ? undefined : index + 1;
}

/** 把内容和 tag 拼成一项 */
export function makeItem(text: string, tag: string | undefined): Item {
  return tag === undefined || tag === "" ? text : { tag, text };
}

export function addItem(items: Item[], item: Item): Item[] {
  return [...items, item];
}

/** 修改第 no 项的内容或 tag */
export function modifyItem(
  items: Item[],
  no: number,
  patch: { text?: string; tag?: string },
): Item[] {
  return items.map((item, i) => {
    if (i !== no - 1) {
      return item;
    }
    const text = patch.text ?? (typeof item === "string" ? item : item.text);
    const tag = patch.tag ?? (typeof item === "string" ? undefined : item.tag);
    return makeItem(text, tag);
  });
}

/** 删第 no 项, 后面的往前补 */
export function removeItem<T>(items: T[], no: number): T[] {
  return items.filter((_, i) => i !== no - 1);
}

/** 把第 no 项移到第 to 个, 其他项的先后不变 */
export function moveItem<T>(items: T[], no: number, to: number): T[] {
  const moving = items[no - 1];
  return items.toSpliced(no - 1, 1).toSpliced(to - 1, 0, moving);
}

/** 描述列表的一次改动 */
export type ItemChange =
  | { kind: "add"; text: string; tag?: string }
  | { kind: "modify"; no: string; text: string; tag?: string }
  | { kind: "modify"; no: string; text?: string; tag: string }
  | { kind: "rm"; no: string }
  | { kind: "mv"; no: string; to: number };

/** 按一次改动修改列表, 序号或位置越界就抛错 */
export function applyItemChange(items: Item[], change: ItemChange): Item[] {
  if (change.kind === "add") {
    return addItem(items, makeItem(change.text, change.tag));
  }
  const no = parseItemNo(change.no, items.length);
  if (change.kind === "modify") {
    return modifyItem(items, no, { text: change.text, tag: change.tag });
  }
  if (change.kind === "mv") {
    assertPosition(change.to, items.length);
    return moveItem(items, no, change.to);
  }
  return removeItem(items, no);
}

/** 把可选字段写回对象, 值为空就去掉这个键 */
export function withOptional<T extends object, K extends keyof T>(
  obj: T,
  key: K,
  value: T[K] | undefined,
): T {
  if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) {
    const { [key]: _, ...rest } = obj;
    return rest as T;
  }
  return { ...obj, [key]: value };
}
