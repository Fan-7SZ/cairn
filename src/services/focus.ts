import { sortVersions, type VersionType } from "../domain/version.ts";
import type { Db } from "../store/db/db.ts";
import { listVersions, type VersionRow } from "../store/db/versions.ts";
import { JsonFileError } from "../store/json.ts";
import { versionPaths } from "../store/paths.ts";
import { readVersion } from "../store/schemas/version.ts";
import type { Ctx } from "./context.ts";
import { projectInfo } from "./project.ts";
import { changeProjectWeb, loadProjectWeb } from "./web.ts";

// 网页上聚焦的版本: 列出、勾选和取消, 只能选没发布的

/** 描述一个没发布的版本, 和它聚不聚焦 */
export type FocusVersion = { id: string; type: VersionType; goal?: string; focused: boolean };

/** 列出没发布的版本, 从新到旧 */
function unreleasedVersions(db: Db): VersionRow[] {
  return sortVersions(listVersions(db)).filter((version) => version.released_at === null);
}

/** 读出版本的目标, version.json 坏了和没写目标一样 */
function goalOf({ root }: Ctx, id: string): string | undefined {
  try {
    return readVersion(versionPaths(root, id).json).goal;
  } catch (error) {
    if (error instanceof JsonFileError) return undefined;
    throw error;
  }
}

/** 返回没聚焦的版本的编号; 没发布的都取消了就清空记录, 回到全部聚焦 */
export function hiddenVersionIds(ctx: Ctx): Set<string> {
  const { id } = projectInfo(ctx);
  const saved = loadProjectWeb(ctx.home, id).hiddenVersions ?? [];
  // 记录里已经发布的不算: 发布了的一直看得到
  const unreleased = unreleasedVersions(ctx.db).map((version) => version.id);
  const hidden = unreleased.filter((version) => saved.includes(version));
  if (hidden.length > 0 && hidden.length === unreleased.length) {
    changeProjectWeb(ctx.home, id, { hiddenVersions: [] });
    return new Set();
  }
  return new Set(hidden);
}

/** 列出没发布的版本和它们聚不聚焦, 从新到旧 */
export function listFocusVersions(ctx: Ctx): FocusVersion[] {
  const hidden = hiddenVersionIds(ctx);
  return unreleasedVersions(ctx.db).map(({ id, type }) => ({
    id,
    type,
    goal: goalOf(ctx, id),
    focused: !hidden.has(id),
  }));
}

/** 勾选或取消一个版本, 取消的是最后一个就回到全部聚焦 */
export function changeFocus(ctx: Ctx, version: string, focused: boolean): void {
  const { id } = projectInfo(ctx);
  const saved = loadProjectWeb(ctx.home, id).hiddenVersions ?? [];
  const others = saved.filter((each) => each !== version);
  changeProjectWeb(ctx.home, id, { hiddenVersions: focused ? others : [...others, version] });
  hiddenVersionIds(ctx);
}
