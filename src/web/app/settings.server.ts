import type { Overrides } from "#core/domain/permissions.ts";
import {
  changeSettings,
  projectLanguage,
  projectPlatform,
  resetLevels,
  type SettingsChanges,
} from "#core/services/config.ts";
import type { Ctx } from "#core/services/context.ts";
import {
  countSyncItems,
  planSkillSync,
  type SyncPlan,
  syncIfUnchanged,
} from "#core/services/skills.ts";
import type { Changed, Done } from "#core/services/unchanged.ts";
import { changeWeb } from "#core/services/web.ts";
import type { PlannedSkills, SettingsRequest } from "./settings-request.ts";

// 在设置页上改一项: 调对应的用例

/** 用现在的项目语言和平台算出更新 skill 的方案, 说明文件不能写就抛错 */
function planSkills(project: Pick<Ctx, "root" | "home">): PlannedSkills {
  const plan = planSkillSync(project.root, projectLanguage(project), projectPlatform(project));
  return { plan, count: countSyncItems(plan.platforms) };
}

/** 执行一次提交, id 是项目的编号; 只有恢复默认、更新 skill 先比对, 别的以后点的为准 */
export function applySettingsRequest(
  { root, home, id }: Pick<Ctx, "root" | "home"> & { id: string },
  request: SettingsRequest,
): Done<unknown> | Changed<Overrides | SyncPlan> {
  const change = (changes: Partial<SettingsChanges>): Done<unknown> => ({
    kind: "done",
    value: changeSettings(home, id, { levels: {}, languages: {}, ...changes }),
  });
  switch (request.what) {
    case "projectLanguage":
      return change({ languages: { project: request.language } });
    case "outputLanguage":
      return change({ languages: { output: request.language } });
    case "platform":
      return change({ platform: request.platform });
    case "appearance":
      return { kind: "done", value: changeWeb(home, { appearance: request.appearance }) };
    case "editor":
      return { kind: "done", value: changeWeb(home, { editor: request.editor }) };
    case "level":
      return change({ levels: { [request.command]: request.level } });
    case "resetLevels":
      return resetLevels(home, id, request.seen);
    case "planSkills":
      return { kind: "done", value: planSkills({ root, home }) };
    case "updateSkills":
      return syncIfUnchanged(planSkills({ root, home }).plan, request.seen);
  }
}
