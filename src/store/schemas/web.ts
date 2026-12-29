import { z } from "zod";
import { t } from "../../utils/i18n.ts";
import { readJson, writeJson } from "../json.ts";
import { Text } from "./common.ts";

const RecentProjectSchema = z.strictObject({
  id: Text,
  title: Text,
  path: z.string(), // 项目文件夹的绝对路径
  openedAt: z.string(),
});
export type RecentProject = z.infer<typeof RecentProjectSchema>;

const AppearanceSchema = z.enum(["system", "light", "dark"], {
  error: () => t("common.json.invalidAppearance"),
});
export type Appearance = z.infer<typeof AppearanceSchema>;

const EditorSchema = z.enum(["system", "vscode"], {
  error: () => t("common.json.invalidEditor"),
});
/** 描述用哪个编辑器打开文字文件, system 是系统的文本编辑器 */
export type Editor = z.infer<typeof EditorSchema>;

/** 描述用户目录里所有项目共用的 web.json 的格式 */
export const WebSchema = z.strictObject({
  recent: z.array(RecentProjectSchema).optional(),
  appearance: AppearanceSchema.optional(),
  editor: EditorSchema.optional(),
  sidebarCollapsed: z.boolean().optional(), // 没写就是展开
  previewWidth: z.number().optional(), // 卡片、Task 列表右边的预览占两栏的百分之几, 没写就是一半
  inboxWidth: z.number().optional(), // 收件箱右边一栏占两栏的百分之几, 没写就是一半
});
export type Web = z.infer<typeof WebSchema>;

export function readWeb(file: string): Web {
  return readJson(file, WebSchema);
}

export function writeWeb(file: string, web: Web): void {
  writeJson(file, WebSchema, web);
}

/** 描述用户目录里一个项目的 web.json 的格式 */
export const ProjectWebSchema = z.strictObject({
  hiddenVersions: z.array(Text).optional(), // 取消聚焦的版本的编号, 没写就是都聚焦
  inboxOpenedAt: z.string().optional(), // 上次打开收件箱的时间
});
export type ProjectWeb = z.infer<typeof ProjectWebSchema>;

export function readProjectWeb(file: string): ProjectWeb {
  return readJson(file, ProjectWebSchema);
}

export function writeProjectWeb(file: string, web: ProjectWeb): void {
  writeJson(file, ProjectWebSchema, web);
}
