import type { ConfigurableCommand, Level, Overrides } from "#core/domain/permissions.ts";
import type { PlatformChoice } from "#core/domain/platform.ts";
import type { SyncPlan } from "#core/services/skills.ts";
import type { Appearance, Editor } from "#core/store/schemas/web.ts";
import type { Language } from "#core/utils/i18n.ts";

// 在设置页上改一项时提交什么

/** 描述一次提交, what 是改哪一项 */
export type SettingsRequest =
  | { what: "projectLanguage" | "outputLanguage"; language: Language }
  | { what: "platform"; platform: PlatformChoice }
  | { what: "appearance"; appearance: Appearance }
  | { what: "editor"; editor: Editor }
  | { what: "level"; command: ConfigurableCommand; level: Level }
  /** seen 是页面看到的和默认不同的几条 */
  | { what: "resetLevels"; seen: Overrides }
  /** 只算方案, 不写 */
  | { what: "planSkills" }
  /** seen 是弹框里列出的方案 */
  | { what: "updateSkills"; seen: SyncPlan };

/** 描述算出来的更新 skill 的方案, count 是要更新几项 */
export type PlannedSkills = { plan: SyncPlan; count: number };
