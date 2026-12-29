import { Fragment } from "react";
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type ShouldRevalidateFunctionArgs,
  useLoaderData,
} from "react-router";
import { TERMINAL_STATES } from "#core/domain/card.ts";
import { versionLabel } from "#core/domain/version.ts";
import { checkRecordAccess } from "#core/services/check-records.ts";
import { seenOf, versionState } from "#core/services/unchanged.ts";
import {
  listVersionCriteria,
  mergeOptions,
  type VersionDetail,
  versionAccess,
  versionDetail,
} from "#core/services/versions.ts";
import { versionPageData } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { CardSection } from "../components/card-section.tsx";
import { ChangelogSection } from "../components/changelog-section.tsx";
import { CheckRecordSection } from "../components/check-record-section.tsx";
import { lockReason } from "../components/lock-texts.ts";
import { ReleaseNotesSection } from "../components/release-notes-section.tsx";
import { SavedDescription, SavedItems, SavedMaterials } from "../components/saved-content.tsx";
import {
  SavedBuild,
  SavedCheckpoints,
  SavedGitTag,
  SavedVersionType,
} from "../components/saved-version.tsx";
import { SavedVersionActions } from "../components/saved-version-steps.tsx";
import { VersionStateBadge } from "../components/state-badge.tsx";
import { CheckProperty, StateProperty } from "../components/state-properties.tsx";
import {
  ProgressProperty,
  ReleaseDateProperty,
  VersionNumberProperty,
} from "../components/version-properties.tsx";
import { useOwnerUrl } from "../edit.ts";
import { linkedFiles, listMaterials, loadTree, withProject } from "../load.server.ts";
import { submitResult } from "../submit.server.ts";
import type { SubmitResult } from "../submit-result.ts";
import { Page } from "../ui/page.tsx";
import {
  PageHeader,
  PageHeaderBar,
  PageHeaderId,
  PageHeaderParent,
  PageHeaderTitle,
} from "../ui/page-header.tsx";
import { PropertyAside, PropertyList } from "../ui/property-list.tsx";
import { applyVersionRequest } from "../version.server.ts";
import type { VersionRequest } from "../version-request.ts";

/** 取出发布的时间、版本说明和变更记录的路径, 没发布是 null; changelog 是 null 时文件不在 */
function releaseOf({ row, notes, changelog, path }: VersionDetail) {
  if (row.released_at === null) return null;
  // 文件不在时 changelog 是空的, path 换成了 version.json
  return { at: row.released_at, notes, changelog: changelog.length > 0 ? path : null };
}

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const detail = versionDetail(project, args.params.version ?? "");
    const { row, goal, build, tag, gates, materials } = detail;
    const criteria = listVersionCriteria(project, row.id).items;
    const { cards, checkRecords, release } = versionPageData(project, row.id);
    return {
      id: row.id,
      number: row.number,
      label: versionLabel(row),
      type: row.type,
      state: versionState(row),
      release: releaseOf(detail),
      previous: release?.previous ?? null,
      build: build ?? "",
      tag: tag ?? "",
      goal: goal ?? "",
      cards,
      criteria,
      files: linkedFiles({ items: criteria }),
      checkRecords,
      gates,
      materials: listMaterials(materials),
      access: versionAccess(row),
      checkAccess: checkRecordAccess(project, "version", row.id),
      mergeOptions: mergeOptions(project, row.id),
      seen: seenOf(project, "version", row.id),
      tree: loadTree(project, args.params),
    };
  });
}

/** 在版本页上做的几步操作都提交到这里 */
export function action(args: ActionFunctionArgs) {
  return withProject(args, async (project) => {
    const request: VersionRequest = await args.request.json();
    return submitResult(
      () => applyVersionRequest(project, args.params.version ?? "", request),
      project.root,
    );
  });
}

/** 合并、删除以后不重读这一页: 版本已经没了, 会先换成错误页再去别的页 */
export function shouldRevalidate({
  json,
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs): boolean {
  const what = (json as VersionRequest | undefined)?.what;
  const gone =
    (what === "merge" || what === "remove") && (actionResult as SubmitResult).kind === "done";
  return gone ? false : defaultShouldRevalidate;
}

export default function VersionPage() {
  const {
    id,
    number,
    label,
    type,
    state,
    release,
    previous,
    build,
    tag,
    goal,
    cards,
    criteria,
    files,
    checkRecords,
    gates,
    materials,
    access,
    checkAccess,
    mergeOptions,
    seen,
  } = useLoaderData<typeof loader>();
  const owner = { kind: "version", id } as const;
  const url = useOwnerUrl(owner);
  const projectUrl = useOwnerUrl({ kind: "project" });
  const stepped = { id, type, previous, mergeOptions, seen };
  const ended = cards.filter((card) => TERMINAL_STATES.includes(card.state)).length;
  return (
    // 换一个版本时全部重来, 没保存的、展开的不带过去
    <Fragment key={id}>
      <Page>
        <title>{label}</title>
        <PageHeader>
          <PageHeaderBar>
            <PageHeaderId
              parent={<PageHeaderParent to={projectUrl}>{t("web.page.project")}</PageHeaderParent>}
            >
              {label}
            </PageHeaderId>
            <SavedVersionActions {...stepped} />
          </PageHeaderBar>
          <PageHeaderTitle note={release ? id : undefined} lock={lockReason(access)}>
            {label}
          </PageHeaderTitle>
          <SavedDescription target={{ ...owner, field: "goal" }} value={goal} access={access} />
        </PageHeader>
        {release?.notes && <ReleaseNotesSection notes={release.notes} />}
        {release && <ChangelogSection owner={url} path={release.changelog} />}
        <CardSection cards={cards} canPick={state === "open"} />
        <SavedItems owner={owner} items={criteria} files={files} access={access} />
        <CheckRecordSection
          owner={url}
          records={checkRecords}
          canAdd={checkAccess.can === "all"}
          lock={lockReason(checkAccess)}
        />
        <SavedCheckpoints
          version={id}
          gates={gates}
          lock={release ? t("web.lock.released") : undefined}
        />
        <SavedMaterials owner={owner} materials={materials} access={{ can: "all" }} />
      </Page>
      <PropertyAside>
        <PropertyList>
          <StateProperty>
            <VersionStateBadge state={state} />
          </StateProperty>
          {seen.assignment && (
            <CheckProperty assignment={seen.assignment} verified={state === "verified"} />
          )}
          {!release && (
            <SavedVersionType
              version={id}
              type={type}
              hasStory={cards.some((card) => card.type === "story")}
            />
          )}
          <VersionNumberProperty number={number} />
          {release ? (
            <ReleaseDateProperty at={release.at} />
          ) : (
            <ProgressProperty ended={ended} total={cards.length} />
          )}
          <SavedBuild version={id} build={build} />
          <SavedGitTag version={id} tag={tag} />
        </PropertyList>
      </PropertyAside>
    </Fragment>
  );
}
