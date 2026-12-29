import { Text } from "ink";
import { cardStateName } from "../../../domain/card.ts";
import type { GateItem as Gate } from "../../../domain/gates.ts";
import type { Item } from "../../../domain/items.ts";
import type { Material } from "../../../domain/materials.ts";
import { versionAssigneeName, versionTypeName } from "../../../domain/version.ts";
import type { CardBrief } from "../../../services/briefs.ts";
import type { EditTarget } from "../../../services/context.ts";
import type {
  GatesEdit,
  MergeResult,
  ReleaseSummary,
  ReviewView,
  VersionDetail,
  VersionSummary,
} from "../../../services/versions.ts";
import type { VersionRow } from "../../../store/db/versions.ts";
import { type Version, VersionSchema } from "../../../store/schemas/version.ts";
import { t } from "../../../utils/i18n.ts";
import { success } from "../shared/badge.ts";
import { askEdit } from "./edit/board.tsx";
import type { EditViewInfo } from "./edit/model.ts";
import { ItemLabel, MaterialItem } from "./items.tsx";
import { List, ListItem, ListItemContent, ListItemTitle } from "./shared/list.tsx";
import { Page, PageContent, PageFooter, PageHeader, renderPage } from "./shared/page.tsx";
import { Section, SectionContent, SectionHeader, SectionTitle } from "./shared/section.tsx";
import { Badge, Fact, Id, PathLine, Wrapped } from "./shared/units.tsx";

// 版本的 Ink 视图和 version edit 的入口

/** 画出版本行: 没发布的是编号和类型, 已确认的加徽章, 标记过谁在核的再加标签; 已发布的是版本号、编号和徽章 */
function VersionHead({ row }: { row: VersionRow }) {
  if (row.number !== null) {
    return (
      <Text>
        <Id>{row.number}</Id>
        {"  "}
        {row.id}
        {"  "}
        <Badge variant="color" color="green">
          {t("version.badge.released")}
        </Badge>
      </Text>
    );
  }
  return (
    <Text>
      <Id>{row.id}</Id>
      {"  "}
      {versionTypeName(row.type)}
      {row.verified_at !== null && (
        <>
          {"  "}
          <Badge variant="color" color="cyan">
            {t("version.badge.verified")}
          </Badge>
        </>
      )}
      {row.assignee !== null && (
        <>
          {"  "}
          <Badge>{versionAssigneeName({ assignee: row.assignee, result: row.check_result })}</Badge>
        </>
      )}
    </Text>
  );
}

/** 画出一截卡片的字: 编号、标题和暗色的状态 */
function CardLabel({ card }: { card: CardBrief }) {
  return (
    <Text>
      <Id>{card.id}</Id> {card.title} <Text dimColor>({cardStateName(card.state)})</Text>
    </Text>
  );
}

/** 画出列表里的一张卡片 */
function CardItem({ card }: { card: CardBrief }) {
  return (
    <ListItem>
      <ListItemContent>
        <ListItemTitle>
          <CardLabel card={card} />
        </ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出一条带编号的达成标准 */
function CriterionItem({ no, item }: { no: number; item: Item }) {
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

/** 画出一个检查点: 粗体编号、勾和检查点 */
function GateItem({ no, gate }: { no: number; gate: Gate }) {
  return (
    <ListItem>
      <Text bold>{no}.</Text>
      {gate.check ? <Text color="green">✓</Text> : <Text dimColor>○</Text>}
      <ListItemContent>
        <ListItemTitle>{gate.item}</ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出一个没勾的检查点: 暗色的圈和检查点 */
function UncheckedItem({ item }: { item: string }) {
  return (
    <ListItem>
      <Text dimColor>○</Text>
      <ListItemContent>
        <ListItemTitle>{item}</ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出发布摘要里的一张卡, 废弃的注明不列入变更记录 */
function ReleaseCardItem({ card }: { card: CardBrief }) {
  return (
    <ListItem>
      <ListItemContent>
        <ListItemTitle>
          <CardLabel card={card} />
          {card.state === "dropped" && (
            <>
              {"  "}
              <Text dimColor>{t("version.release.notInChangelog")}</Text>
            </>
          )}
        </ListItemTitle>
      </ListItemContent>
    </ListItem>
  );
}

/** 画出 materials 段 */
function MaterialSection({ materials }: { materials: Material[] }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("version.section.materials")}</SectionTitle>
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
  );
}

/** 画出 check records 段 */
function CheckRecordSection({ paths }: { paths: string[] }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("version.section.checkRecords")}</SectionTitle>
      </SectionHeader>
      <SectionContent bars>
        <List>
          {paths.map((path) => (
            <ListItem key={path}>
              <ListItemContent>
                <ListItemTitle>{path}</ListItemTitle>
              </ListItemContent>
            </ListItem>
          ))}
        </List>
      </SectionContent>
    </Section>
  );
}

/** 画出 cards 段 */
function CardSection({ cards }: { cards: CardBrief[] }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("version.section.cards")}</SectionTitle>
      </SectionHeader>
      <SectionContent bars>
        <List>
          {cards.map((c) => (
            <CardItem key={c.id} card={c} />
          ))}
        </List>
      </SectionContent>
    </Section>
  );
}

/** 画出 gates 段 */
function GateSection({ gates }: { gates: Gate[] }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("version.section.gates")}</SectionTitle>
      </SectionHeader>
      <SectionContent bars>
        <List>
          {gates.map((g, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 检查点没有编号, 序号就是位置
            <GateItem key={i} no={i + 1} gate={g} />
          ))}
        </List>
      </SectionContent>
    </Section>
  );
}

