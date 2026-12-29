import { z } from "zod";
import type { GateItem } from "../../domain/gates.ts";
import { readJson, writeJson } from "../json.ts";
import { Text } from "./common.ts";

/** 描述一个检查点 */
export const GateItemSchema = z.strictObject({
  item: Text,
  check: z.boolean(),
});

/** 描述 gates.json 的格式 */
const GatesFileSchema = z.strictObject({
  gates: z.array(GateItemSchema),
});

export function readGates(file: string): GateItem[] {
  return readJson(file, GatesFileSchema).gates;
}

export function writeGates(file: string, gates: GateItem[]): void {
  writeJson(file, GatesFileSchema, { gates });
}

/** 描述 gate-template.json 的格式 */
const TemplateFileSchema = z.strictObject({
  global: z.array(Text),
});

export function readGateTemplate(file: string): string[] {
  return readJson(file, TemplateFileSchema).global;
}

export function writeGateTemplate(file: string, global: string[]): void {
  writeJson(file, TemplateFileSchema, { global });
}
