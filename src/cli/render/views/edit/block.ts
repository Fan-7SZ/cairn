import { type Key, useInput } from "ink";
import { createContext, use } from "react";
import { readBoardKey } from "../shared/board.tsx";
import type { EditData } from "./model.ts";

// 字段块和看板之间的约定: 看板交给块的东西, 块收键、交出没处理的键

/** 列出块和看板认的键 */
export type BlockKey =
  | "up"
  | "down"
  | "shift-up"
  | "shift-down"
  | "left"
  | "right"
  | "enter"
  | "esc"
  | "d"
  | "e"
  | "t"
  | "r"
  | "R"
  | "s";

/** 描述在块之间走的方向 */
export type Direction = "up" | "down";

/** 描述 footer 里要问的事 */
export type Ask = { kind: "reset"; key: string } | { kind: "resetAll" | "save" | "discard" };

/** 描述块按一个键的结果 */
export type Pressed<S, V> = {
  state: S;
  /** 要写回看板的新值, 不写回时没有 */
  write?: { value: V };
  /** 要离开这一块时往哪边走 */
  leave?: Direction;
  /** 块用上了这个键 */
  handled: boolean;
};

/** 描述开着的输入框 */
export type OpenInput = {
  /** 改内容、描述还是 tag */
  target: "value" | "description" | "tag";
  /** 框里的字 */
  value: string;
  /** 回车时有没有没通过校验 */
  error: boolean;
};

/** 拼出一项在 SelectGroup 里的 value: 字段名, 是列表里的项时再加第几项 */
export function itemValue(key: string, index: number | null): string {
  return index === null ? key : `${key} ${index}`;
}

/** 从 value 拆出字段名和第几项 */
export function parseValue(value: string): { key: string; index: number | null } {
  const [key, index] = value.split(" ");
  return { key, index: index === undefined ? null : Number(index) };
}

/** 描述看板交给块的东西 */
export type Board = {
  /** 光标所在的块 */
  current: string;
  /** 看板在问确认或已经结束, 块不收键 */
  confirming: boolean;
  /** 把块没处理的 Esc、r、R、s 交给看板 */
  ask: (ask: Ask) => void;
  /** 把新值放回整份数据校验, 只看这个字段的报错 */
  check: (key: string, value: EditData[string]) => boolean;
  /** 走进上一块或下一块, 落在挨着的那一头 */
  leave: (direction: Direction) => void;
  /** 跳到上一块或下一块上次停的地方 */
  jump: (direction: Direction) => void;
};

export const BoardContext = createContext<Board | null>(null);

/** 取看板交给块的东西 */
export function useBoard(): Board {
  const board = use(BoardContext);
  if (board === null) throw new Error("edit block outside the edit board");
  return board;
}

/** 把 useInput 收到的键翻成认的键, 不认的返回 null */
export function readKey(input: string, key: Key): BlockKey | null {
  // Shift+↑ ↓ 只有 edit 认, 所以不在 readBoardKey 里
  if (key.shift && key.upArrow) return "shift-up";
  if (key.shift && key.downArrow) return "shift-down";
  return readBoardKey(input, key, ["d", "e", "t", "r", "R", "s"]);
}

/** 让光标所在的块收键, 没处理的键交给看板 */
export function useBlockInput(key: string, onKey: (key: BlockKey) => boolean): void {
  const board = useBoard();

  useInput(
    (text, pressed) => {
      if (pressed.tab) return board.jump(pressed.shift ? "up" : "down");
      const read = readKey(text, pressed);
      if (read === null || onKey(read)) return;
      switch (read) {
        case "esc":
          return board.ask({ kind: "discard" });
        case "r":
          return board.ask({ kind: "reset", key });
        case "R":
          return board.ask({ kind: "resetAll" });
        case "s":
          return board.ask({ kind: "save" });
      }
    },
    { isActive: board.current === key && !board.confirming },
  );
}
