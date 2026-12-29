import { Box, type Key, Text, useFocusManager, useInput, useWindowSize } from "ink";
import { useEffect, useReducer } from "react";
import { languageName } from "../../../domain/language.ts";
import {
  COMMAND_GROUPS,
  CONFIGURABLE_COMMANDS,
  type ConfigurableCommand,
  type Level,
  type Levels,
  levelsOf,
  type Overrides,
  resetChanges,
  setChange,
  shownLevels,
} from "../../../domain/permissions.ts";
import { PLATFORM_CHOICES, type PlatformChoice } from "../../../domain/platform.ts";
import {
  type Config,
  LANGUAGE_SETTINGS,
  type LanguageSetting,
  type Languages,
  type Settings,
  type SettingsChanges,
} from "../../../services/config.ts";
import { type Language, t } from "../../../utils/i18n.ts";
import { languageSettingName, platformValue, renderChanges } from "../config.ts";
import {
  Board,
  BoardContent,
  BoardFooter,
  BoardHeader,
  BoardSeparator,
  BoardStatus,
  BoardTitle,
  openBoard,
  readBoardKey,
} from "./shared/board.tsx";
import { Hint, Hints } from "./shared/hints.tsx";
import { List, ListItem, ListItemContent, ListItemTitle } from "./shared/list.tsx";
import { Page, renderPage } from "./shared/page.tsx";
import { Section, SectionContent, SectionHeader, SectionTitle } from "./shared/section.tsx";
import { SelectBar, SelectBarItem, SelectBarLabel } from "./shared/select.tsx";
import {
  SelectGroup,
  SelectItem,
  SelectItemIndicator,
  SelectItemText,
  useSelectItem,
} from "./shared/select-group.tsx";
import { Tab, TabItem, TabItemContent, TabsList } from "./shared/tab.tsx";
import { Table, TableBody, TableCell, TableRow } from "./shared/table.tsx";
import { Arrow, Wrapped } from "./shared/units.tsx";

// cairn config 的 Ink 视图和看板

