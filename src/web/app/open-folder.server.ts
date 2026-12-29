import { basename } from "node:path";
import { shortPath } from "#core/services/folders.ts";
import type { Opened } from "#core/services/web.ts";
import { t } from "#core/utils/i18n.ts";
import type { ChosenFolder, NewFolder } from "./open-folder.ts";

/** 带上给人看的路径和默认的项目名称 */
function newFolder(home: string, path: string): NewFolder {
  return { path, shownPath: shortPath(home, path), name: basename(path) };
}

/** 把选的文件夹换成页面要显示的, 不存在时抛错 */
export function chosenFolder(home: string, opened: Opened): ChosenFolder {
  switch (opened.kind) {
    case "project":
      return opened;
    case "folder":
      return { kind: "folder", folder: newFolder(home, opened.path) };
    case "worktree":
      return {
        kind: "worktree",
        shownPath: shortPath(home, opened.path),
        main: newFolder(home, opened.main),
      };
    case "missing":
      throw new Error(t("web.openProject.folderNotFound"));
  }
}
