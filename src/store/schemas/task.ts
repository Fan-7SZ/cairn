import { z } from "zod";
import { readJson, writeJson } from "../json.ts";
import { ItemSchema, MaterialSchema, Text } from "./common.ts";

/** 描述 task.json 的格式 */
export const TaskSchema = z.strictObject({
  title: Text,
  description: z.string().optional(),
  materials: z.array(MaterialSchema).optional(),
  verification: z.array(ItemSchema).optional(),
});
export type Task = z.infer<typeof TaskSchema>;

export function readTask(file: string): Task {
  return readJson(file, TaskSchema);
}

export function writeTask(file: string, task: Task): void {
  writeJson(file, TaskSchema, task);
}