/** 把 version ls 的列表画成字符串 */
export function renderVersionList(versions: VersionSummary[], columns: number | undefined): string {
  if (versions.length === 0) return t("version.empty");
  return renderPage(
    <List separator>
      {versions.map((v) => (
        <ListItem key={v.row.id}>
          <ListItemContent>
            <ListItemTitle>
              <VersionHead row={v.row} />
            </ListItemTitle>
            {v.goal ? <Wrapped dimColor>{v.goal}</Wrapped> : null}
            <List bars>
              {v.cards.map((c) => (
                <CardItem key={c.id} card={c} />
              ))}
            </List>
          </ListItemContent>
        </ListItem>
      ))}
    </List>,
    columns,
  );
}

/** 把 version show 的整页画成字符串 */
export function renderVersionDetail(v: VersionDetail, columns: number | undefined): string {
  const facts = [
    ...(v.build ? [{ name: t("version.fact.build"), value: v.build }] : []),
    ...(v.tag ? [{ name: t("version.fact.tag"), value: v.tag }] : []),
  ];
  return renderPage(
    <Page>
      <PageHeader>
        <VersionHead row={v.row} />
        {v.goal ? <Wrapped dimColor>{v.goal}</Wrapped> : null}
        {facts.length > 0 && (
          <Wrapped>
            {facts.map((f, i) => (
              <Text key={f.name}>
                {i > 0 && <Text dimColor> | </Text>}
                <Fact name={f.name} value={f.value} />
              </Text>
            ))}
          </Wrapped>
        )}
      </PageHeader>
      <PageContent>
        {v.materials.length > 0 && <MaterialSection materials={v.materials} />}
        {v.checkRecords.length > 0 && <CheckRecordSection paths={v.checkRecords} />}
        {v.cards.length > 0 && <CardSection cards={v.cards} />}
        {v.changelog.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("version.section.changelog")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              {v.changelog.map((line, i) => (
                // 空字符串的 Text 不占行: 空行画成一个空格, 占住一行; 行尾空格 Ink 会删掉, 只剩竖线 (和原来一样)
                // biome-ignore lint/suspicious/noArrayIndexKey: release.md 的行可以重复, 只能按位置区分
                <Wrapped key={i}>{line === "" ? " " : line}</Wrapped>
              ))}
            </SectionContent>
          </Section>
        )}
        {v.gates.length > 0 && <GateSection gates={v.gates} />}
      </PageContent>
      <PageFooter>
        <PathLine>{v.path}</PathLine>
      </PageFooter>
    </Page>,
    columns,
  );
}

