import { type Key, Text, useInput, useWindowSize } from "ink";
import { useEffect, useReducer } from "react";
import { CARD_TYPES, type CardType, cardTypeName } from "../../../domain/card.ts";
import type { BoxGroup, BoxRow } from "../../../services/box.ts";
import type { EpicHead } from "../../../services/epics.ts";
import type { CardRow } from "../../../store/db/cards.ts";
import type { Card } from "../../../store/schemas/card.ts";
import { currentLanguage, t } from "../../../utils/i18n.ts";
import { idSummary } from "../relations.ts";
import {
  Board,
  BoardContent,
  BoardFooter,
  BoardHeader,
  BoardStatus,
  BoardTitle,
  openBoard,
  readBoardKey,
} from "./shared/board.tsx";
import { Hint, Hints } from "./shared/hints.tsx";
import { Page, renderWidePage } from "./shared/page.tsx";
import { ScrollArea } from "./shared/scroll.tsx";
import {
  Section,
  SectionContent,
  SectionDescription,
  SectionHeader,
  SectionTitle,
} from "./shared/section.tsx";
import { SelectBar, SelectBarItem, SelectBarLabel } from "./shared/select.tsx";
import { Tab, TabItem, TabItemContent, TabsList } from "./shared/tab.tsx";
import {
  Table,
  TableBody,
  TableCell,
  TableColumn,
  TableColumns,
  TableRow,
} from "./shared/table.tsx";
import { Arrow, Id, Wrapped } from "./shared/units.tsx";

// 收件箱的 Ink 视图和 box triage 看板

/** 返回收件箱空的时候的提示 */
export function emptyBox(): string {
  return t("box.empty");
}

