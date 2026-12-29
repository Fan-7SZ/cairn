import { Box, renderToString, Text } from "ink";
import { Fragment } from "react";
import stringWidth from "string-width";
import { assigneeName } from "../../../domain/assignee.ts";
import { cardTypeName } from "../../../domain/card.ts";
import type { Item } from "../../../domain/items.ts";
import { TASK_STATES, taskFlagName, taskStateName } from "../../../domain/task.ts";
import type { EditTarget } from "../../../services/context.ts";
import type {
  BoardCard,
  BoardColumn,
  BoardTask,
  TaskMove,
  TaskView,
} from "../../../services/tasks.ts";
import type { HistoryRow } from "../../../store/db/history.ts";
import { type Task, TaskSchema } from "../../../store/schemas/task.ts";
import { currentLanguage, t } from "../../../utils/i18n.ts";
import { minute } from "../shared/text.ts";
import { askEdit } from "./edit/board.tsx";
import type { EditViewInfo } from "./edit/model.ts";
import { ItemLabel, MaterialItem } from "./items.tsx";
import { DependencyTree } from "./relations.tsx";
import { List, ListItem, ListItemContent, ListItemTitle } from "./shared/list.tsx";
import { Page, PageContent, PageFooter, PageHeader, renderPage } from "./shared/page.tsx";
import {
  BAR_BORDER,
  Section,
  SectionContent,
  SectionHeader,
  SectionTitle,
} from "./shared/section.tsx";
import { BAR_CHAR, Badge, Fact, Id, PathLine, Wrapped } from "./shared/units.tsx";

// Task 的 Ink 视图和 task edit 的入口

/** 把 history 里的状态值转成名字 */
function stateName(state: string): string {
  const known = TASK_STATES.find((s) => s === state);
  return known === undefined ? state : taskStateName(known);
}

