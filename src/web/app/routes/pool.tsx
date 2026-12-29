import { homedir } from "node:os";
import { type LoaderFunctionArgs, useLoaderData } from "react-router";
import { cardDetail } from "#core/services/cards.ts";
import { epicHeads } from "#core/services/epics.ts";
import { listFocusVersions } from "#core/services/focus.ts";
import { loadPreviewWidth } from "#core/services/web.ts";
import { listPoolRows } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { cardContent } from "../card.server.ts";
import { CardPreview } from "../components/card-preview.tsx";
import { ListPage } from "../components/list-page.tsx";
import { PoolTable } from "../components/pool-table.tsx";
import { hasEnded } from "../list-view.ts";
import { loadPreview, withProject } from "../load.server.ts";
import { poolShape } from "../pool-list.ts";

/** 读出卡片列表页的行、正在预览的卡片, 和筛选要列的分组、聚焦的版本 */
export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => ({
    rows: listPoolRows(project, hasEnded(new URL(args.request.url).searchParams)),
    epics: epicHeads(project.db).map(({ id, name }) => ({ id, name })),
    focused: listFocusVersions(project)
      .filter(({ focused }) => focused)
      .map(({ id }) => id),
    preview: loadPreview(args, (id) => {
      const detail = cardDetail(project, id);
      // 收件箱里的卡只在收件箱页看
      return detail.row.state === "inbox" ? undefined : cardContent(project, detail);
    }),
    previewWidth: loadPreviewWidth(homedir()),
  }));
}

export default function PoolPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <ListPage
      title={t("web.page.pool")}
      shape={poolShape(data)}
      rows={data.rows}
      empty={t("web.project.noCards")}
      noMatch={t("web.lists.noMatchedCards")}
      preview={data.preview}
      previewWidth={data.previewWidth}
      renderPreview={(card, onClose) => <CardPreview card={card} onClose={onClose} />}
    >
      {(grouped) => <PoolTable {...grouped} />}
    </ListPage>
  );
}