/** 画出一个分组里的卡片表格 */
function BoxTable({ rows }: { rows: BoxRow[] }) {
  return (
    <Table>
      <TableColumns>
        <TableColumn>{t("box.column.id")}</TableColumn>
        <TableColumn>{t("box.column.type")}</TableColumn>
        <TableColumn wrap={5}>{t("box.column.title")}</TableColumn>
        <TableColumn wrap={5}>{t("box.column.blockedBy")}</TableColumn>
        <TableColumn wrap={5}>{t("box.column.links")}</TableColumn>
      </TableColumns>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.id}>
            <TableCell>
              <Id>{row.id}</Id>
            </TableCell>
            <TableCell>
              {row.type === null ? "—" : cardTypeName(row.type, currentLanguage())}
            </TableCell>
            <TableCell>{row.title}</TableCell>
            <TableCell>{idSummary(row.blockers)}</TableCell>
            <TableCell>{idSummary(row.links)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

/** 画出一个分组段 */
function EpicSection({ epic, rows }: { epic: NonNullable<EpicHead>; rows: BoxRow[] }) {
  return (
    <Section gap={1}>
      <SectionHeader>
        <SectionTitle>
          <Arrow />
          {"  "}
          <Id bold>{epic.id}</Id> <Text bold>{epic.name}</Text>
        </SectionTitle>
        {epic.description != null && (
          <SectionDescription paddingLeft={3}>{epic.description}</SectionDescription>
        )}
      </SectionHeader>
      <SectionContent bars>
        <BoxTable rows={rows} />
      </SectionContent>
    </Section>
  );
}

/** 把收件箱画成字符串 */
export function renderBox(groups: BoxGroup[], columns: number | undefined): string {
  const shown = groups.filter((g) => g.rows.length > 0);
  if (shown.length === 0) {
    return emptyBox();
  }
  return renderWidePage(
    <Page>
      {shown.map(({ epic, rows }) =>
        epic === null ? (
          <Section key="">
            <SectionHeader divider />
            <SectionContent>
              <BoxTable rows={rows} />
            </SectionContent>
          </Section>
        ) : (
          <EpicSection key={epic.id} epic={epic} rows={rows} />
        ),
      )}
    </Page>,
    columns,
  );
}

// ---------- box triage 看板的状态和按键 ----------

/** 描述 box triage 看板里的一张候选卡 */
export type TriageCandidate = {
  readonly card: Card; // card.json
  readonly row: CardRow; // 库里的行
  readonly epic: { id: string; name: string } | null; // 所在分组
};

/** 列出选类型时的选项 */
export const TYPE_OPTIONS: readonly (CardType | "Dismiss")[] = [...CARD_TYPES, "Dismiss"];

/** 描述一张卡在看板里挑没挑、类型是什么 */
export type TriagePick = {
  id: string;
  /** 库里的类型 */
  saved: CardType | null;
  /** 看板里的类型 */
  type: CardType | null;
  picked: boolean;
};

/** 描述看板的状态 */
export type TriageState = {
  /** 当前卡的下标 */
  cursor: number;
  /** 选类型模式下停在哪个选项 */
  typeCursor: number | null;
  /** 每张卡的挑选 */
  picks: TriagePick[];
  /** 结束时挑中的卡和类型 */
  result?: { id: string; type: CardType }[];
};

/** 列出看板认的键 */
export type TriageKey = "left" | "right" | "up" | "down" | "space" | "enter" | "esc";

/** 返回打开看板时的状态 */
export function openTriage(candidates: TriageCandidate[]): TriageState {
  return {
    cursor: 0,
    typeCursor: null,
    picks: candidates.map(({ row }) => ({
      id: row.id,
      saved: row.type,
      type: row.type,
      picked: false,
    })),
  };
}

const step = (i: number, delta: number, n: number) => (i + delta + n) % n;

/** 换掉第 i 张卡的挑选 */
const withPick = (picks: TriagePick[], i: number, pick: Partial<TriagePick>) =>
  picks.map((p, j) => (j === i ? { ...p, ...pick } : p));

/** 算出按一个键之后的看板状态 */
export function pressTriageKey(
  state: TriageState,
  action: Exclude<TriageKey, "up" | "down">,
): TriageState {
  if (state.result !== undefined) return state;
  if (action === "esc") return { ...state, result: [] };
  const { cursor, typeCursor, picks } = state;
  if (typeCursor !== null) {
    switch (action) {
      case "left":
      case "right":
        return {
          ...state,
          typeCursor: step(typeCursor, action === "left" ? -1 : 1, TYPE_OPTIONS.length),
        };
      case "space":
      case "enter": {
        const option = TYPE_OPTIONS[typeCursor];
        return {
          ...state,
          typeCursor: null,
          picks:
            option === "Dismiss" ? picks : withPick(picks, cursor, { type: option, picked: true }),
        };
      }
    }
  }
  switch (action) {
    case "left":
    case "right":
      return { ...state, cursor: step(cursor, action === "left" ? -1 : 1, picks.length) };
    case "space": {
      const pick = picks[cursor];
      if (pick.saved !== null) {
        return { ...state, picks: withPick(picks, cursor, { picked: !pick.picked }) };
      }
      if (pick.picked) {
        return { ...state, picks: withPick(picks, cursor, { picked: false, type: null }) };
      }
      return { ...state, typeCursor: 0 };
    }
    case "enter":
      return {
        ...state,
        // 挑中的一定有类型 (所以 !== null 只是给 TS 收窄)
        result: picks.flatMap((p) =>
          p.picked && p.type !== null ? [{ id: p.id, type: p.type }] : [],
        ),
      };
  }
}

/** 把 useInput 收到的键翻成 TriageKey, 不认的返回 null */
export function readKey(input: string, key: Key): TriageKey | null {
  return readBoardKey(input, key, ["space"]);
}

/** 画出一张卡的内容 */
function TriageCard({ candidate, pick }: { candidate: TriageCandidate; pick: TriagePick }) {
  const { card, row, epic } = candidate;
  return (
    <>
      <Wrapped>
        <Text bold>{row.id}</Text> {card.title}{" "}
        {pick.type === null ? (
          <Text dimColor>—</Text>
        ) : (
          <Text inverse>{` ${cardTypeName(pick.type, currentLanguage())} `}</Text>
        )}
        {/* 空格只跟着 Accepted 出现: 没挑中时行尾多一格空格, 刚好占满一行时会折出一行空行 */}
        {pick.picked && (
          <>
            {" "}
            <Text backgroundColor="green">{` ${t("box.triage.accepted")} `}</Text>
          </>
        )}
      </Wrapped>
      {/* 编号只取蓝色不加粗; 不带分组描述 */}
      <Text>
        | {t("box.triage.epic")}:{" "}
        {epic === null ? (
          <Text dimColor>{t("box.triage.unset")}</Text>
        ) : (
          <Text>
            <Id>{epic.id}</Id> {epic.name}
          </Text>
        )}
      </Text>
      <Wrapped>
        | {t("box.triage.description")}:{" "}
        {card.description ?? <Text dimColor>{t("box.triage.unset")}</Text>}
      </Wrapped>
    </>
  );
}

/** 按给的状态和终端高度画出看板的一帧 */
export function TriageBoardView({
  state,
  candidates,
  rows,
}: {
  state: TriageState;
  candidates: TriageCandidate[];
  rows: number;
}) {
  const picked = state.picks.filter((p) => p.picked).length;
  return (
    <Board rows={rows}>
      <BoardHeader>
        <BoardTitle>{t("box.triage.title")}</BoardTitle>
        <BoardStatus>{t("box.triage.selected", { picked, total: candidates.length })}</BoardStatus>
      </BoardHeader>
      {/* tab 条、内容、尾排在同一层: 尾放不下时只有内容让, 让到 1 行为止 */}
      <Tab value={candidates[state.cursor].row.id}>
        <TabsList flexShrink={0}>
          {candidates.map(({ row }) => (
            <TabItem key={row.id} value={row.id}>
              {row.id}
            </TabItem>
          ))}
        </TabsList>
        <BoardContent>
          {candidates.map((candidate, i) => (
            <TabItemContent key={candidate.row.id} value={candidate.row.id}>
              <ScrollArea isActive={state.typeCursor === null}>
                <TriageCard candidate={candidate} pick={state.picks[i]} />
              </ScrollArea>
            </TabItemContent>
          ))}
        </BoardContent>
        <BoardFooter>
          {state.typeCursor === null ? (
            <Hints>
              <Hint>{t("box.triage.hint.switch")}</Hint>
              <Hint>{t("box.triage.hint.scroll")}</Hint>
              <Hint>{t("box.triage.hint.pick")}</Hint>
              <Hint>{t("box.triage.hint.done")}</Hint>
              <Hint>{t("box.triage.hint.quit")}</Hint>
            </Hints>
          ) : (
            <>
              <SelectBar value={TYPE_OPTIONS[state.typeCursor]} gap={1}>
                <SelectBarLabel>{t("box.triage.selectType")}</SelectBarLabel>
                {TYPE_OPTIONS.map((option) =>
                  option === "Dismiss" ? (
                    <SelectBarItem key={option} value={option} danger>
                      {t("box.triage.dismiss")}
                    </SelectBarItem>
                  ) : (
                    <SelectBarItem key={option} value={option}>
                      {cardTypeName(option, currentLanguage())}
                    </SelectBarItem>
                  ),
                )}
              </SelectBar>
              <Hints>
                <Hint>{t("box.triage.hint.choose")}</Hint>
                <Hint>{t("box.triage.hint.confirm")}</Hint>
                <Hint>{t("box.triage.hint.quit")}</Hint>
              </Hints>
            </>
          )}
        </BoardFooter>
      </Tab>
    </Board>
  );
}

/** 收键、存状态, 跟着终端宽高重画看板 */
export function TriageApp({
  candidates,
  onDone,
}: {
  candidates: TriageCandidate[];
  onDone: (result: { id: string; type: CardType }[]) => void;
}) {
  const [state, press] = useReducer(pressTriageKey, candidates, openTriage);
  const { rows } = useWindowSize();
  useInput((input, key) => {
    const next = readKey(input, key);
    switch (next) {
      case null:
        return;
      case "up":
      case "down":
        // 由滚动区自己收
        return;
      default:
        press(next);
    }
  });
  useEffect(() => {
    if (state.result !== undefined) onDone(state.result);
  }, [state.result, onDone]);
  return <TriageBoardView state={state} candidates={candidates} rows={rows} />;
}

/** 开 box triage 看板, 返回挑中的卡和类型 */
export function askTriage(
  candidates: TriageCandidate[],
): Promise<{ id: string; type: CardType }[]> {
  return openBoard((done) => <TriageApp candidates={candidates} onDone={done} />);
}
