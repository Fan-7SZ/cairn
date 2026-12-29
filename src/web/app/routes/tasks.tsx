import { homedir } from "node:os";
import { type LoaderFunctionArgs, useLoaderData } from "react-router";
import { listFocusVersions } from "#core/services/focus.ts";
import { taskDetail } from "#core/services/tasks.ts";
import { loadPreviewWidth } from "#core/services/web.ts";
import { listTaskRows } from "#core/services/web-lists.ts";
import { t } from "#core/utils/i18n.ts";
import { ListPage } from "../components/list-page.tsx";
import { TaskPreview } from "../components/task-preview.tsx";
import { TaskTable } from "../components/task-table.tsx";
import { hasEnded } from "../list-view.ts";
import { loadPreview, withProject } from "../load.server.ts";
import { taskContent } from "../task.server.ts";
import { taskShape } from "../task-list.ts";

/** 读出 Task 的行、正在预览的 Task, 和筛选要列的聚焦的版本 */
export function loader(args: LoaderFunctionArgs) {
  return withProject(args, (project) => ({
    rows: listTaskRows(project, hasEnded(new URL(args.request.url).searchParams)),
    focused: listFocusVersions(project)
      .filter(({ focused }) => focused)
      .map(({ id }) => id),
    preview: loadPreview(args, (id) => taskContent(project, taskDetail(project, id))),
    previewWidth: loadPreviewWidth(homedir()),
  }));
}

export default function TasksPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <ListPage
      title={t("web.page.tasks")}
      shape={taskShape(data)}
      rows={data.rows}
      empty={t("web.lists.noTasks")}
      noMatch={t("web.lists.noMatchedTasks")}
      preview={data.preview}
      previewWidth={data.previewWidth}
      renderPreview={(task, onClose) => <TaskPreview task={task} onClose={onClose} />}
    >
      {(grouped) => <TaskTable {...grouped} />}
    </ListPage>
  );
}
