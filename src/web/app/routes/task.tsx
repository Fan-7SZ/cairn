import { Fragment } from "react";
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  type ShouldRevalidateFunctionArgs,
  useLoaderData,
} from "react-router";
import { checkRecordsOf } from "#core/services/check-records.ts";
import { listOpenDependents, listStartedDependents } from "#core/services/related.ts";
import { taskDetail, taskGaps } from "#core/services/tasks.ts";
import { seenOf } from "#core/services/unchanged.ts";
import { CheckRecordSection } from "../components/check-record-section.tsx";
import { ConclusionSection } from "../components/conclusion-section.tsx";
import { HistorySection } from "../components/history-section.tsx";
import { lockReason } from "../components/lock-texts.ts";
import {
  SavedDescription,
  SavedItems,
  SavedMaterials,
  SavedTitle,
} from "../components/saved-content.tsx";
import { SavedTaskActions } from "../components/saved-task-steps.tsx";
import { TaskDocsSection } from "../components/task-docs-section.tsx";
import { TaskProperties } from "../components/task-properties.tsx";
import { useOwnerUrl } from "../edit.ts";
import { loadTree, withProject } from "../load.server.ts";
import { submitResult } from "../submit.server.ts";
import type { SubmitResult } from "../submit-result.ts";
import { applyTaskRequest, taskContent } from "../task.server.ts";
import type { TaskRequest } from "../task-request.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader, PageHeaderBar, PageHeaderId, PageHeaderParent } from "../ui/page-header.tsx";
import { PropertyAside, PropertyList } from "../ui/property-list.tsx";

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const detail = taskDetail(project, args.params.task ?? "");
    const { row, history } = detail;
    return {
      ...taskContent(project, detail),
      checkRecords: checkRecordsOf(project, "task", row.id),
      history,
      gaps: taskGaps(project, row.id),
      openDependents: listOpenDependents(project, row.id),
      startedDependents: listStartedDependents(project, row.id),
      seen: seenOf(project, "task", row.id),
      tree: loadTree(project, args.params),
    };
  });
}

/** 在 Task 页上做的几步操作都提交到这里 */
export function action(args: ActionFunctionArgs) {
  return withProject(args, async (project) => {
    const request: TaskRequest = await args.request.json();
    return submitResult(
      () => applyTaskRequest(project, args.params.task ?? "", request),
      project.root,
    );
  });
}

/** 删掉以后不重读这一页: Task 已经没了, 会先换成错误页再去卡片页 */
export function shouldRevalidate({
  json,
  actionResult,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs): boolean {
  const removed =
    (json as TaskRequest | undefined)?.what === "remove" &&
    (actionResult as SubmitResult).kind === "done";
  return removed ? false : defaultShouldRevalidate;
}

export default function TaskPage() {
  const task = useLoaderData<typeof loader>();
  const {
    id,
    state,
    card,
    title,
    description,
    handoff,
    implementation,
    materials,
    verification,
    files,
    checkRecords,
    history,
    access,
    gaps,
    openDependents,
    startedDependents,
    seen,
  } = task;
  const owner = { kind: "task", id } as const;
  const url = useOwnerUrl(owner);
  const stepped = { id, state, gaps, seen };
  const cardUrl = useOwnerUrl({ kind: "card", id: card });
  return (
    // 换一个 Task 时全部重来, 没保存的、展开的不带过去
    <Fragment key={id}>
      <Page>
        <title>{`${id} ${title}`}</title>
        <PageHeader>
          <PageHeaderBar>
            <PageHeaderId parent={<PageHeaderParent to={cardUrl}>{card}</PageHeaderParent>}>
              {id}
            </PageHeaderId>
            <SavedTaskActions
              {...stepped}
              openDependents={openDependents}
              startedDependents={startedDependents}
            />
          </PageHeaderBar>
          <SavedTitle target={{ ...owner, field: "title" }} value={title} access={access} />
          <SavedDescription
            target={{ ...owner, field: "description" }}
            value={description}
            access={access}
          />
        </PageHeader>
        <ConclusionSection state={state} rows={history} />
        <TaskDocsSection owner={url} handoff={handoff} implementation={implementation} />
        <SavedMaterials owner={owner} materials={materials} access={access} />
        <SavedItems owner={owner} items={verification} files={files} access={access} />
        <CheckRecordSection
          owner={url}
          records={checkRecords}
          canAdd={access.can === "all"}
          lock={lockReason(access)}
        />
        <HistorySection kind="task" rows={history} />
      </Page>
      <PropertyAside>
        <PropertyList>
          <TaskProperties task={task} />
        </PropertyList>
      </PropertyAside>
    </Fragment>
  );
}
