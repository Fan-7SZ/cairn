import { z } from "zod";
import { t } from "../../utils/i18n.ts";
import { readJson, writeJson } from "../json.ts";
import { MaterialSchema, Text } from "./common.ts";

/** 描述 project.json 的格式 */
export const ProjectSchema = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{8}$/, { error: () => t("common.json.invalidProjectId") }),
  title: Text,
  description: Text,
  materials: z.array(MaterialSchema),
});
export type Project = z.infer<typeof ProjectSchema>;

/** 描述 project edit 能改的字段 */
export const ProjectEditSchema = ProjectSchema.omit({ id: true });
export type ProjectEdit = z.infer<typeof ProjectEditSchema>;

export function readProject(file: string): Project {
  return readJson(file, ProjectSchema);
}

export function writeProject(file: string, project: Project): void {
  writeJson(file, ProjectSchema, project);
}