/** 画出 config ls 的一组 */
function ConfigSection({
  name,
  commands,
  levels,
}: {
  name: string;
  commands: readonly string[];
  levels: Levels;
}) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>
          <Arrow />
          {"  "}
          <Text bold>{name}</Text>
        </SectionTitle>
      </SectionHeader>
      {/* 组头下面那一行只有竖线: 竖线连 padding 一起画 */}
      <SectionContent bars paddingTop={1}>
        <Table>
          <TableBody>
            {commands.map((command) => (
              <TableRow key={command}>
                <TableCell>{command}</TableCell>
                <TableCell>{levels[command as keyof Levels]}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </SectionContent>
    </Section>
  );
}

/** 把 config ls 的输出画成字符串 */
export function renderConfigList(config: Config, columns: number | undefined): string {
  return renderPage(
    <Page>
      {COMMAND_GROUPS.map((group) => (
        <ConfigSection
          key={group.name}
          name={group.name}
          commands={group.commands}
          levels={config.current}
        />
      ))}
      <Wrapped>{config.file}</Wrapped>
    </Page>,
    columns,
  );
}

// ---------- 看板的状态和按键 ----------

/** 描述看板的状态 */
export type ConfigBoard = {
  /** 打开看板时的档位 */
  saved: Levels;
  /** 和打开时不同的档位 */
  changes: Overrides;
  /** 打开看板时的平台, 没选过是 null */
  platform: PlatformChoice | null;
  /** 和打开时不同的平台 */
  platformChange?: PlatformChoice;
  /** 打开看板时的两项语言 */
  languages: Languages;
  /** 和打开时不同的语言 */
  languageChanges: Partial<Languages>;
  /** 当前组 (tab); 命令的几组之后是 general 组 */
  group: number;
};

/** general 组排在命令的几组之后 */
const GENERAL_GROUP = COMMAND_GROUPS.length;

/** 看板一共几组 */
const GROUP_COUNT = COMMAND_GROUPS.length + 1;

/** 列出看板认的键; 空格由当前那一行收, 交来的是切换哪条命令、平台还是哪项语言 */
export type BoardKey =
  | "left"
  | "right"
  | "enter"
  | "r"
  | { command: ConfigurableCommand }
  | { setting: "platform" | LanguageSetting };

const step = (i: number, delta: number, n: number) => (i + delta + n) % n;

/** 返回看板上显示的平台: 打开时的值盖上改动 */
function shownPlatform(board: ConfigBoard): PlatformChoice | null {
  return board.platformChange ?? board.platform;
}

/** 切换平台, 切回打开时的值就不算改动 */
function switchPlatform(board: ConfigBoard): PlatformChoice | undefined {
  const shown = shownPlatform(board);
  const next =
    shown === null
      ? PLATFORM_CHOICES[0]
      : PLATFORM_CHOICES[step(PLATFORM_CHOICES.indexOf(shown), 1, PLATFORM_CHOICES.length)];
  return next === board.platform ? undefined : next;
}

/** 返回切换后的语言 */
function otherLanguage(language: Language): Language {
  switch (language) {
    case "en":
      return "zh-CN";
    case "zh-CN":
      return "en";
  }
}

/** 返回看板上显示的两项语言: 打开时的值盖上改动 */
function shownLanguages(board: ConfigBoard): Languages {
  return { ...board.languages, ...board.languageChanges };
}

/** 切换一项语言, 切回打开时的值就不算改动 */
function switchLanguage(board: ConfigBoard, setting: LanguageSetting): Partial<Languages> {
  const next = otherLanguage(shownLanguages(board)[setting]);
  const { [setting]: _, ...rest } = board.languageChanges;
  return next === board.languages[setting] ? rest : { ...rest, [setting]: next };
}

/** 算出看板按一个键之后的状态 */
export function pressKey(
  board: ConfigBoard,
  key: BoardKey,
): { board: ConfigBoard; submit: boolean } {
  if (typeof key === "object") {
    if ("setting" in key) {
      if (key.setting === "platform") {
        return { board: { ...board, platformChange: switchPlatform(board) }, submit: false };
      }
      const languageChanges = switchLanguage(board, key.setting);
      return { board: { ...board, languageChanges }, submit: false };
    }
    const level = shownLevels(board.saved, board.changes)[key.command];
    const levels = levelsOf(key.command);
    const next = levels[step(levels.indexOf(level), 1, levels.length)];
    const changes = setChange(board.saved, board.changes, key.command, next);
    return { board: { ...board, changes }, submit: false };
  }
  switch (key) {
    case "left":
    case "right":
      return {
        board: { ...board, group: step(board.group, key === "left" ? -1 : 1, GROUP_COUNT) },
        submit: false,
      };
    case "r":
      // 只恢复档位, 平台和两项语言不动
      return { board: { ...board, changes: resetChanges(board.saved) }, submit: false };
    case "enter":
      return { board, submit: true };
  }
}

/** 列出 Apply 选择条的选项 */
const APPLY_OPTIONS = ["Yes", "No"] as const;

/** 列出 Apply 选择条认的键 */
export type ApplyKey = "left" | "right" | "enter" | "esc";

/** 算出 Apply 选择条按一个键之后停在哪项、选没选完 */
export function pressApplyKey(
  choice: number,
  key: ApplyKey,
): { choice: number; answer: boolean | null } {
  switch (key) {
    case "left":
    case "right":
      return {
        choice: step(choice, key === "left" ? -1 : 1, APPLY_OPTIONS.length),
        answer: null,
      };
    case "enter":
      return { choice, answer: choice === 0 };
    case "esc":
      return { choice, answer: false };
  }
}

/** 列出看板收的键 */
export type InputKey = BoardKey | "esc";

/** 把 useInput 收到的键翻成认的键, 不认的返回 null */
export function readKey(input: string, key: Key) {
  return readBoardKey(input, key, ["space", "r"]);
}

/** 描述整个看板的状态 */
export type ConfigState = {
  board: ConfigBoard;
  /** Apply 模式时选择条停在哪项 */
  apply: number | null;
  /** 结束时的结果 */
  result?: SettingsChanges | null;
};

/** 返回打开看板时的状态 */
export function openConfig(settings: Settings): ConfigState {
  return {
    board: {
      saved: settings.levels,
      changes: {},
      platform: settings.platform,
      languages: settings.languages,
      languageChanges: {},
      group: 0,
    },
    apply: null,
  };
}

/** 返回看板里改了的设置 */
function boardChanges(board: ConfigBoard): SettingsChanges {
  return {
    levels: board.changes,
    languages: board.languageChanges,
    platform: board.platformChange,
  };
}

/** 数出看板里改了几项 */
function changeCount(board: ConfigBoard): number {
  return (
    Object.keys(board.changes).length +
    (board.platformChange === undefined ? 0 : 1) +
    Object.keys(board.languageChanges).length
  );
}

/** 算出按一个键之后的整个状态 */
export function pressConfigKey(state: ConfigState, key: InputKey): ConfigState {
  if (state.result !== undefined) return state;
  if (state.apply === null) {
    if (key === "esc") return { ...state, result: null };
    const { board, submit } = pressKey(state.board, key);
    if (!submit) return { ...state, board };
    return changeCount(board) === 0 ? { ...state, result: null } : { ...state, apply: 0 };
  }
  if (key !== "left" && key !== "right" && key !== "enter" && key !== "esc") return state;
  const { choice, answer } = pressApplyKey(state.apply, key);
  if (answer === null) return { ...state, apply: choice };
  return { ...state, apply: choice, result: answer ? boardChanges(state.board) : null };
}

/** 限定命令名和档位之间至少空几格 */
const GAP = 2;

/** 命令名那一列的宽度 */
const BOARD_NAME_WIDTH = Math.max(...CONFIGURABLE_COMMANDS.map((c) => c.length)) + GAP;

/** 列出三档说明 */
function tierLines(): string[] {
  return [t("config.board.tier.allow"), t("config.board.tier.ask"), t("config.board.tier.deny")];
}

/** 列出平台和两项语言各管什么的说明 */
function generalNotes(): string[] {
  return [
    t("config.board.generalNote.platform"),
    t("config.board.generalNote.project"),
    t("config.board.generalNote.output"),
  ];
}

/** 画出标题区的几行说明, 占满整宽 */
function Notes({ lines }: { lines: string[] }) {
  return (
    <Box flexDirection="column" width="100%" flexShrink={0}>
      {/* 窄终端里说明会折行, 续行开头的空格要去掉 */}
      {lines.map((line) => (
        <Wrapped key={line}>{line}</Wrapped>
      ))}
    </Box>
  );
}

/** 列出内容区每个档位的颜色 */
const LEVEL_COLORS: Record<Level, string> = { allow: "green", ask: "yellow", deny: "red" };

/** 限定命令列表至少占几行 */
const MIN_ROWS = Math.max(...COMMAND_GROUPS.map((g) => g.commands.length));

/** 让一行是当前项时收空格 */
function useSpace(onSpace: () => void) {
  useInput(
    (input, key) => {
      if (readKey(input, key) === "space") onSpace();
    },
    { isActive: useSelectItem() },
  );
}

/** 画出看板里的一行命令, 收切换档位的空格 */
function CommandRow({
  command,
  level,
  onSpace,
}: {
  command: string;
  level: Level;
  onSpace: () => void;
}) {
  useSpace(onSpace);
  return (
    <>
      <SelectItemIndicator />
      <Box width={BOARD_NAME_WIDTH} flexShrink={0}>
        <SelectItemText>{command}</SelectItemText>
      </Box>
      <SelectItemText color={LEVEL_COLORS[level]}>{level}</SelectItemText>
    </>
  );
}

/** 画出 general 组里平台那一行, 收切换平台的空格 */
function PlatformRow({
  platform,
  onSpace,
}: {
  platform: PlatformChoice | null;
  onSpace: () => void;
}) {
  useSpace(onSpace);
  return (
    <>
      <SelectItemIndicator />
      <Box width={BOARD_NAME_WIDTH} flexShrink={0}>
        <SelectItemText>{t("config.platform")}</SelectItemText>
      </Box>
      <SelectItemText dimColor={platform === null}>{platformValue(platform)}</SelectItemText>
    </>
  );
}

/** 画出 general 组里的一项语言, 收切换语言的空格 */
function LanguageRow({
  setting,
  language,
  onSpace,
}: {
  setting: LanguageSetting;
  language: Language;
  onSpace: () => void;
}) {
  useSpace(onSpace);
  return (
    <>
      <SelectItemIndicator />
      <Box width={BOARD_NAME_WIDTH} flexShrink={0}>
        <SelectItemText>{languageSettingName(setting)}</SelectItemText>
      </Box>
      {/* 语言名和后面的字是同一段: 放不下时从后面折, 不会一起变窄 */}
      <Wrapped>
        <SelectItemText>{languageName(language)}</SelectItemText>
        {setting === "output" && <Text dimColor>{`  ${t("config.board.global")}`}</Text>}
      </Wrapped>
    </>
  );
}

/** 按给的状态和终端高度画出看板的一帧 */
export function ConfigBoardView({
  state,
  rows,
  press,
}: {
  state: ConfigState;
  rows: number;
  press: (key: InputKey) => void;
}) {
  const { board, apply } = state;
  const levels = shownLevels(board.saved, board.changes);
  const languages = shownLanguages(board);
  const count = changeCount(board);
  const inGeneral = board.group === GENERAL_GROUP;
  return (
    <Board rows={rows}>
      <BoardHeader>
        <BoardTitle>{t("config.board.title")}</BoardTitle>
        <BoardStatus>{t("config.board.changed", { count })}</BoardStatus>
        <BoardSeparator />
        {/* 另一份说明排在右边、裁掉不画: 标题区按高的那份算, 切组时 footer 不跳 */}
        <Box overflowX="hidden">
          <Notes lines={inGeneral ? generalNotes() : tierLines()} />
          <Notes lines={inGeneral ? tierLines() : generalNotes()} />
        </Box>
      </BoardHeader>
      {/* tab 条、内容、尾排在同一层: 尾放不下时只有内容让, 让到 1 行为止 */}
      <Tab value={inGeneral ? "general" : COMMAND_GROUPS[board.group].name}>
        {apply === null && (
          <TabsList flexShrink={0}>
            {COMMAND_GROUPS.map((group) => (
              <TabItem key={group.name} value={group.name}>
                {group.name}
              </TabItem>
            ))}
            <TabItem value="general">{t("config.board.generalTab")}</TabItem>
          </TabsList>
        )}
        <BoardContent>
          {apply === null ? (
            <>
              {COMMAND_GROUPS.map((group) => (
                <TabItemContent key={group.name} value={group.name}>
                  <SelectGroup defaultValue={group.commands[0]} minHeight={MIN_ROWS}>
                    {group.commands.map((command) => (
                      <SelectItem key={command} value={command}>
                        <CommandRow
                          command={command}
                          level={levels[command]}
                          onSpace={() => press({ command })}
                        />
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </TabItemContent>
              ))}
              <TabItemContent value="general">
                <SelectGroup defaultValue="platform" minHeight={MIN_ROWS}>
                  <SelectItem value="platform">
                    <PlatformRow
                      platform={shownPlatform(board)}
                      onSpace={() => press({ setting: "platform" })}
                    />
                  </SelectItem>
                  {LANGUAGE_SETTINGS.map((setting) => (
                    <SelectItem key={setting} value={setting}>
                      <LanguageRow
                        setting={setting}
                        language={languages[setting]}
                        onSpace={() => press({ setting })}
                      />
                    </SelectItem>
                  ))}
                </SelectGroup>
              </TabItemContent>
            </>
          ) : (
            <List>
              {renderChanges(
                { levels: board.saved, languages: board.languages, platform: board.platform },
                boardChanges(board),
              ).map((line) => (
                <ListItem key={line}>
                  <ListItemContent>
                    <ListItemTitle>{line}</ListItemTitle>
                  </ListItemContent>
                </ListItem>
              ))}
            </List>
          )}
        </BoardContent>
        <BoardFooter>
          {apply === null ? (
            <Hints>
              <Hint>{t("config.board.hint.switchGroup")}</Hint>
              <Hint>{t("config.board.hint.select")}</Hint>
              <Hint>
                {inGeneral
                  ? t("config.board.hint.switchOption")
                  : t("config.board.hint.switchLevel")}
              </Hint>
              <Hint>{t("config.board.hint.resetAll")}</Hint>
              <Hint>{t("config.board.hint.done")}</Hint>
              <Hint>{t("config.board.hint.quit")}</Hint>
            </Hints>
          ) : (
            <>
              <SelectBar value={APPLY_OPTIONS[apply]}>
                <SelectBarLabel>{t("config.board.apply", { count })}</SelectBarLabel>
                <SelectBarItem value="Yes">{t("common.yes")}</SelectBarItem>
                <SelectBarItem value="No">{t("common.no")}</SelectBarItem>
              </SelectBar>
              <Hints>
                <Hint>{t("config.board.hint.choose")}</Hint>
                <Hint>{t("config.board.hint.confirm")}</Hint>
                <Hint>{t("config.board.hint.quit")}</Hint>
              </Hints>
            </>
          )}
        </BoardFooter>
      </Tab>
    </Board>
  );
}

/** 收键、存状态, 跟着终端宽高重画看板 */
export function ConfigApp({
  settings,
  onDone,
}: {
  settings: Settings;
  onDone: (result: SettingsChanges | null) => void;
}) {
  const [state, press] = useReducer(pressConfigKey, settings, openConfig);
  const { focusNext, focusPrevious } = useFocusManager();
  const { rows } = useWindowSize();
  useInput((input, key) => {
    const next = readKey(input, key);
    switch (next) {
      case null:
      case "space":
        // 空格由当前那一行自己收
        return;
      case "up":
      case "down":
        if (state.apply !== null) return;
        return next === "up" ? focusPrevious() : focusNext();
      default:
        press(next);
    }
  });
  useEffect(() => {
    if (state.result !== undefined) onDone(state.result);
  }, [state.result, onDone]);
  return <ConfigBoardView state={state} rows={rows} press={press} />;
}

/** 开 config 看板, 没保存返回 null */
export function askConfig(settings: Settings): Promise<SettingsChanges | null> {
  return openBoard((done) => <ConfigApp settings={settings} onDone={done} />);
}
