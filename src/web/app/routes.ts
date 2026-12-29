import { index, layout, prefix, type RouteConfig, route } from "@react-router/dev/routes";

// 所有页面的地址

/** 返回从一个页面打开文档的地址, 几个页面共用一个文件, 用 owner 区分 */
function docRoute(owner: string) {
  return route("doc", "routes/doc.tsx", { id: `${owner}-doc` });
}

/** 列出一个页面下核对记录的地址: 加一轮、看、编辑 */
function checkRoutes(owner: string) {
  return prefix("checks", [
    route("new", "routes/new-check.tsx", { id: `${owner}-new-check` }),
    route(":file", "routes/check.tsx", { id: `${owner}-check` }),
    route(":file/edit", "routes/edit-check.tsx", { id: `${owner}-edit-check` }),
  ]);
}

export default [
  index("routes/open-project.tsx"),
  route("open-file", "routes/open-file.tsx"),
  route("save-layout", "routes/save-layout.tsx"),
  route("image", "routes/image.tsx"),
  route("choose-folder", "routes/choose-folder.tsx"),
  route("open-folder", "routes/open-folder.tsx"),
  route("open-new-folder", "routes/open-new-folder.tsx"),
  route("new-project", "routes/new-project.tsx"),
  route("guide", "routes/guide.tsx"),
  route(":project", "routes/project-layout.tsx", [
    layout("routes/project-content.tsx", [
      index("routes/overview.tsx"),
      route("inbox/:card?", "routes/inbox.tsx"),
      route("pool", "routes/pool.tsx"),
      route("settings", "routes/settings.tsx"),
      ...prefix("project", [index("routes/project.tsx"), docRoute("project")]),
      ...prefix("cards/:card", [
        index("routes/card.tsx"),
        docRoute("card"),
        ...checkRoutes("card"),
      ]),
      ...prefix("tasks", [
        index("routes/tasks.tsx"),
        ...prefix(":task", [index("routes/task.tsx"), docRoute("task"), ...checkRoutes("task")]),
      ]),
      ...prefix("versions/:version", [
        index("routes/version.tsx"),
        docRoute("version"),
        ...checkRoutes("version"),
      ]),
      route("*", "routes/not-found.tsx"),
    ]),
    route("edit", "routes/edit.tsx"),
    route("choose-file", "routes/choose-file.tsx"),
    route("objects", "routes/objects.tsx"),
    route("epic-candidates", "routes/epic-candidates.tsx"),
    route("search", "routes/search.tsx"),
    route("focus", "routes/focus.tsx"),
    route("new-card", "routes/new-card.tsx"),
    route("new-version", "routes/new-version.tsx"),
  ]),
] satisfies RouteConfig;
