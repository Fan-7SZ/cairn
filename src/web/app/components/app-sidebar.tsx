import { PlusIcon, SettingsIcon } from "lucide-react";
import { useMatch } from "react-router";
import type { FocusVersion } from "#core/services/focus.ts";
import type { SidebarCounts } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { useLastUrl } from "../last-url.ts";
import type { LoadedTree } from "../page-error.ts";
import { IconButton, LinkIconButton } from "../ui/button.tsx";
import { GithubIcon } from "../ui/github-icon.tsx";
import {
  CollapseButton,
  SidebarActions,
  SidebarBottom,
  SidebarBrand,
  SidebarDivider,
  SidebarFrame,
  SidebarMain,
  SidebarNav,
  SidebarNavItem,
  SidebarNewTabItem,
  SidebarTop,
} from "../ui/sidebar-parts.tsx";
import { LogoWithName } from "./logo.tsx";
import { ProjectMenu, type ProjectSwitch } from "./project-menu.tsx";
import { SidebarSearch } from "./sidebar-search.tsx";
import { SidebarTree } from "./sidebar-tree.tsx";

const REPOSITORY = "https://github.com/Fan-7SZ/cairn";

/** 描述侧栏上从库里读的: 收件箱有没有新来的卡片, 各入口的数字, 没发布的版本从新到旧; attention 是需要留意有几行 */
export type SidebarData = {
  hasNewCards: boolean;
  counts: SidebarCounts & { attention: number };
  versions: FocusVersion[];
};

/** 画右上角的设置 */
function SettingsLink({ to }: { to: string }) {
  return (
    <LinkIconButton
      variant="ghost"
      current={useMatch(to) !== null}
      to={to}
      aria-label={t("web.page.settings")}
    >
      <SettingsIcon />
    </LinkIconButton>
  );
}

/** 画最底部的 GitHub 图标, 另开标签页 */
function RepositoryLink() {
  return (
    <LinkIconButton
      variant="ghost"
      to={REPOSITORY}
      target="_blank"
      rel="noreferrer"
      aria-label={t("web.sidebar.repository")}
    >
      <GithubIcon />
    </LinkIconButton>
  );
}

/** 画一个入口, count 是 0 时不写; path 是打开哪些地址算打开了它, dot 是圆点的意思, 打开以后不画 */
function NavItem({
  to,
  path = to,
  dot,
  count,
  children,
}: {
  to: string;
  path?: string;
  dot?: string;
  count?: number;
  children: string;
}) {
  const current = useMatch(path) !== null;
  return (
    <SidebarNavItem
      to={to}
      current={current}
      dot={current ? undefined : dot}
      count={count || undefined}
    >
      {children}
    </SidebarNavItem>
  );
}

/** 画侧栏, 打开卡片、版本、项目时下半是它的树, 最底部是使用文档和 GitHub 仓库 */
export function AppSidebar({
  project,
  data,
  tree,
  onNewCard,
  onNewVersion,
  switcher,
}: {
  project: { id: string; title: string };
  /** 读不出来时没有 */
  data: SidebarData | undefined;
  tree: LoadedTree | undefined;
  onNewCard: () => void;
  onNewVersion: () => void;
  switcher: ProjectSwitch;
}) {
  const base = `/${project.id}`;
  const pool = `${base}/pool`;
  const tasks = `${base}/tasks`;
  return (
    <SidebarFrame>
      <SidebarTop>
        <SidebarBrand logo={<LogoWithName />}>
          <SettingsLink to={`${base}/settings`} />
          <CollapseButton />
        </SidebarBrand>
        <ProjectMenu
          {...project}
          versions={data?.versions}
          onNewVersion={onNewVersion}
          switcher={switcher}
        />
        <SidebarActions>
          {/* 换项目时重来, 不留上一个项目的字和数据 */}
          <SidebarSearch key={base} base={base} />
          <IconButton variant="outline" aria-label={t("web.sidebar.newCard")} onClick={onNewCard}>
            <PlusIcon />
          </IconButton>
        </SidebarActions>
      </SidebarTop>
      <SidebarMain>
        <SidebarNav>
          <NavItem to={base} count={data?.counts.attention}>
            {t("web.page.overview")}
          </NavItem>
        </SidebarNav>
        <SidebarNav>
          <NavItem
            to={`${base}/inbox`}
            path={`${base}/inbox/:card?`}
            count={data?.counts.inbox}
            dot={data?.hasNewCards ? t("web.sidebar.newCards") : undefined}
          >
            {t("web.page.inbox")}
          </NavItem>
          <NavItem to={useLastUrl(pool)} path={pool} count={data?.counts.pool}>
            {t("web.page.pool")}
          </NavItem>
          <NavItem to={useLastUrl(tasks)} path={tasks} count={data?.counts.tasks}>
            {t("web.page.tasks")}
          </NavItem>
        </SidebarNav>
        {tree && (
          <>
            <SidebarDivider />
            <SidebarTree base={base} tree={tree} />
          </>
        )}
      </SidebarMain>
      <SidebarBottom>
        <SidebarNewTabItem to="/guide">{t("web.page.guide")}</SidebarNewTabItem>
        <RepositoryLink />
      </SidebarBottom>
    </SidebarFrame>
  );
}
