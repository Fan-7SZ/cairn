import { type LoaderFunctionArgs, useLoaderData, useParams } from "react-router";
import { TERMINAL_STATES } from "#core/domain/card.ts";
import { listEpicsWithCards } from "#core/services/epics.ts";
import { projectInfo } from "#core/services/project.ts";
import { versionState } from "#core/services/unchanged.ts";
import { listVersionSummaries, type VersionSummary } from "#core/services/versions.ts";
import { SavedDescription, SavedMaterials, SavedTitle } from "../components/saved-content.tsx";
import { SavedEpics } from "../components/saved-epics.tsx";
import { NewVersionDialog } from "../components/version-dialogs.tsx";
import { type ListedVersion, VersionSection } from "../components/version-section.tsx";
import { listMaterials, loadTree, withProject } from "../load.server.ts";
import { useNewVersion } from "../new-version.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader } from "../ui/page-header.tsx";

/** 取出版本列表里一行要写的 */
function listedVersion({ row, goal, cards }: VersionSummary): ListedVersion {
  return {
    id: row.id,
    number: row.number,
    type: row.type,
    goal: goal ?? "",
    state: versionState(row),
    assignment: row.assignee && { assignee: row.assignee, result: row.check_result },
    total: cards.length,
    ended: cards.filter(({ state }) => TERMINAL_STATES.includes(state)).length,
  };
}

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const { title, description, materials } = projectInfo(project);
    return {
      title,
      description,
      versions: listVersionSummaries(project, "all").map(listedVersion),
      epics: listEpicsWithCards(project),
      materials: listMaterials(materials),
      tree: loadTree(project, args.params),
    };
  });
}

export default function ProjectPage() {
  const { title, description, versions, epics, materials } = useLoaderData<typeof loader>();
  const base = `/${useParams().project}`;
  const newVersion = useNewVersion();
  return (
    <Page>
      <title>{title}</title>
      <PageHeader>
        <SavedTitle
          target={{ kind: "project", field: "title" }}
          value={title}
          access={{ can: "all" }}
        />
        <SavedDescription
          target={{ kind: "project", field: "description" }}
          value={description}
          access={{ can: "all" }}
        />
      </PageHeader>
      <VersionSection base={base} versions={versions} onNew={newVersion.open} />
      <NewVersionDialog {...newVersion.dialog} />
      <SavedEpics base={base} epics={epics} />
      <SavedMaterials owner={{ kind: "project" }} materials={materials} access={{ can: "all" }} />
    </Page>
  );
}
