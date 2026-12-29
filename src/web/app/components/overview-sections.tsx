import type { ReactNode } from "react";
import { useParams } from "react-router";
import type {
  ActiveRow,
  AttentionLabel,
  AttentionRow,
  OverviewCard,
  OverviewTask,
  OverviewVersion,
} from "#core/services/overview.ts";
import type { RowVersion } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import {
  List,
  ListEmpty,
  ListItem,
  ListItemBadges,
  ListItemDetail,
  ListItemDot,
  ListItemId,
  ListItemIndent,
  ListItemLink,
  ListItemParent,
} from "../ui/list.tsx";
import { Section, SectionCount, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { Body } from "../ui/text.tsx";
import { openVersionLabel } from "../version-field.ts";
import {
  AssignmentBadge,
  HintedAssignmentBadge,
  HintedCardStateBadge,
  MarkBadge,
  TaskStateBadge,
  VersionStateBadge,
} from "./state-badge.tsx";

// 现状页的两块: 需要留意、正在处理

/** 画一行, 整行能点, to 是项目里的地址; detail 是标题后面的东西, parent 是它属于谁, children 是标签 */
function OverviewItem({
  to,
  id,
  title,
  detail,
  parent,
  indented = false,
  children,
}: {
  to: string;
  id: string;
  /** 没写是 undefined, 只有版本会没有 */
  title: string | undefined;
  detail?: ReactNode;
  parent?: string;
  indented?: boolean;
  children?: ReactNode;
}) {
  const { project } = useParams();
  return (
    <ListItem interactive>
      {indented && <ListItemIndent />}
      <ListItemLink to={`/${project}/${to}`}>
        <ListItemId>{id}</ListItemId>
        <Body as="span" tone={title === undefined ? "muted" : undefined}>
          {title ?? t("web.text.noGoal")}
        </Body>
        {detail}
      </ListItemLink>
      <ListItemParent>{parent}</ListItemParent>
      <ListItemBadges>{children}</ListItemBadges>
    </ListItem>
  );
}

/** 返回卡片所属的版本写什么, 没有版本是 undefined */
function versionText(version: RowVersion): string | undefined {
  switch (version?.kind) {
    case undefined:
      return undefined;
    case "product":
      return t("web.property.productLayer");
    case "unreleased":
      return openVersionLabel(version);
    case "released":
      return version.number;
  }
}

/** 返回一个 Task、一张卡片或一个版本的地址、编号、标题和所属 */
function itemProps(row: OverviewTask | OverviewCard | OverviewVersion) {
  switch (row.kind) {
    case "task":
      return { to: `tasks/${row.id}`, id: row.id, title: row.title, parent: row.card };
    case "card":
      return {
        to: `cards/${row.id}`,
        id: row.id,
        title: row.title,
        parent: versionText(row.version),
      };
    case "version":
      return { to: `versions/${row.id}`, id: row.id, title: row.goal, parent: undefined };
  }
}

/** 画等着什么, verified 是版本已经确认, to 是这一行的地址 */
function LabelBadge({
  label,
  verified,
  to,
}: {
  label: AttentionLabel;
  verified: boolean;
  to: string;
}) {
  return typeof label === "string" ? (
    <MarkBadge mark={label} />
  ) : (
    <HintedAssignmentBadge assignment={label} verified={verified} to={to} />
  );
}

function AttentionItem({ row }: { row: AttentionRow }) {
  const { project } = useParams();
  if (row.kind === "inbox") {
    return (
      <OverviewItem
        to="inbox"
        id={t("web.page.inbox")}
        title={t("web.overview.inboxCards", { count: row.count })}
        detail={row.hasNew && <ListItemDot label={t("web.sidebar.newCards")} />}
      />
    );
  }
  const unchecked = row.kind === "version" ? (row.uncheckedGates ?? 0) : 0;
  const props = itemProps(row);
  return (
    <OverviewItem
      {...props}
      detail={
        unchecked > 0 && (
          <ListItemDetail>{t("web.overview.uncheckedGates", { count: unchecked })}</ListItemDetail>
        )
      }
    >
      <LabelBadge
        label={row.label}
        verified={row.kind === "version" && row.state === "verified"}
        to={`/${project}/${props.to}`}
      />
    </OverviewItem>
  );
}

/** 画状态, to 是这一行的地址 */
function ActiveStateBadge({ row, to }: { row: ActiveRow; to: string }) {
  switch (row.kind) {
    case "task":
      return <TaskStateBadge state={row.state} />;
    case "card":
      return <HintedCardStateBadge state={row.state} to={to} />;
    case "version":
      return <VersionStateBadge state={row.state} />;
  }
}

function ActiveItem({ row }: { row: ActiveRow }) {
  const { project } = useParams();
  const { parent, ...props } = itemProps(row);
  // 缩进的 Task 就在它的卡片下面, 不写所属
  const indented = row.kind === "task";
  return (
    <OverviewItem {...props} parent={indented ? undefined : parent} indented={indented}>
      {row.assignment && <AssignmentBadge assignment={row.assignment} />}
      <ActiveStateBadge row={row} to={`/${project}/${props.to}`} />
    </OverviewItem>
  );
}

/** 画一块: 标题、行数和下面的行, 没有行时写暂无 */
function OverviewSection({ title, children }: { title: string; children: ReactNode[] }) {
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{title}</SectionTitle>
        {children.length > 0 && <SectionCount>{children.length}</SectionCount>}
      </SectionHeader>
      <List>{children.length > 0 ? children : <ListEmpty>{t("web.list.none")}</ListEmpty>}</List>
    </Section>
  );
}

/** 画需要留意的一块, 照给的顺序 */
export function AttentionSection({ rows }: { rows: AttentionRow[] }) {
  return (
    <OverviewSection title={t("web.overview.attention")}>
      {rows.map((row) => (
        <AttentionItem key={row.kind === "inbox" ? row.kind : row.id} row={row} />
      ))}
    </OverviewSection>
  );
}

/** 画正在处理的一块, 照给的顺序 */
export function ActiveSection({ rows }: { rows: ActiveRow[] }) {
  return (
    <OverviewSection title={t("web.overview.active")}>
      {rows.map((row) => (
        <ActiveItem key={row.id} row={row} />
      ))}
    </OverviewSection>
  );
}
