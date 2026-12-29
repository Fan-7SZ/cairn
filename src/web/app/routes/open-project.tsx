import { homedir } from "node:os";
import { type ActionFunctionArgs, useLoaderData } from "react-router";
import { shortPath } from "#core/services/folders.ts";
import { forgetProject, listRecentProjects } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import { FolderPathDialog } from "../components/folder-dialogs.tsx";
import { NewProjectDialogs } from "../components/new-project-dialogs.tsx";
import { OpenProject } from "../components/open-project.tsx";
import { showNotDone } from "../components/toasts.tsx";
import { withPageErrors } from "../load.server.ts";
import { useNewProject } from "../new-project.ts";
import { useOpenFolder } from "../open-folder.ts";
import { submitResult } from "../submit.server.ts";
import { useSubmit } from "../submit.ts";

/** 列出最近打开的项目 */
export function loader() {
  return withPageErrors(() => {
    const home = homedir();
    return listRecentProjects(home).map((project) => ({
      ...project,
      shownPath: shortPath(home, project.path),
    }));
  });
}

type RemoveRequest = { id: string };

/** 从最近打开里移除一个项目 */
export async function action({ request }: ActionFunctionArgs) {
  const { id }: RemoveRequest = await request.json();
  return submitResult(() => ({ kind: "done", value: forgetProject(homedir(), id) }));
}

export default function OpenProjectPage() {
  const projects = useLoaderData<typeof loader>();
  const newProject = useNewProject();
  const { choosing, choose, openPath, dialog } = useOpenFolder(newProject.start);
  const remove = useSubmit<void, never>((result) => {
    if (result.kind === "refused") showNotDone(result.reason);
  });
  return (
    <>
      <OpenProject
        projects={projects}
        choosing={choosing}
        onChooseFolder={choose}
        onOpen={openPath}
        onRemove={(id) => remove({ id } satisfies RemoveRequest)}
      />
      <FolderPathDialog
        {...dialog}
        title={t("web.page.openProject")}
        confirm={t("web.dialog.folderPath.open")}
      />
      <NewProjectDialogs {...newProject.dialogs} />
    </>
  );
}
