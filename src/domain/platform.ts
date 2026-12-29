import { t } from "../utils/i18n.ts";

// 项目能选的平台, 它们的显示名、skill 目录和说明文件名

/** 列出有 skill 和说明文件的平台, 按选项的顺序 */
export const PLATFORMS = ["claude", "codex", "dsh", "antigravity", "agents"] as const;

/** 描述有 skill 和说明文件的平台 */
export type Platform = (typeof PLATFORMS)[number];

/** 列出能选的平台, 按选项的顺序, 不使用排在最后 */
export const PLATFORM_CHOICES = [...PLATFORMS, "none"] as const;

/** 描述选的平台, none 是不使用 */
export type PlatformChoice = (typeof PLATFORM_CHOICES)[number];

/** 返回平台的显示名 */
export function platformName(platform: PlatformChoice): string {
  switch (platform) {
    case "claude":
      return t("common.platform.claude");
    case "codex":
      return t("common.platform.codex");
    case "dsh":
      return t("common.platform.dsh");
    case "antigravity":
      return t("common.platform.antigravity");
    case "agents":
      return t("common.platform.agents");
    case "none":
      return t("common.platform.none");
  }
}

/** 返回平台的 skill 目录 */
export function skillsDirOf(platform: Platform): string {
  switch (platform) {
    case "claude":
      return ".claude/skills";
    case "codex":
      return ".agents/skills";
    case "dsh":
      return ".dsh/skills";
    case "antigravity":
      return ".agents/skills";
    case "agents":
      return ".agents/skills";
  }
}

/** 返回平台的说明文件名 */
export function guideFileOf(platform: Platform): string {
  switch (platform) {
    case "claude":
      return "CLAUDE.md";
    case "codex":
      return "AGENTS.md";
    case "dsh":
      return "AGENTS.md";
    case "antigravity":
      return "AGENTS.md";
    case "agents":
      return "AGENTS.md";
  }
}
