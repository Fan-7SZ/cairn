import { useEffect, useRef, useTransition } from "react";
import { useSearchParams } from "react-router";
import { isLeaving } from "./connection.tsx";

// 卡片列表页、Task 页共用的筛选、分组和预览: 选了什么都写在网址里, 默认的样子没有参数

const BY = "by";
const ENDED = "ended";
const CLOSED = "closed";
const PREVIEW = "preview";

/** 描述一个能选的值, ended 是已结束的才有的 */
export type Choice = { value: string; label: string; ended?: boolean };

/** 描述能拿来筛选、分组的一项; key 也是网址里的参数名, choices 按显示的先后列出全部的值, fixed 是没有对应的行也列在筛选里 */
export type ListField<Row> = {
  key: string;
  name: string;
  choices: Choice[];
  fixed?: boolean;
  valueFrom: (row: Row) => string;
};

/** 描述一种排法: 按哪一项分组, 和它的名称 */
export type Grouping<Row> = { name: string; field: ListField<Row> };

/** 描述一页列表能怎么看 */
export type ListShape<Row> = {
  /** 第一种是默认的 */
  groupings: [Grouping<Row>, ...Grouping<Row>[]];
  filters: ListField<Row>[];
  /** 组里先按它排 */
  order: ListField<Row>;
  /** 返回 order 一样的再怎么排, 小的在前, 还一样的按编号 */
  rankOf: (row: Row) => number;
};

/** 描述一页列表现在怎么看 */
export type ListView = {
  /** 按哪一项分组 */
  by: string;
  /** 每个筛选选了哪些值 */
  picked: Record<string, string[]>;
  ended: boolean;
  /** 收起的分组 */
  closed: string[];
  /** 在右边预览哪一条的编号 */
  preview?: string;
};

/** 按现在怎么看算出改成怎么看, 并且改掉 */
export type ChangeView = (next: (view: ListView) => ListView) => void;

/** 描述分好的一组 */
export type RowGroup<Row> = { value: string; label: string; rows: Row[] };

/** 取出按哪一项分组, 没有这一种就用默认的 */
function groupField<Row>({ groupings }: ListShape<Row>, by: string | null): ListField<Row> {
  return (groupings.find(({ field }) => field.key === by) ?? groupings[0]).field;
}

// ---------- 网址 ----------

/** 判断网址里有没有「显示已结束」 */
export function hasEnded(params: URLSearchParams): boolean {
  return params.has(ENDED);
}

/** 取出网址里写的在预览哪一条 */
export function previewedId(params: URLSearchParams): string | undefined {
  return params.get(PREVIEW) ?? undefined;
}

/** 从网址读出现在怎么看, 现在没有的值当作没选 */
export function readView<Row>(params: URLSearchParams, shape: ListShape<Row>): ListView {
  const picked = shape.filters.map(({ key, choices }) => {
    const values = params.getAll(key);
    return [key, choices.map(({ value }) => value).filter((value) => values.includes(value))];
  });
  return {
    by: groupField(shape, params.get(BY)).key,
    picked: Object.fromEntries(picked),
    ended: hasEnded(params),
    closed: params.getAll(CLOSED),
    preview: previewedId(params),
  };
}

/** 把现在怎么看写成网址的参数 */
export function viewParams<Row>(
  { by, picked, ended, closed, preview }: ListView,
  { groupings }: ListShape<Row>,
): URLSearchParams {
  const params = new URLSearchParams();
  if (by !== groupings[0].field.key) params.set(BY, by);
  for (const [key, values] of Object.entries(picked)) {
    for (const value of values) params.append(key, value);
  }
  if (ended) params.set(ENDED, "1");
  for (const value of closed) params.append(CLOSED, value);
  if (preview !== undefined) params.set(PREVIEW, preview);
  return params;
}

