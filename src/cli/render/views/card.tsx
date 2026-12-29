import { Text } from "ink";
import { assigneeName } from "../../../domain/assignee.ts";
import { CARD_STATES, cardStateName, cardTypeName } from "../../../domain/card.ts";
import type { Item } from "../../../domain/items.ts";
import { type TaskState, taskStateName } from "../../../domain/task.ts";
import type { CardView, ValidateResult } from "../../../services/cards.ts";
import type { EditTarget } from "../../../services/context.ts";
import type { HistoryRow } from "../../../store/db/history.ts";
import { type Card, CardSchema } from "../../../store/schemas/card.ts";
import { currentLanguage, t } from "../../../utils/i18n.ts";
import { minute } from "../shared/text.ts";
import { askEdit } from "./edit/board.tsx";
import type { EditViewInfo } from "./edit/model.ts";
import { ItemLabel, MaterialItem } from "./items.tsx";
import { DependencyTree } from "./relations.tsx";
import { List, ListItem, ListItemContent, ListItemTitle } from "./shared/list.tsx";
import { Page, PageContent, PageFooter, PageHeader, renderPage } from "./shared/page.tsx";
import { Section, SectionContent, SectionHeader, SectionTitle } from "./shared/section.tsx";
import { Badge, Fact, Id, PathLine, Wrapped } from "./shared/units.tsx";

// 卡片的 Ink 视图和 card edit 的入口

/** 把 history 里的状态值转成名字 */
function stateName(state: string): string {
  const known = CARD_STATES.find((s) => s === state);
  return known === undefined ? state : cardStateName(known);
}

/** 画出一条带编号的验收标准 */
function AcceptanceItem({ no, item }: { no: number; item: Item }) {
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

/** 画出一个 Task: 编号、标题和暗色的完成情况 */
function TaskItem({ id, title, state }: { id: string; title: string | null; state: TaskState }) {
  return (
    <ListItem>
      <Id>{id}</Id>
      <ListItemContent>
        <ListItemTitle>
          {title === null ? "" : `${title} `}
          <Text dimColor>({taskStateName(state)})</Text>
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

/** 画出一份交接单: Task 编号和路径 */
function HandoffItem({ id, path }: { id: string; path: string }) {
  return (
    <ListItem gap={2}>
      <Text>{id}</Text>
      <ListItemContent>
        <ListItemTitle>{path}</ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 把 card show 的整页画成字符串 */
export function renderCard(view: CardView, columns: number | undefined): string {
  const { row, card } = view;
  const badges = [cardStateName(row.state)];
  if (row.assignee !== null) {
    badges.push(assigneeName({ assignee: row.assignee, result: row.check_result }));
  }
  if (row.locked === 1) badges.push(t("card.show.locked"));

  // 事实行: 上面的标题加粗、下面的一句话描述整行暗色, 三行各一个样子
  const facts: { name: string; value: string }[] = [
    {
      name: t("card.show.fact.type"),
      value: row.type === null ? "—" : cardTypeName(row.type, currentLanguage()),
    },
  ];
  if (view.version !== null) facts.push({ name: t("card.show.fact.version"), value: view.version });
  if (view.epic !== null) {
    facts.push({ name: t("card.show.fact.epic"), value: `${view.epic.id} ${view.epic.name}` });
  }

  const materials = card.materials ?? [];
  const acceptance = card.acceptance ?? [];

  return renderPage(
    <Page>
      <PageHeader>
        <Wrapped>
          <Id>{row.id}</Id> <Text bold>{card.title}</Text>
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
              {i > 0 && <Text dimColor> | </Text>}
              <Fact name={f.name} value={f.value} />
            </Text>
          ))}
        </Wrapped>
        {card.description !== undefined && <Wrapped dimColor>{card.description}</Wrapped>}
      </PageHeader>
      <PageContent>
        {materials.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("card.show.section.materials")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {materials.map((m, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 同一份文档可以登记两次, 只能按位置区分
                  <MaterialItem key={i} material={m} />
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
        {view.checkRecords.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("card.show.section.checkRecords")}</SectionTitle>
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
        {acceptance.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("card.show.section.acceptance")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {acceptance.map((a, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 同一条验收标准可以写两次, 只能按位置区分
                  <AcceptanceItem key={i} no={i + 1} item={a} />
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
        {view.tasks.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("card.show.section.tasks")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {view.tasks.map((t) => (
                  <TaskItem key={t.id} id={t.id} title={view.titleOf(t.id)} state={t.state} />
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
        {view.deps.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("card.show.section.dependencies")}</SectionTitle>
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
              <SectionTitle>{t("card.show.section.links")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {view.links.map((t) => (
                  <LinkItem key={t} target={t} title={view.titleOf(t)} />
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
        {view.history.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("card.show.section.history")}</SectionTitle>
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

/** 把 card dev 的交接单列表画成字符串 */
export function renderDevStarted(
  handoffs: { id: string; path: string }[],
  columns: number | undefined,
): string {
  return renderPage(
    <List bars>
      {handoffs.map((h) => (
        <HandoffItem key={h.id} id={h.id} path={h.path} />
      ))}
    </List>,
    columns,
  );
}

/** 把 card validate 的输出画成字符串 */
export function renderValidation(v: ValidateResult, columns: number | undefined): string {
  return renderPage(
    <Page gap={0}>
      <Wrapped>
        {t("card.validation.tasks")}{" "}
        {v.tasks.length === 0
          ? t("card.validation.none")
          : v.tasks.map((task) => `${task.id} ${task.state}`).join(" · ")}
      </Wrapped>
      {v.acceptance.length > 0 && (
        <Section>
          <SectionHeader>
            <SectionTitle>{t("card.show.section.acceptance")}</SectionTitle>
          </SectionHeader>
          <SectionContent bars>
            <List>
              {v.acceptance.map((item, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 同一条验收标准可以写两次, 只能按位置区分
                <AcceptanceItem key={i} no={i + 1} item={item} />
              ))}
            </List>
          </SectionContent>
        </Section>
      )}
      {v.materials.length > 0 && (
        <Section>
          <SectionHeader>
            <SectionTitle>{t("card.show.section.materials")}</SectionTitle>
          </SectionHeader>
          <SectionContent bars>
            <List>
              {v.materials.map((m, i) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: 同一份文档可以登记两次, 只能按位置区分
                <MaterialItem key={i} material={m} />
              ))}
            </List>
          </SectionContent>
        </Section>
      )}
      <Wrapped>{t("common.checkRecord", { path: v.nextRecord })}</Wrapped>
      <Wrapped>{t("card.validation.next", { id: v.id })}</Wrapped>
    </Page>,
    columns,
  );
}

/** 描述 card edit 看板显示什么 */
export function cardEdit(): EditViewInfo<Card> {
  return {
    noun: "Card",
    // 每个字段的 guide 在翻译文件里, 中文是用户定稿的, 一字不改
    fields: {
      title: { guide: t("card.editGuide.title"), kind: "text" },
      description: { guide: t("card.editGuide.description"), kind: "text" },
      materials: { guide: t("card.editGuide.materials"), kind: "materials" },
      acceptance: { guide: t("card.editGuide.acceptance"), kind: "list" },
    },
  };
}

/** 打开 card edit 的看板, 没保存返回 null */
export function askCardEdit(target: EditTarget<Card>): Promise<Card | null> {
  return askEdit({ ...target, schema: CardSchema }, cardEdit());
}