/** 画出一条带编号的验证方式 */
function VerificationItem({ no, item }: { no: number; item: Item }) {
  return (
    <ListItem>
      <Text>{no}.</Text>
      <ListItemContent>
        <ListItemTitle>
          <ItemLabel item={item} />
        </ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出一份固定的文档: 路径, 不存在时后面标红 */
function DocItem({ path, missing }: { path: string; missing: boolean }) {
  return (
    <ListItem>
      <ListItemContent>
        <ListItemTitle>
          {path}
          {missing && (
            <>
              {" "}
              <Text color="red">{t("task.show.missing")}</Text>
            </>
          )}
        </ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出一条关联: 编号加标题 */
function LinkItem({ target, title }: { target: string; title: string | null }) {
  return (
    <ListItem>
      <Id>{target}</Id>
      {title !== null && (
        <ListItemContent>
          <ListItemTitle>{title}</ListItemTitle>
        </ListItemContent>
      )}
    </ListItem>
  );
}

/** 画出一条状态历史: 暗色的时间, 状态变化和原因 */
function HistoryItem({ h }: { h: HistoryRow }) {
  return (
    <ListItem gap={2}>
      <Text dimColor>{minute(h.at)}</Text>
      <ListItemContent>
        <ListItemTitle>
          {h.from_state === null ? "" : `${stateName(h.from_state)} → `}
          {stateName(h.to_state)}
          {h.message === null ? "" : `  ${h.message}`}
        </ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 把 task show 的整页画成字符串 */
export function renderTask(view: TaskView, columns: number | undefined): string {
  const { row, task, assignment, worktree } = view;
  const badges = [taskStateName(row.state)];
  if (assignment !== undefined) badges.push(assigneeName(assignment));
  if (row.locked === 1) badges.push(t("task.show.locked"));
  if (view.flag !== undefined) badges.push(taskFlagName(view.flag));

  const facts: { name: string; value: string }[] = [
    { name: t("task.show.fact.card"), value: `${view.card.id} ${view.card.title}` },
  ];
  if (view.card.version !== null) {
    facts.push({ name: t("task.show.fact.version"), value: view.card.version });
  }
  if (worktree !== null) {
    facts.push({ name: t("task.show.fact.worktree"), value: worktree });
  }

  const verification = task.verification ?? [];
  const fixed = [
    { path: view.handoffPath, missing: view.handoffMissing },
    { path: view.implementationPath, missing: view.implementationMissing },
  ];

  return renderPage(
    <Page>
      <PageHeader>
        <Wrapped>
          <Id>{row.id}</Id> <Text bold>{task.title}</Text>
          {badges.map((b) => (
            <Text key={b}>
              {" "}
              <Badge>{b}</Badge>
            </Text>
          ))}
        </Wrapped>
        <Wrapped>
          {facts.map((f, i) => (
            <Text key={f.name}>
              {i > 0 && <Text dimColor> · </Text>}
              <Fact name={f.name} value={f.value} />
            </Text>
          ))}
        </Wrapped>
        {task.description !== undefined && <Wrapped dimColor>{task.description}</Wrapped>}
      </PageHeader>
      <PageContent>
        {verification.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("task.show.section.verification")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {verification.map((v, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 同一句验证方式可以写两次, 只能按位置区分
                  <VerificationItem key={i} no={i + 1} item={v} />
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
        <Section>
          <SectionHeader>
            <SectionTitle>{t("task.show.section.materials")}</SectionTitle>
          </SectionHeader>
          <SectionContent bars>
            <List>
              {fixed.map((f) => (
                <DocItem key={f.path} path={f.path} missing={f.missing} />
              ))}
              {(task.materials ?? []).map((m, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 同一份文档可以登记两次, 只能按位置区分
                <MaterialItem key={`m${i}`} material={m} />
              ))}
            </List>
          </SectionContent>
        </Section>
        {view.checkRecords.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("task.show.section.checkRecords")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {view.checkRecords.map((path) => (
                  <ListItem key={path}>
                    <ListItemContent>
                      <ListItemTitle>{path}</ListItemTitle>
                    </ListItemContent>
                  </ListItem>
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
        {view.deps.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("task.show.section.dependencies")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <DependencyTree
                roots={view.deps}
                currentId={row.id}
                titleOf={view.titleOf}
                endedOf={view.endedOf}
              />
            </SectionContent>
          </Section>
        )}
        {view.links.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("task.show.section.links")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {view.links.map((target) => (
                  <LinkItem key={target} target={target} title={view.titleOf(target)} />
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
        {view.history.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("task.show.section.history")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {view.history.map((h) => (
                  <HistoryItem key={h.id} h={h} />
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
      </PageContent>
      <PageFooter>
        <PathLine>{view.jsonPath}</PathLine>
      </PageFooter>
    </Page>,
    columns,
  );
}

/** 把 task verify 的输出画成字符串 */
export function renderVerification(
  {
    id,
    move,
    verification,
    nextRecord,
  }: { id: string; move: TaskMove | null; verification: Item[]; nextRecord: string },
  columns: number | undefined,
): string {
  return renderPage(
    <Page gap={0}>
      {verification.length === 0 ? (
        <Text>{t("task.verification.none")}</Text>
      ) : (
        <Section>
          <SectionHeader>
            <SectionTitle>{t("task.show.section.verification")}</SectionTitle>
          </SectionHeader>
          <SectionContent bars>
            <List>
              {verification.map((item, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 同一句验证方式可以写两次, 只能按位置区分
                <VerificationItem key={i} no={i + 1} item={item} />
              ))}
            </List>
          </SectionContent>
        </Section>
      )}
      <Wrapped>{t("common.checkRecord", { path: nextRecord })}</Wrapped>
      <Wrapped>
        {move === null ? t("task.verification.next", { id }) : t("task.verification.handOver")}
      </Wrapped>
    </Page>,
    columns,
  );
}

/** 限定看板每列最窄几格 */
const MIN_COLUMN = 38;

/** 列之间分隔符的宽度 */
const SEP_WIDTH = 3;

/** 列间竖线左边的格数 */
const SEP_LEFT = 1;

/** 把终端宽度平分给几列, 每列不窄于 min */
function columnWidth(count: number, width: number, min: number): number {
  return Math.max(min, Math.floor((width - SEP_WIDTH * (count - 1)) / count));
}

/** 画出看板里的一行卡片 */
function BoardCardLine({ card }: { card: BoardCard }) {
  const badges = [card.type === null ? "—" : cardTypeName(card.type, currentLanguage())];
  if (card.delayed) badges.push(t("task.board.delayed"));
  else if (card.version !== null) badges.push(card.version);
  return (
    <Box flexWrap="wrap" columnGap={1}>
      <Box
        flexGrow={1}
        flexBasis={0}
        minWidth={card.id.length + 2}
        maxWidth={card.id.length + 1 + stringWidth(card.title)}
        columnGap={1}
      >
        <Box flexShrink={0}>
          <Id>{card.id}</Id>
        </Box>
        <Box minWidth={1}>
          <Text wrap="truncate-end">{card.title}</Text>
        </Box>
      </Box>
      {/* 徽章自己也比列宽时, 一个徽章一行 */}
      <Box flexWrap="wrap" columnGap={1}>
        {badges.map((b) => (
          <Badge key={b}>{b}</Badge>
        ))}
      </Box>
    </Box>
  );
}

/** 画出看板里的一行 Task */
function BoardTaskItem({ task }: { task: BoardTask }) {
  const badges: string[] = [];
  if (task.assignment !== undefined) {
    badges.push(assigneeName(task.assignment));
    if (task.assignment.worktree !== null) badges.push(t("task.board.worktree"));
  }
  return (
    <ListItem>
      <Id>{task.id}</Id>
      <ListItemContent>
        <Box flexWrap="wrap" columnGap={1}>
          <ListItemTitle>{task.title}</ListItemTitle>
          {badges.length > 0 && (
            <Box flexWrap="wrap" columnGap={1}>
              {badges.map((b) => (
                <Badge key={b}>{b}</Badge>
              ))}
            </Box>
          )}
        </Box>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出一个卡片小组 */
function BoardGroup({ card, tasks }: { card: BoardCard; tasks: BoardTask[] }) {
  return (
    <ListItem>
      <ListItemContent>
        <BoardCardLine card={card} />
        <List bars>
          {tasks.map((task) => (
            <BoardTaskItem key={task.id} task={task} />
          ))}
        </List>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出看板的一列 */
function BoardColumnBody({ column, width }: { column: BoardColumn; width?: number }) {
  return (
    <List width={width} gap={1}>
      {column.groups.length === 0 ? (
        <Text dimColor>—</Text>
      ) : (
        column.groups.map((g) => <BoardGroup key={g.card.id} card={g.card} tasks={g.tasks} />)
      )}
    </List>
  );
}

/** 画出列之间的分隔竖线 */
function ColumnSep() {
  return (
    <Box width={SEP_WIDTH} paddingLeft={SEP_LEFT}>
      <Box
        borderStyle={BAR_BORDER}
        borderTop={false}
        borderRight={false}
        borderBottom={false}
        borderDimColor
      />
    </Box>
  );
}

/** 按终端宽度把 task ls 的看板画成字符串, 终端比看板窄时按看板宽度排 */
export function renderTaskBoard(board: BoardColumn[], width: number): string {
  if (board.every((c) => c.groups.length === 0)) {
    return t("task.board.empty");
  }
  const col = columnWidth(board.length, width, MIN_COLUMN);
  // 照 ColumnSep 的排法 (竖线左边 SEP_LEFT 格、竖线 1 格、右边是 SEP_WIDTH 剩下的格), 竖线两边的格算进相邻的列, 竖线那格画 ┼; 只有一列时和列一样宽
  const rule = board
    .map((_, i) =>
      "─".repeat(
        (i > 0 ? SEP_WIDTH - SEP_LEFT - 1 : 0) + col + (i < board.length - 1 ? SEP_LEFT : 0),
      ),
    )
    .join("┼");
  return renderToString(
    <Box flexDirection="column">
      <Box>
        {board.map((c, i) => (
          <Fragment key={c.state}>
            {i > 0 && (
              <Text>
                {" ".repeat(SEP_LEFT)}
                <Text dimColor>{BAR_CHAR}</Text>
                {" ".repeat(SEP_WIDTH - SEP_LEFT - 1)}
              </Text>
            )}
            <Box width={col}>
              <Text bold>{taskStateName(c.state)}</Text>
            </Box>
          </Fragment>
        ))}
      </Box>
      <Text>{rule}</Text>
      <Box>
        {board.map((c, i) => (
          <Fragment key={c.state}>
            {i > 0 && <ColumnSep />}
            <BoardColumnBody column={c} width={col} />
          </Fragment>
        ))}
      </Box>
    </Box>,
    { columns: Math.max(width, col * board.length + SEP_WIDTH * (board.length - 1)) },
  );
}

/** 上下排时每段横线的格数 */
const SECTION_RULE = 80;

/** 把 task ls 画成每个状态一段, 上下排 */
export function renderTaskSections(board: BoardColumn[]): string {
  if (board.every((c) => c.groups.length === 0)) {
    return t("task.board.empty");
  }
  return renderPage(
    <Page>
      {board.map((c) => (
        <Section key={c.state}>
          <SectionHeader>
            <SectionTitle bold>{taskStateName(c.state)}</SectionTitle>
            <Text>{"─".repeat(SECTION_RULE)}</Text>
          </SectionHeader>
          <SectionContent>
            <BoardColumnBody column={c} />
          </SectionContent>
        </Section>
      ))}
    </Page>,
    undefined,
  );
}

/** 描述 task edit 看板显示什么 */
export function taskEdit(): EditViewInfo<Task> {
  return {
    noun: "Task",
    // 每个字段的 guide 在翻译文件里, 中文是用户定稿的, 一字不改
    fields: {
      title: { guide: t("task.editGuide.title"), kind: "text" },
      description: { guide: t("task.editGuide.description"), kind: "text" },
      materials: { guide: t("task.editGuide.materials"), kind: "materials" },
      verification: { guide: t("task.editGuide.verification"), kind: "list" },
    },
  };
}

/** 打开 task edit 的看板, 没保存返回 null */
export function askTaskEdit(target: EditTarget<Task>): Promise<Task | null> {
  return askEdit({ ...target, schema: TaskSchema }, taskEdit());
}
