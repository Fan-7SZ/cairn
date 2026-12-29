import { listCards } from "../store/db/cards.ts";
import { now } from "../utils/time.ts";
import { type BoxGroup, inboxGroups } from "./box.ts";
import type { Ctx } from "./context.ts";
import { projectInfo } from "./project.ts";
import { changeProjectWeb, loadProjectWeb } from "./web.ts";

// 网页的收件箱: 有没有新来的卡片, 记下打开的时间

/** 判断上次打开收件箱以后有没有新来的卡片, 从没打开过的都算新来的 */
export function hasNewCards(ctx: Ctx): boolean {
  const { inboxOpenedAt } = loadProjectWeb(ctx.home, projectInfo(ctx).id);
  return listCards(ctx.db, { state: "inbox" }).some(
    (card) => inboxOpenedAt === undefined || card.created_at > inboxOpenedAt,
  );
}

/** 打开收件箱, 返回按分组分段的卡片; 有新来的才记下时间 */
export function openInbox(ctx: Ctx): BoxGroup[] {
  // 时间在读之前取, 读完到写入之间新来的不能算看过
  const openedAt = now();
  const isNew = hasNewCards(ctx);
  const groups = inboxGroups(ctx);
  if (isNew) changeProjectWeb(ctx.home, projectInfo(ctx).id, { inboxOpenedAt: openedAt });
  return groups;
}
