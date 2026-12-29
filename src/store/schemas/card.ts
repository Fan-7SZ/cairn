import { z } from "zod";
import { readJson, writeJson } from "../json.ts";
import { ItemSchema, MaterialSchema, Text } from "./common.ts";

/** 描述 card.json 的格式 */
export const CardSchema = z.strictObject({
  title: Text,
  description: z.string().optional(),
  materials: z.array(MaterialSchema).optional(),
  acceptance: z.array(ItemSchema).optional(),
});
export type Card = z.infer<typeof CardSchema>;

export function readCard(file: string): Card {
  return readJson(file, CardSchema);
}

export function writeCard(file: string, card: Card): void {
  writeJson(file, CardSchema, card);
}
