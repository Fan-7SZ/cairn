import type { Item } from "../../../../domain/items.ts";
import type { Material } from "../../../../domain/materials.ts";
import { t } from "../../../../utils/i18n.ts";

// edit 看板的配置、数据和改动判断

/** 描述列表字段的一项 */
export type ListEntry = Item | Material;

/** 描述一种对象的 edit 看板显示什么 */
export type EditViewInfo<T> = {
  noun: "Card" | "Task" | "Version" | "Project";
  // 字段按这里的书写顺序排成块; 值是资料的只能写 materials, 别的列表只能写 list, 其余只能写 text
  fields: {
    [K in keyof T & string]-?: {
      guide: string;
      kind: NonNullable<T[K]> extends Item[]
        ? "list"
        : NonNullable<T[K]> extends Material[]
          ? "materials"
          : "text";
    };
  };
};

/** 列出列表字段的种类 */
export type ListKind = "list" | "materials";

/** 描述看板拿到的配置, 不再按对象的类型查种类 */
export type EditView = {
  noun: EditViewInfo<unknown>["noun"];
  fields: Record<string, { guide: string; kind: "text" | ListKind }>;
};

/** 描述看板里的数据 */
export type EditData = Record<string, string | ListEntry[] | undefined>;

/** 判断一个值是不是空的 */
const isEmpty = (value: EditData[string]) =>
  value === undefined || value === "" || (Array.isArray(value) && value.length === 0);

/** 列出和打开时比改过的字段 */
export function changedKeys(keys: string[], saved: EditData, data: EditData): string[] {
  const same = (a: EditData[string], b: EditData[string]) =>
    isEmpty(a) ? isEmpty(b) : JSON.stringify(a) === JSON.stringify(b);
  return keys.filter((key) => !same(data[key], saved[key]));
}

/** 返回保存时交出去的数据 */
export function editResult(keys: string[], data: EditData): EditData {
  return Object.fromEntries(
    keys.map((key) => [key, data[key]] as const).filter(([, value]) => !isEmpty(value)),
  );
}

/** 返回保存、放弃前的问句 */
export function changesQuestion(verb: "Save" | "Discard", count: number): string {
  switch (verb) {
    case "Save":
      return t("common.edit.question.save", { count });
    case "Discard":
      return t("common.edit.question.discard", { count });
  }
}
