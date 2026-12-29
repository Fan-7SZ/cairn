import { Fragment } from "react";
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  redirect,
  useLoaderData,
} from "react-router";
import { cardDetail, cardGaps, preparePick } from "#core/services/cards.ts";
import { checkRecordsOf } from "#core/services/check-records.ts";
import { dropImpact } from "#core/services/related.ts";
import { CAN_ADD_TASKS } from "#core/services/tasks.ts";
import { seenOf } from "#core/services/unchanged.ts";
import { applyCardRequest, cardContent } from "../card.server.ts";
import type { CardRequest } from "../card-request.ts";
import { canDoCardStep } from "../components/card-actions.tsx";
import { CardProperties } from "../components/card-properties.tsx";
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
import { SavedCardActions } from "../components/saved-steps.tsx";
import { SavedTasks } from "../components/saved-tasks.tsx";
import { useOwnerUrl } from "../edit.ts";
import { loadTree, withProject } from "../load.server.ts";
import { submitResult } from "../submit.server.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader, PageHeaderBar, PageHeaderId } from "../ui/page-header.tsx";
import { PropertyAside, PropertyList } from "../ui/property-list.tsx";

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const detail = cardDetail(project, args.params.card ?? "");
    const { row, history } = detail;
    // 收件箱里的卡只在收件箱页看
    if (row.state === "inbox") throw redirect(`/${args.params.project}/inbox/${row.id}`);
    return {
      ...cardContent(project, detail),
      checkRecords: checkRecordsOf(project, "card", row.id),
      canAddTasks: CAN_ADD_TASKS.includes(row.state),
      history,
      gaps: cardGaps(project, row.id),
      impact: dropImpact(project, row.id),
      // 不能挑时读选项会抛错
      pickOptions: canDoCardStep("pick", row.state, row.type)
        ? preparePick(project, row.id, {}).options
        : null,
      seen: seenOf(project, "card", row.id),
      tree: loadTree(project, args.params),
    };
  });
}

/** 在卡片页上做的几步操作都提交到这里 */
export function action(args: ActionFunctionArgs) {
  return withProject(args, async (project) => {
    const request: CardRequest = await args.request.json();
    return submitResult(
      () => applyCardRequest(project, args.params.card ?? "", request),
      project.root,
    );
  });
}

export default function CardPage() {
  const card = useLoaderData<typeof loader>();
  const {
    id,
    type,
    state,
    version,
    title,
    description,
    materials,
    acceptance,
    files,
    checkRecords,
    tasks,
    canAddTasks,
    history,
    access,
    gaps,
    impact,
    pickOptions,
    seen,
  } = card;
  const owner = { kind: "card", id } as const;
  const url = useOwnerUrl(owner);
  const lock = lockReason(access);
  const seenCard = { id, type, state, seen };
  return (
    // 换一张卡片时全部重来, 没保存的、展开的不带过去
    <Fragment key={id}>
      <Page>
        <title>{`${id} ${title}`}</title>
        <PageHeader>
          <PageHeaderBar>
            <PageHeaderId>{id}</PageHeaderId>
            <SavedCardActions
              {...seenCard}
              version={version}
              tasks={tasks}
              impact={impact}
              gaps={gaps}
              pickOptions={pickOptions}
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
        <SavedMaterials owner={owner} materials={materials} access={access} />
        {type !== "spike" && (
          <>
            <SavedItems owner={owner} items={acceptance} files={files} access={access} />
            <CheckRecordSection
              owner={url}
              records={checkRecords}
              canAdd={access.can === "all"}
              lock={lock}
            />
            <SavedTasks tasks={tasks} canAdd={canAddTasks} lock={lock} />
          </>
        )}
        <HistorySection kind="card" rows={history} />
      </Page>
      <PropertyAside>
        <PropertyList>
          <CardProperties card={card} />
        </PropertyList>
      </PropertyAside>
    </Fragment>
  );
}