/** 从网址读出现在怎么看, 改的时候不进浏览器历史, 页面不滚动 */
export function useListView<Row>(shape: ListShape<Row>) {
  const [params, setParams] = useSearchParams();
  const [pending, startChange] = useTransition();
  const asked = useRef(params);
  // 点下去到 isLeaving 变成真还要一会儿, 这一段自己记着
  const asking = useRef(false);
  useEffect(() => {
    if (!asking.current) asked.current = params;
  }, [params]);
  useEffect(() => {
    if (!pending) asking.current = false;
  }, [pending]);
  const change: ChangeView = (next) => {
    // 上一次改的还没换好页面时接着它改, 不然连着点两下会丢掉第一下
    const from = asking.current || isLeaving() ? asked.current : params;
    asked.current = viewParams(next(readView(from, shape)), shape);
    asking.current = true;
    startChange(() => setParams(asked.current, { replace: true, preventScrollReset: true }));
  };
  return { view: readView(params, shape), change };
}

// ---------- 改 ----------

/** 返回加上或去掉一个值以后的列表 */
export function toggled(values: string[], value: string, on: boolean): string[] {
  const others = values.filter((each) => each !== value);
  return on ? [...others, value] : others;
}

/** 返回勾上或取消「显示已结束」以后怎么看, 取消时选中的已结束的值一起去掉 */
export function withEnded<Row>(
  view: ListView,
  { filters }: ListShape<Row>,
  ended: boolean,
): ListView {
  if (ended) return { ...view, ended };
  const picked = filters.map(({ key, choices }) => {
    const gone = choices.filter((choice) => choice.ended).map(({ value }) => value);
    return [key, view.picked[key]?.filter((value) => !gone.includes(value)) ?? []];
  });
  return { ...view, ended, picked: Object.fromEntries(picked) };
}

/** 返回清除筛选以后怎么看 */
export function withoutFilters(view: ListView): ListView {
  return { ...view, picked: {} };
}

// ---------- 筛选和分组 ----------

/** 判断有没有选了的筛选 */
export function isFiltered({ picked }: ListView): boolean {
  return Object.values(picked).some((values) => values.length > 0);
}

/** 列出一个筛选的选项: 行里有的, 加上已经选了的; 固定的都列, 已结束的要勾了「显示已结束」 */
export function optionsOf<Row>(
  { key, choices, fixed = false, valueFrom }: ListField<Row>,
  rows: Row[],
  { picked, ended }: ListView,
): Choice[] {
  const present = new Set([...rows.map(valueFrom), ...(picked[key] ?? [])]);
  return choices.filter(
    (choice) => present.has(choice.value) || (fixed && (ended || !choice.ended)),
  );
}

/** 按选了的筛选留下行: 一个筛选里是或, 几个之间是且 */
export function filterRows<Row>(
  rows: Row[],
  { filters }: ListShape<Row>,
  { picked }: ListView,
): Row[] {
  return rows.filter((row) =>
    filters.every(({ key, valueFrom }) => {
      const values = picked[key] ?? [];
      return values.length === 0 || values.includes(valueFrom(row));
    }),
  );
}

/** 把行分成组, 空的组不列 */
export function groupRows<Row extends { id: string }>(
  rows: Row[],
  shape: ListShape<Row>,
  { by }: ListView,
): RowGroup<Row>[] {
  const { order, rankOf } = shape;
  const field = groupField(shape, by);
  const places = new Map(order.choices.map(({ value }, index) => [value, index]));
  const placeOf = (row: Row) => places.get(order.valueFrom(row)) ?? 0;
  const sorted = rows.toSorted(
    (a, b) =>
      placeOf(a) - placeOf(b) ||
      rankOf(a) - rankOf(b) ||
      Number(a.id.slice(1)) - Number(b.id.slice(1)),
  );
  return field.choices
    .map(({ value, label }) => ({
      value,
      label,
      rows: sorted.filter((row) => field.valueFrom(row) === value),
    }))
    .filter((group) => group.rows.length > 0);
}

/** 写出前两个编号, 其余写成 +N */
export function briefIds(ids: string[]): string {
  const shown = ids.slice(0, 2);
  return ids.length > 2 ? [...shown, `+${ids.length - 2}`].join(" ") : shown.join(" ");
}
