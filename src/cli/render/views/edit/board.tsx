import {
  Box,
  type DOMElement,
  measureElement,
  Text,
  useFocusManager,
  useInput,
  useWindowSize,
} from "ink";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { z } from "zod";
import { t } from "../../../../utils/i18n.ts";
import {
  Board,
  BoardContent,
  BoardFooter,
  BoardHeader,
  BoardStatus,
  BoardTitle,
  openBoard,
} from "../shared/board.tsx";
import { Hint, Hints } from "../shared/hints.tsx";
import { SelectBar, SelectBarItem, SelectBarLabel } from "../shared/select.tsx";
import { SelectGroup } from "../shared/select-group.tsx";
import {
  type Ask,
  BoardContext,
  type Board as BoardHandle,
  type Direction,
  itemValue,
  type OpenInput,
  parseValue,
  readKey,
} from "./block.ts";
import { indexIn, ListBlock, hints as listHints } from "./list-block.tsx";
import {
  changedKeys,
  changesQuestion,
  type EditData,
  type EditView,
  type EditViewInfo,
  editResult,
} from "./model.ts";
import { TextBlock, hints as textHints } from "./text-block.tsx";

// 编辑看板: 页头、字段块、页尾的说明和确认, 光标在块之间怎么走

/** 限定字段名和值之间至少空几格 */
const NAME_GAP = 4;

/** 返回问确认时的按键提示 */
function confirmHints(): string[] {
  return [t("common.edit.hint.choose"), t("common.edit.hint.confirm"), t("common.edit.hint.back")];
}

/** 列出确认条的选项 */
const CONFIRM_OPTIONS = ["Yes", "No"] as const;

/** 描述 footer 里正在问的事和选中的按钮 */
type Asking = {
  ask: Ask;
  /** 选中的按钮, 0 是 Yes, 1 是 No */
  choice: number;
};

/** 按要问的事返回确认条的问句 */
function question(ask: Ask, count: number): string {
  switch (ask.kind) {
    case "reset":
      return t("common.edit.question.reset", { field: ask.key });
    case "resetAll":
      return t("common.edit.question.resetAll");
    case "save":
      return changesQuestion("Save", count);
    case "discard":
      return changesQuestion("Discard", count);
  }
}

/** 拼出看板的标题 */
function title(noun: EditView["noun"], id: string): string {
  switch (noun) {
    case "Card":
      return t("common.edit.title.card", { id });
    case "Task":
      return t("common.edit.title.task", { id });
    case "Version":
      return t("common.edit.title.version", { id });
    case "Project":
      return t("common.edit.title.project", { id });
  }
}

/** 返回列表字段的各项, 没有值时是空的 */
const listOf = (value: EditData[string]) => (Array.isArray(value) ? value : []);

export type EditAppProps = {
  target: { id: string; schema: z.ZodObject; data: EditData };
  viewInfo: EditView;
  onDone: (result: EditData | null) => void;
};

