import { homedir } from "node:os";
import { type LoaderFunctionArgs, Outlet, useLoaderData, useMatches } from "react-router";
import { projectInfo } from "#core/services/project.ts";
import { listRecentProjects, loadSidebarCollapsed } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import { AppSidebar } from "../components/app-sidebar.tsx";
import { NewCardDialog } from "../components/card-dialogs.tsx";
import { FolderPathDialog } from "../components/folder-dialogs.tsx";
import { NewProjectDialogs } from "../components/new-project-dialogs.tsx";
import { NewVersionDialog } from "../components/version-dialogs.tsx";
import { loadSidebar, withProjectRoot } from "../load.server.ts";
import { type NewCardContext, useNewCard } from "../new-card.ts";
import { useNewProject } from "../new-project.ts";
import { useNewVersion } from "../new-version.ts";
import { useOpenFolder } from "../open-folder.ts";
import type { LoadedTree } from "../page-error.ts";
import { useSidebarOpen } from "../saved-layout.ts";
import { PageFrameWithSidebar } from "../ui/page.tsx";

/** 列出能切换到的项目: 除了 root 这个, 还在的都列 */
function otherProjects(root: string) {
  return listRecentProjects(homedir()).filter(({ path, missing }) => path !== root && !missing);
}

/** 读出项目名、别的项目, 侧栏上的圆点、数字、聚焦的版本, 和它收没收起; 库打不开时这一层照常 */
export function loader(args: LoaderFunctionArgs) {
  return withProjectRoot(args, (root) => {
    const { id, title } = projectInfo({ root });
    return {
      id,
      title,
      others: otherProjects(root),
      sidebar: loadSidebar(root),
      sidebarCollapsed: loadSidebarCollapsed(homedir()),
    };
  });
}

/** 取出当前页面读到的树, 没有树的页面和读不出来的页面是 undefined */
function usePageTree(): LoadedTree | undefined {
  const page = useMatches().at(-1)?.loaderData as { tree?: LoadedTree } | undefined;
  return page?.tree;
}

export default function ProjectLayout() {
  const newCard = useNewCard();
  const newVersion = useNewVersion();
  const newProject = useNewProject();
  const { choosing, choose, openPath, dialog } = useOpenFolder(newProject.start);
  const { sidebar, sidebarCollapsed, others, ...project } = useLoaderData<typeof loader>();
  const [sidebarOpen, setSidebarOpen] = useSidebarOpen(sidebarCollapsed);
  return (
    <PageFrameWithSidebar sidebarOpen={sidebarOpen} onSidebarOpenChange={setSidebarOpen}>
      <AppSidebar
        project={project}
        data={sidebar}
        tree={usePageTree()}
        onNewCard={newCard.open}
        onNewVersion={newVersion.open}
        switcher={{
          projects: others,
          choosing: choosing || newProject.choosing,
          onOpen: openPath,
          onChooseFolder: choose,
          onNewProject: newProject.choose,
        }}
      />
      <NewCardDialog {...newCard.dialog} />
      <NewVersionDialog {...newVersion.dialog} />
      <FolderPathDialog
        {...dialog}
        title={t("web.page.openProject")}
        confirm={t("web.dialog.folderPath.open")}
      />
      <NewProjectDialogs {...newProject.dialogs} />
      <Outlet context={{ onNewCard: newCard.open } satisfies NewCardContext} />
    </PageFrameWithSidebar>
  );
}
