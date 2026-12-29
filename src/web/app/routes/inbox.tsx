import { homedir } from "node:os";
import { useRef } from "react";
import {
  type ActionFunctionArgs,
  type ClientLoaderFunctionArgs,
  type LoaderFunctionArgs,
  redirect,
  replace,
  useLoaderData,
  useOutletContext,
} from "react-router";
import { commitTriage } from "#core/services/box.ts";
import { cardAccess, cardDetail, removeCard } from "#core/services/cards.ts";
import type { ProjectContext } from "#core/services/context.ts";
import { epicHeads } from "#core/services/epics.ts";
import { openInbox } from "#core/services/inbox.ts";
import { listDependents, listOpenDependents, listRelated } from "#core/services/related.ts";
import { runIfUnchanged, seenOf } from "#core/services/unchanged.ts";
import { loadInboxWidth } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import { InboxCard } from "../components/inbox-card.tsx";
import { EmptyInbox, InboxList } from "../components/inbox-list.tsx";
import { RemoveCardDialog } from "../components/state-dialogs.tsx";
import { type InboxRequest, useAccept, useCurrentCard, useRemoval } from "../inbox.ts";
import { listMaterials, withProject } from "../load.server.ts";
import type { NewCardContext } from "../new-card.ts";
import { useDetailWidth } from "../saved-layout.ts";
import { submitResult } from "../submit.server.ts";
import { Page, PageColumns, PageDetail, PageList } from "../ui/page.tsx";
import { PageHeader, PageHeaderTitle } from "../ui/page-header.tsx";

/** 读出右边要显示的一张卡片 */
function readCurrent(project: ProjectContext, id: string) {
  const { row, card, epic } = cardDetail(project, id);
  return {
    id: row.id,
    type: row.type,
    title: card.title,
    description: card.description ?? "",
    materials: listMaterials(card.materials ?? []),
    epic,
    epics: epicHeads(project.db).map(({ id, name }) => ({ id, name })),
    blockedBy: listRelated(project, row.id, "blockedBy"),
    dependents: listDependents(project, row.id),
    links: listRelated(project, row.id, "links"),
    openDependents: listOpenDependents(project, row.id),
    access: cardAccess(row),
    seen: seenOf(project, "card", row.id),
  };
}

export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => {
    const groups = openInbox(project)
      .filter(({ rows }) => rows.length > 0)
      .map(({ epic, rows }) => ({
        epic: epic && { id: epic.id, name: epic.name },
        cards: rows.map(({ id, title, type }) => ({ id, title, type })),
      }));
    const ids = groups.flatMap(({ cards }) => cards.map(({ id }) => id));
    const wanted = args.params.card?.toUpperCase();
    if (wanted === undefined && ids[0]) throw redirect(`/${args.params.project}/inbox/${ids[0]}`);
    // 选中的不在收件箱里时由页面换一张, 它知道原来排在哪
    const id = ids.find((each) => each === wanted);
    return {
      groups,
      card: id === undefined ? undefined : readCurrent(project, id),
      detailWidth: loadInboxWidth(homedir()),
    };
  });
}

/** 已经在这个地址上时, 转到第一张不往浏览器历史里加, 不然后退总是又转回来 */
export async function clientLoader({ request, serverLoader }: ClientLoaderFunctionArgs) {
  try {
    return await serverLoader<typeof loader>();
  } catch (thrown) {
    const to = thrown instanceof Response && thrown.headers.get("location");
    if (to && window.location.pathname === new URL(request.url).pathname) throw replace(to);
    throw thrown;
  }
}

/** 执行一步: 接收是写上类型、移进待办池, 删除连目录一起删 */
function runRequest(project: ProjectContext, request: InboxRequest) {
  switch (request.what) {
    case "accept":
      return commitTriage(project, [{ id: request.id, type: request.type }]);
    case "remove":
      return removeCard(project, request.id);
  }
}

/** 接收、删除一张卡片 */
export function action(args: ActionFunctionArgs) {
  return withProject(args, async (project) => {
    const request: InboxRequest = await args.request.json();
    return submitResult(
      () =>
        runIfUnchanged(project, "card", request.id, request.seen, () =>
          runRequest(project, request),
        ),
      project.root,
    );
  });
}

export default function InboxPage() {
  const { groups, card, ...saved } = useLoaderData<typeof loader>();
  const [detailWidth, setDetailWidth] = useDetailWidth("inbox", saved.detailWidth);
  const layout = useOutletContext<NewCardContext>();
  const order = groups.flatMap(({ cards }) => cards.map(({ id }) => id));
  const { shown, current } = useCurrentCard(card, order);
  const accept = useAccept();
  const removal = useRemoval(shown);
  const currentLink = useRef<HTMLAnchorElement>(null);
  const heading = (
    <>
      <title>{t("web.page.inbox")}</title>
      <PageHeader>
        <PageHeaderTitle>{t("web.page.inbox")}</PageHeaderTitle>
      </PageHeader>
    </>
  );
  if (groups.length === 0) {
    return (
      <Page>
        {heading}
        <EmptyInbox onNewCard={layout.onNewCard} />
      </Page>
    );
  }
  return (
    <PageColumns detailWidth={detailWidth} onDetailWidthChange={setDetailWidth}>
      <PageList>
        {heading}
        <InboxList groups={groups} current={current} currentRef={currentLink} />
      </PageList>
      {shown && (
        // 换一张卡片时全部重来, 没保存的、选了没接收的类型不带过去
        <PageDetail current={shown.id}>
          <InboxCard
            card={shown}
            onAccept={(type) => accept({ id: shown.id, type, seen: shown.seen })}
            onRemove={removal.open}
          />
        </PageDetail>
      )}
      {removal.card && (
        <RemoveCardDialog
          control={{
            ...removal.control,
            // 那张不在了, 打开它的按钮跟着没了, 焦点落到列表里换成的那张
            finalFocus: () => (card?.id === removal.card?.id ? true : currentLink.current),
          }}
          id={removal.card.id}
          dependents={removal.card.openDependents}
          onConfirm={removal.onConfirm}
        />
      )}
    </PageColumns>
  );
}