/** 把 version review 的整页画成字符串 */
export function renderReviewView(v: ReviewView, columns: number | undefined): string {
  const record = t("common.checkRecord", { path: v.nextRecord });
  const next =
    v.row.released_at !== null
      ? []
      : v.row.verified_at !== null
        ? [record, t("version.review.nextRelease", { number: v.row.id })]
        : v.open.length === 0
          ? [record, t("version.review.nextVerify", { number: v.row.id })]
          : [t("version.openCards", { number: v.row.id }), ...v.open];
  return renderPage(
    <Page>
      <PageHeader>
        <VersionHead row={v.row} />
        {v.goal ? <Wrapped dimColor>{v.goal}</Wrapped> : null}
      </PageHeader>
      <PageContent>
        {v.criteria.length > 0 && (
          <Section>
            <SectionHeader>
              <SectionTitle>{t("version.section.criteria")}</SectionTitle>
            </SectionHeader>
            <SectionContent bars>
              <List>
                {v.criteria.map((c, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: 同一条标准可以写两次, 只能按位置区分
                  <CriterionItem key={i} no={i + 1} item={c} />
                ))}
              </List>
            </SectionContent>
          </Section>
        )}
        {v.materials.length > 0 && <MaterialSection materials={v.materials} />}
        {v.cards.length > 0 && <CardSection cards={v.cards} />}
      </PageContent>
      <PageFooter>
        {next.map((line) => (
          <Wrapped key={line}>{line}</Wrapped>
        ))}
      </PageFooter>
    </Page>,
    columns,
  );
}

/** 把 version merge 的结果画成字符串: Success 行、挪过去的卡片、目录移到的位置 */
export function renderMerged(m: MergeResult, columns: number | undefined): string {
  return [
    success(t("version.merged", { from: m.from, into: m.into })),
    ...(m.cards.length > 0 ? [renderPage(<CardSection cards={m.cards} />, columns)] : []),
    t("version.mergedMoved", { path: m.dir }),
  ].join("\n");
}

/** 把检查点清单画成字符串 */
export function renderGateList(edit: GatesEdit, columns: number | undefined): string {
  return renderPage(
    edit.gates.length === 0 ? (
      <Text>{t("version.gate.none", { version: edit.label })}</Text>
    ) : (
      <GateSection gates={edit.gates} />
    ),
    columns,
  );
}

/** 把发布时没勾的检查点画成字符串 */
export function renderUncheckedGates(items: string[], columns: number | undefined): string {
  return renderPage(
    <Section>
      <SectionHeader>
        <SectionTitle>{t("version.release.uncheckedGates")}</SectionTitle>
      </SectionHeader>
      <SectionContent bars>
        <List>
          {items.map((u, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 检查点可以同名, 只能按位置区分
            <UncheckedItem key={i} item={u} />
          ))}
        </List>
      </SectionContent>
    </Section>,
    columns,
  );
}

/** 把发布摘要画成字符串: 第一行编号、要给的版本号、类型和基准, 第一次发布没有基准; 下面是卡片 */
export function renderReleaseSummary(v: ReleaseSummary, columns: number | undefined): string {
  return renderPage(
    <Section>
      <SectionHeader>
        <SectionTitle>{t("version.release.summary")}</SectionTitle>
      </SectionHeader>
      <SectionContent bars>
        <Text>
          {t(v.first ? "version.release.firstHead" : "version.release.head", {
            id: v.id,
            number: v.number,
            type: versionTypeName(v.type),
            base: v.base,
          })}
        </Text>
        {v.cards.length > 0 ? (
          <List>
            {v.cards.map((c) => (
              <ReleaseCardItem key={c.id} card={c} />
            ))}
          </List>
        ) : (
          <Text dimColor>{t("version.release.noCards")}</Text>
        )}
      </SectionContent>
    </Section>,
    columns,
  );
}

/** 描述 version edit 看板显示什么 */
export function versionEdit(): EditViewInfo<Version> {
  return {
    noun: "Version",
    // 每个字段的 guide 在翻译文件里, 中文是用户定稿的, 一字不改
    fields: {
      goal: { guide: t("version.editGuide.goal"), kind: "text" },
      criteria: { guide: t("version.editGuide.criteria"), kind: "list" },
      build: { guide: t("version.editGuide.build"), kind: "text" },
      tag: { guide: t("version.editGuide.tag"), kind: "text" },
      materials: { guide: t("version.editGuide.materials"), kind: "materials" },
    },
  };
}

/** 打开 version edit 的看板, 没保存返回 null */
export function askVersionEdit(target: EditTarget<Version>): Promise<Version | null> {
  return askEdit({ ...target, schema: VersionSchema }, versionEdit());
}
