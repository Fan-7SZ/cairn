import { isDeepStrictEqual } from "node:util";
import { Box, type BoxProps, type DOMElement, measureElement, Text, useInput } from "ink";
import { type PropsWithChildren, useLayoutEffect, useReducer, useRef, useState } from "react";
import wrapAnsi from "wrap-ansi";
import { t } from "../../../../utils/i18n.ts";

// 滚动区

/** 描述内容里从第几行到第几行, 不含 end */
type Range = { start: number; end: number };

/** 算出这一帧的滚动偏移和上下提示上的数 */
export function scrollRange(
  total: number,
  rows: number,
  offset: number,
  cursor?: Range,
): { offset: number; above: number; below: number } {
  if (total <= rows) return { offset: 0, above: 0, below: 0 };
  // 放不下 ↑、1 行内容、↓ 时不画提示, 几行都给内容
  const hint = rows < 3 ? 0 : 1;
  const max = total - rows + hint;
  const clamp = (n: number) => Math.max(0, Math.min(n, max));
  /** 算出偏移是 n 时窗口里最后一行的下一行 */
  const bottom = (n: number) => {
    const end = n + rows - (n > 0 ? hint : 0);
    return end < total ? end - hint : end;
  };

  let next = clamp(offset);
  // 光标跑出窗口才挪; 从底边挪时按上下都有提示算, 光标比窗口高时顶边对齐它的第一行
  if (cursor !== undefined && (cursor.start < next || cursor.end > bottom(next))) {
    const down = cursor.end - (rows - 2 * hint);
    next = clamp(cursor.start < next ? cursor.start : Math.min(cursor.start, down));
  }
  if (hint === 0) return { offset: next, above: 0, below: 0 };
  return { offset: next, above: next, below: total - bottom(next) };
}

/** 反色的开头, ink-text-input 把光标画成反色的一个字 */
const INVERSE = "\u001b[7m";
const INVERSE_END = "\u001b[27m";

/** 拼出一段字里各个节点的内容 */
function textIn(node: DOMElement): string {
  return node.childNodes
    .map((child) => (child.nodeName === "#text" ? child.nodeValue : textIn(child)))
    .join("");
}

/** 找出一项里输入光标在第几行, 没开输入框时返回 undefined */
function caretRow(node: DOMElement): number | undefined {
  if (node.nodeName !== "ink-text") {
    for (const child of node.childNodes) {
      const row = child.nodeName === "#text" ? undefined : caretRow(child);
      if (row !== undefined) return row;
    }
    return undefined;
  }
  const { y, width } = measureElement(node);
  // 和 Ink 折行用同样的参数, 行数才对得上
  const lines = wrapAnsi(textIn(node), width, { trim: false, hard: true }).split("\n");
  // 光标折到下一行时, 上一行末尾会留一对空的反色码, 去掉它再找
  const drawn = lines.findIndex((line) =>
    line.replaceAll(INVERSE + INVERSE_END, "").includes(INVERSE),
  );
  // 光标停在换行符上时没有字可以反色, 只有空的反色码, 第一对在光标那一行
  const row = drawn === -1 ? lines.findIndex((line) => line.includes(INVERSE)) : drawn;
  return row === -1 ? undefined : y + row;
}

/** 画出一行暗色的滚动提示, 数是 0 时不画 */
function More({ arrow, n, indent }: { arrow: string; n: number; indent: number }) {
  if (n === 0) return null;
  return (
    <Box height={1} flexShrink={0} paddingLeft={indent}>
      <Text dimColor>{`${arrow} ${t("common.scroll.more", { count: n })}`}</Text>
    </Box>
  );
}

/** 描述要一直看得见的那一项, 和各项画在哪个 Box */
export type Follow = { value: string; items: Map<string, DOMElement> };

export type ViewportProps = PropsWithChildren<BoxProps> & {
  /** 跟着哪一项滚 */
  follow?: Follow;
  /** 上下提示缩进几格 */
  indent?: number;
  /** 收不收 ↑ ↓ */
  isActive?: boolean;
};

/** 画出滚动的视窗: 量高度、算偏移、裁剪, 加上下提示 */
export function Viewport({
  follow,
  indent = 0,
  isActive = false,
  minHeight,
  children,
  ...props
}: ViewportProps) {
  const view = useRef<DOMElement>(null);
  const content = useRef<DOMElement>(null);
  const [offset, setOffset] = useState(0);
  const [size, setSize] = useState({ rows: 0, total: 0, items: {} as Record<string, Range> });

  useInput(
    (_, key) => {
      if (key.upArrow) setOffset((old) => old - 1);
      if (key.downArrow) setOffset((old) => old + 1);
    },
    { isActive },
  );

  // ← → 只改输入框自己的状态, 视窗跟着重画一次才量得到光标那一行
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useInput(
    (_, key) => {
      if (key.leftArrow || key.rightArrow) redraw();
    },
    { isActive: follow !== undefined },
  );

  useLayoutEffect(() => {
    if (view.current === null || content.current === null) return;
    const { y, height: total } = measureElement(content.current);
    const items: Record<string, Range> = {};
    for (const [value, element] of follow?.items ?? []) {
      const item = measureElement(element);
      const caret = value === follow?.value ? caretRow(element) : undefined;
      items[value] =
        caret === undefined
          ? { start: item.y - y, end: item.y - y + item.height }
          : { start: caret - y, end: caret - y + 1 };
    }
    const { height: rows } = measureElement(view.current);
    const next = { rows, total, items };
    if (!isDeepStrictEqual(next, size)) setSize(next);
  });

  const shown = scrollRange(size.total, size.rows, offset, follow && size.items[follow.value]);
  if (shown.offset !== offset) setOffset(shown.offset);

  const scrolling = size.total > size.rows;
  // 滚动和不滚动是同一棵树, 只换属性和提示行: 树一变, 子节点就整棵重新挂载, 它们自己的状态会丢
  // 滚动时中间那层不设 minHeight, 也不写死 height: 自然高度留着全部内容, 终端变高时外层才撑得开、量得到新高度
  // 视窗写死至少 1 行: 窗口刚变矮的那一帧提示行还按旧高度画, 会把它挤成 0 行, 内容也量成 0 行
  // 内容 flexShrink 0: 放不下时由 overflow hidden 截, 不把某一行压没
  return (
    <Box ref={view} flexDirection="column" overflow="hidden" {...props}>
      <Box flexDirection="column" minHeight={scrolling ? undefined : minHeight}>
        <More arrow="↑" n={shown.above} indent={indent} />
        <Box flexDirection="column" overflow="hidden" contentOffsetY={shown.offset} minHeight={1}>
          <Box ref={content} flexDirection="column" flexShrink={0}>
            {children}
          </Box>
        </Box>
        <More arrow="↓" n={shown.below} indent={indent} />
      </Box>
    </Box>
  );
}

export type ScrollAreaProps = PropsWithChildren<BoxProps> & {
  /** 现在收不收 ↑ ↓ */
  isActive?: boolean;
};

/** 画出滚动区, 用 ↑ ↓ 滚 */
export function ScrollArea({ isActive = true, ...props }: ScrollAreaProps) {
  return <Viewport isActive={isActive} {...props} />;
}