/** 开编辑看板: 收确认的键, 管数据和光标, 跟着终端宽高重画 */
export function EditApp({ target, viewInfo, onDone }: EditAppProps) {
  const keys = Object.keys(viewInfo.fields);
  const [data, setData] = useState(target.data);
  const [asking, setAsking] = useState<Asking | null>(null);
  // 结束时的结果, 不保存退出时是 null
  const [result, setResult] = useState<EditData | null>();
  const { activeId, focus } = useFocusManager();
  // 光标在哪一块、第几项; 刚打开、还没有焦点时按第一块算
  const { key: current, index } = parseValue(activeId ?? keys[0]);
  // 离开各块时光标停在第几项, Tab 回来时用
  const [stops, setStops] = useState<Record<string, number | null>>({});
  // 开着的输入框, 只会开在光标那一项
  const [input, setInput] = useState<OpenInput | null>(null);
  const content = useRef<DOMElement>(null);
  // 打开时内容区的行数
  const [opened, setOpened] = useState(0);
  const { rows } = useWindowSize();
  const changed = changedKeys(keys, target.data, data);

  useLayoutEffect(() => {
    if (content.current !== null) setOpened(measureElement(content.current).height);
  }, []);

  useEffect(() => {
    if (result !== undefined) onDone(result);
  }, [result, onDone]);

  /** 返回上一块或下一块的字段名, 到头绕回 */
  const neighbor = (direction: Direction) => {
    const to = keys.indexOf(current) + (direction === "down" ? 1 : -1);
    return keys[(to + keys.length) % keys.length];
  };
  /** 把光标挪到另一块, 开着的输入框不写回 */
  const move = (key: string, to: number | null) => {
    setStops((old) => ({ ...old, [current]: index }));
    setInput(null);
    focus(itemValue(key, to));
  };
  /** 换成重置后的数据, 光标那一项没了就落在 + add */
  const reset = (next: EditData) => {
    setData(next);
    focus(itemValue(current, indexIn(index, listOf(next[current]))));
    setAsking(null);
  };

  const board: BoardHandle = {
    current,
    confirming: asking !== null || result !== undefined,
    ask(ask) {
      switch (ask.kind) {
        case "discard":
          return changed.length === 0 ? setResult(null) : setAsking({ ask, choice: 1 });
        case "reset":
          return changed.includes(ask.key) ? setAsking({ ask, choice: 1 }) : undefined;
        case "resetAll":
          return changed.length > 0 ? setAsking({ ask, choice: 1 }) : undefined;
        case "save":
          return changed.length > 0 ? setAsking({ ask, choice: 0 }) : undefined;
      }
    },
    check(key, value) {
      // 只认这个字段的报错: 整份数据在别的字段上不过时不挡这一块
      const parsed = target.schema.safeParse({ ...data, [key]: value });
      return parsed.success || !parsed.error.issues.some((issue) => issue.path[0] === key);
    },
    leave(direction) {
      // 从上面走进列表落在标题行, 从下面走进落在 + add
      const key = neighbor(direction);
      const fromBelow = direction === "up" && viewInfo.fields[key].kind !== "text";
      move(key, fromBelow ? listOf(data[key]).length : null);
    },
    jump(direction) {
      const key = neighbor(direction);
      move(key, indexIn(stops[key] ?? null, listOf(data[key])));
    },
  };

  useInput((text, key) => {
    if (asking === null || result !== undefined) return;
    switch (readKey(text, key)) {
      case "left":
      case "right":
        return setAsking({ ...asking, choice: 1 - asking.choice });
      case "esc":
        return setAsking(null);
      case "enter":
        if (asking.choice === 1) return setAsking(null);
        switch (asking.ask.kind) {
          case "reset":
            return reset({ ...data, [asking.ask.key]: target.data[asking.ask.key] });
          case "resetAll":
            return reset(target.data);
          case "save":
            return setResult(editResult(keys, data));
          case "discard":
            return setResult(null);
        }
    }
  });

  const nameWidth = Math.max(...keys.map((key) => key.length)) + NAME_GAP;
  /** 按配置的种类画出一块 */
  const block = (key: string) => {
    const value = data[key];
    const onChange = (next: EditData[string]) => setData((old) => ({ ...old, [key]: next }));
    const { kind } = viewInfo.fields[key];
    switch (kind) {
      case "text":
        return (
          <TextBlock
            key={key}
            name={key}
            value={typeof value === "string" ? value : undefined}
            changed={changed.includes(key)}
            nameWidth={nameWidth}
            state={{ input }}
            onState={(next) => setInput(next.input && { target: "value", ...next.input })}
            onChange={onChange}
          />
        );
      case "list":
      case "materials":
        return (
          <ListBlock
            key={key}
            name={key}
            kind={kind}
            items={listOf(value)}
            changed={changed.includes(key)}
            state={{ index: key === current ? index : null, input }}
            onState={(next) => {
              focus(itemValue(key, next.index));
              setInput(next.input);
            }}
            onChange={onChange}
          />
        );
    }
  };

  // 浏览时按光标所在行给提示, 后面跟看板自己的键, 没改动时 save 置灰; 编辑和确认时各用固定的一组
  const blockHints =
    viewInfo.fields[current].kind === "text"
      ? textHints({ input })
      : listHints({ index, input }, listOf(data[current]));
  const hints = asking !== null ? confirmHints() : blockHints;
  const boardKeys = asking === null && input === null;
  return (
    <BoardContext value={board}>
      <Board rows={rows}>
        <BoardHeader>
          <BoardTitle>{title(viewInfo.noun, target.id)}</BoardTitle>
          <BoardStatus>{t("common.edit.changed", { count: changed.length })}</BoardStatus>
        </BoardHeader>
        <BoardContent>
          <SelectGroup defaultValue={keys[0]} minHeight={opened}>
            <Box ref={content} flexDirection="column" gap={1}>
              {keys.map((key) => block(key))}
            </Box>
          </SelectGroup>
        </BoardContent>
        <BoardFooter>
          {/* 确认时显示问题和 Yes/No, 浏览和编辑时显示光标所在字段的说明 */}
          {asking !== null ? (
            <SelectBar value={CONFIRM_OPTIONS[asking.choice]}>
              <SelectBarLabel>{question(asking.ask, changed.length)}</SelectBarLabel>
              <SelectBarItem value="Yes">{t("common.yes")}</SelectBarItem>
              <SelectBarItem value="No">{t("common.no")}</SelectBarItem>
            </SelectBar>
          ) : (
            <Text>{viewInfo.fields[current].guide}</Text>
          )}
          <Hints>
            {hints.map((hint) => (
              <Hint key={hint}>{hint}</Hint>
            ))}
            {boardKeys && (
              <>
                <Hint>{t("common.edit.hint.resetAll")}</Hint>
                <Hint disabled={changed.length === 0}>{t("common.edit.hint.save")}</Hint>
                <Hint>{t("common.edit.hint.quit")}</Hint>
              </>
            )}
          </Hints>
        </BoardFooter>
      </Board>
    </BoardContext>
  );
}

/** 开编辑看板改一个对象的全部字段, 没保存返回 null */
export function askEdit<T extends EditData>(
  target: { id: string; schema: z.ZodObject; data: T },
  viewInfo: EditViewInfo<T>,
): Promise<T | null> {
  return openBoard<T | null>((done) => (
    <EditApp target={target} viewInfo={viewInfo} onDone={(result) => done(result as T | null)} />
  ));
}
