import { type BoxProps, type Key, render, Text, type TextProps } from "ink";
import type { PropsWithChildren, ReactElement } from "react";
import { Page, PageContent, PageFooter, PageHeader } from "./page.tsx";
import { Separator } from "./separator.tsx";

// Ink 看板: 打开看板, 和看板的头、内容、尾

/** 开一个看板, 等它结束 */
export function openBoard<T>(app: (done: (result: T) => void) => ReactElement): Promise<T> {
  return new Promise((resolve) => {
    const instance = render(
      app((result) => {
        instance.unmount();
        resolve(result);
      }),
      { exitOnCtrlC: false, alternateScreen: true },
    );
  });
}

/** 把 useInput 收到的键翻成看板认的键, 字键只认名单里的, 不认的返回 null */
export function readBoardKey<L extends string>(
  /** 按下的字符 */
  input: string,
  /** 方向键、回车、Esc、Ctrl 这些按没按 */
  key: Key,
  /** 这个看板认的字键, 空格写成 "space" */
  letters: readonly L[],
): "left" | "right" | "up" | "down" | "enter" | "esc" | L | null {
  if (key.leftArrow) return "left";
  if (key.rightArrow) return "right";
  if (key.upArrow) return "up";
  if (key.downArrow) return "down";
  if (key.return) return "enter";
  // openBoard 关了 exitOnCtrlC, Ctrl+C 要自己当 Esc
  if (key.escape || (key.ctrl && input === "c")) return "esc";
  if (key.ctrl || key.meta) return null;
  return letters.find((l) => (l === "space" ? input === " " : l === input)) ?? null;
}

export type BoardProps = PropsWithChildren<BoxProps> & {
  /** 终端的行数, 看板总和它一样高 */
  rows: number;
};

/** 画出看板的根容器 */
export function Board({ rows, ...props }: BoardProps) {
  // 占满整屏: Ink 进备用屏不把光标移回左上角, 帧矮了就从原来那一行往下画, 上面空出一片
  // 高度定死后, 超出终端的行 Ink 不画: 放不下时从最下面裁
  return <Page height={rows} {...props} />;
}

/** 画出看板的头, 底下一根实线 */
export function BoardHeader({ children, ...props }: PropsWithChildren<BoxProps>) {
  return (
    <PageHeader flexShrink={0} {...props}>
      {children}
      <BoardSeparator />
    </PageHeader>
  );
}

/** 画出看板的标题 */
export function BoardTitle(props: TextProps) {
  return <Text bold {...props} />;
}

/** 画出看板的状态 */
export function BoardStatus(props: TextProps) {
  return <Text bold color="cyan" {...props} />;
}

/** 画一根暗色实线, 右边空 4 格 */
export function BoardSeparator() {
  return <Separator variant="solid" />;
}

/** 画出看板的内容区, 至少留 1 行 */
export function BoardContent(props: PropsWithChildren<BoxProps>) {
  return <PageContent minHeight={1} {...props} />;
}

/** 画出看板的尾, 上面一根实线 */
export function BoardFooter({ children, ...props }: PropsWithChildren<BoxProps>) {
  return (
    <PageFooter flexShrink={0} {...props}>
      <BoardSeparator />
      {children}
    </PageFooter>
  );
}
