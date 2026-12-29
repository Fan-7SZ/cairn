import { XIcon } from "lucide-react";
import type { FoundProject } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import { openedDay } from "../opened-day.ts";
import { Badge } from "../ui/badge.tsx";
import { Button, IconButton } from "../ui/button.tsx";
import {
  List,
  ListEmpty,
  ListItem,
  ListItemActions,
  ListItemButton,
  ListItemNote,
  ListItemText,
} from "../ui/list.tsx";
import { NarrowPage, PageBrand } from "../ui/page.tsx";
import { PageHeaderActions, PageHeaderBar, PageHeaderTitle } from "../ui/page-header.tsx";
import { Section, SectionHeader, SectionTitle } from "../ui/section.tsx";
import { Body } from "../ui/text.tsx";
import { LogoWithName } from "./logo.tsx";

// 「打开项目」页

/** 描述列出来的一个项目, shownPath 是给人看的路径 */
export type ListedProject = FoundProject & { shownPath: string };

/** 写项目缺什么 */
function missingText(missing: "folder" | "project"): string {
  switch (missing) {
    case "folder":
      return t("web.openProject.folderNotFound");
    case "project":
      return t("web.error.projectNotFound");
  }
}

/** 画一个最近打开的项目, 不在了的点不进去, 只能移除 */
function RecentProjectItem({
  project: { title, shownPath, openedAt, missing },
  onOpen,
  onRemove,
}: {
  project: ListedProject;
  onOpen: () => void;
  onRemove: () => void;
}) {
  return (
    <ListItem interactive={!missing}>
      <ListItemButton disabled={missing !== undefined} onClick={onOpen}>
        <Body as="span" strong>
          {title}
        </Body>
        <ListItemText>
          <Body as="span" tone="muted">
            {shownPath}
          </Body>
        </ListItemText>
      </ListItemButton>
      {missing ? (
        <Badge variant="outline-muted">{missingText(missing)}</Badge>
      ) : (
        <ListItemNote>{openedDay(openedAt)}</ListItemNote>
      )}
      <ListItemActions>
        <IconButton variant="ghost" aria-label={t("web.openProject.remove")} onClick={onRemove}>
          <XIcon />
        </IconButton>
      </ListItemActions>
    </ListItem>
  );
}

/** 画「打开项目」页 */
export function OpenProject({
  projects,
  choosing,
  onChooseFolder,
  onOpen,
  onRemove,
}: {
  projects: ListedProject[];
  /** 选文件夹的窗口正开着 */
  choosing: boolean;
  onChooseFolder: () => void;
  onOpen: (path: string) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <NarrowPage>
      <title>{t("web.page.openProject")}</title>
      <PageBrand logo={<LogoWithName />} />
      <PageHeaderBar>
        <PageHeaderTitle>{t("web.page.openProject")}</PageHeaderTitle>
        <PageHeaderActions>
          <Button disabled={choosing} onClick={onChooseFolder}>
            {t("web.openProject.openFolder")}
          </Button>
        </PageHeaderActions>
      </PageHeaderBar>
      <Section>
        <SectionHeader>
          <SectionTitle>{t("web.openProject.recent")}</SectionTitle>
        </SectionHeader>
        <List>
          {projects.length === 0 && <ListEmpty>{t("web.openProject.none")}</ListEmpty>}
          {projects.map((project) => (
            <RecentProjectItem
              key={project.id}
              project={project}
              onOpen={() => onOpen(project.path)}
              onRemove={() => onRemove(project.id)}
            />
          ))}
        </List>
      </Section>
    </NarrowPage>
  );
}
