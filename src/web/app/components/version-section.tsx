import { PlusIcon } from "lucide-react";
import type { Assignment } from "#core/domain/assignee.ts";
import { type VersionType, versionTypeName } from "#core/domain/version.ts";
import type { VersionState } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import { Button } from "../ui/button.tsx";
import {
  List,
  ListEmpty,
  ListGroup,
  ListItem,
  ListItemEnd,
  ListItemId,
  ListItemLink,
  ListItemNote,
  ListItemProgress,
} from "../ui/list.tsx";
import {
  Section,
  SectionActions,
  SectionCount,
  SectionHeader,
  SectionTitle,
} from "../ui/section.tsx";
import { Body } from "../ui/text.tsx";
import { AssignmentBadge, VersionStateBadge } from "./state-badge.tsx";

// 项目页的版本一整节

/** 描述列出来的一个版本 */
export type ListedVersion = {
  id: string;
  /** 版本号, 没发布的是 null */
  number: string | null;
  type: VersionType;
  /** 没写是空串 */
  goal: string;
  state: VersionState;
  /** 谁在核的标记, 没标过是 null */
  assignment: Assignment | null;
  /** 有几张卡片 */
  total: number;
  /** 其中几张已结束 */
  ended: number;
};

function Goal({ children }: { children: string }) {
  if (children !== "") return <Body as="span">{children}</Body>;
  return (
    <Body as="span" tone="muted">
      {t("web.text.noGoal")}
    </Body>
  );
}

function OpenVersion({ base, version }: { base: string; version: ListedVersion }) {
  const { id, type, goal, state, assignment, total, ended } = version;
  return (
    <ListItem interactive>
      <ListItemLink to={`${base}/versions/${id}`}>
        <ListItemId>{id}</ListItemId>
        <ListItemNote aligned>{versionTypeName(type)}</ListItemNote>
        <Goal>{goal}</Goal>
      </ListItemLink>
      <ListItemEnd>
        <VersionStateBadge state={state} />
        {assignment && <AssignmentBadge assignment={assignment} />}
        <ListItemProgress>
          {total === 0 ? t("web.project.noCards") : t("web.project.ended", { ended, total })}
        </ListItemProgress>
      </ListItemEnd>
    </ListItem>
  );
}

function ReleasedVersion({ base, version }: { base: string; version: ListedVersion }) {
  const { id, number, goal } = version;
  return (
    <ListItem interactive indented>
      <ListItemLink to={`${base}/versions/${id}`}>
        <ListItemId>{number}</ListItemId>
        <ListItemNote>{id}</ListItemNote>
        <Goal>{goal}</Goal>
      </ListItemLink>
    </ListItem>
  );
}

/** 画全部版本, 已发布的收成一行; base 是项目的地址, 版本照给的顺序列 */
export function VersionSection({
  base,
  versions,
  onNew,
}: {
  base: string;
  versions: ListedVersion[];
  onNew: () => void;
}) {
  const unreleased = versions.filter(({ state }) => state !== "released");
  const released = versions.filter(({ state }) => state === "released");
  return (
    <Section>
      <SectionHeader>
        <SectionTitle>{t("web.tree.versions")}</SectionTitle>
        {versions.length > 0 && <SectionCount>{versions.length}</SectionCount>}
        <SectionActions>
          <Button variant="outline" size="sm" onClick={onNew}>
            <PlusIcon />
            {t("web.sidebar.newVersion")}
          </Button>
        </SectionActions>
      </SectionHeader>
      <List>
        {unreleased.length === 0 && <ListEmpty>{t("web.project.noOpenVersions")}</ListEmpty>}
        {unreleased.map((version) => (
          <OpenVersion key={version.id} base={base} version={version} />
        ))}
        {released.length > 0 && (
          <ListGroup name={t("web.badge.released")} detail={released.length} defaultOpen={false}>
            {released.map((version) => (
              <ReleasedVersion key={version.id} base={base} version={version} />
            ))}
          </ListGroup>
        )}
      </List>
    </Section>
  );
}
