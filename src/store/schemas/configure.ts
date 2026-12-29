import { z } from "zod";
import {
  CONFIGURABLE_COMMANDS,
  type ConfigurableCommand,
  LEVELS,
  levelsOf,
} from "../../domain/permissions.ts";
import { PLATFORM_CHOICES } from "../../domain/platform.ts";
import { t } from "../../utils/i18n.ts";
import { readJson, writeJson } from "../json.ts";

/** 返回档位不合法时的报错 */
function badLevel(): string {
  return t("common.json.invalidLevel");
}

/** 返回语言不合法时的报错 */
function badLanguage(): string {
  return t("common.json.invalidLanguage");
}

/** 返回平台不合法时的报错 */
function badPlatform(): string {
  return t("common.json.invalidPlatform");
}

/** 描述 configure.json 里的语言 */
const LanguageSchema = z.enum(["en", "zh-CN"], { error: badLanguage });

/** 描述项目的 configure.json 的格式 */
export const ConfigureSchema = z.strictObject({
  language: LanguageSchema.optional(),
  platform: z.enum(PLATFORM_CHOICES, { error: badPlatform }).optional(),
  commands: z
    .partialRecord(z.enum(CONFIGURABLE_COMMANDS), z.enum(LEVELS, { error: badLevel }))
    .superRefine((commands, ctx) => {
      for (const [command, level] of Object.entries(commands)) {
        if (level !== undefined && !levelsOf(command as ConfigurableCommand).includes(level)) {
          ctx.addIssue({ code: "custom", message: badLevel(), path: [command], input: level });
        }
      }
    })
    .optional(),
});
export type Configure = z.infer<typeof ConfigureSchema>;

export function readConfigure(file: string): Configure {
  return readJson(file, ConfigureSchema);
}

export function writeConfigure(file: string, configure: Configure): void {
  writeJson(file, ConfigureSchema, configure);
}

/** 描述用户目录里全局 configure.json 的格式 */
export const GlobalConfigureSchema = z.strictObject({
  language: LanguageSchema.optional(),
});
export type GlobalConfigure = z.infer<typeof GlobalConfigureSchema>;

export function readGlobalConfigure(file: string): GlobalConfigure {
  return readJson(file, GlobalConfigureSchema);
}

export function writeGlobalConfigure(file: string, configure: GlobalConfigure): void {
  writeJson(file, GlobalConfigureSchema, configure);
}
