import { z } from "zod";
import { readJson, writeJson } from "../json.ts";
import { ItemSchema, MaterialSchema } from "./common.ts";

/** 描述 version.json 的格式 */
export const VersionSchema = z.strictObject({
  goal: z.string().optional(),
  criteria: z.array(ItemSchema).optional(),
  build: z.string().optional(),
  tag: z.string().optional(),
  materials: z.array(MaterialSchema).optional(),
});
export type Version = z.infer<typeof VersionSchema>;

export function readVersion(file: string): Version {
  return readJson(file, VersionSchema);
}

export function writeVersion(file: string, version: Version): void {
  writeJson(file, VersionSchema, version);
}
