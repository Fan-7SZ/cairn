import { readFileSync } from "node:fs";
import writeFileAtomic from "write-file-atomic";
import type { z } from "zod";
import { t } from "../utils/i18n.ts";

// JSON 文件的读写和格式报错

/** 描述 JSON 文件里的一处问题, 整个文件读不出来时没有 field */
export type JsonProblem = { field?: string; message: string };

/** 描述 JSON 文件读不出来或格式不对的错误 */
export class JsonFileError extends Error {
  readonly file: string;
  readonly details: JsonProblem[];

  constructor(file: string, details: JsonProblem[]) {
    const lines = details.map((problem) => `  ${problemLine(problem)}`);
    super(`${t("common.invalidFile", { file })}:\n${lines.join("\n")}`);
    this.name = "JsonFileError";
    this.file = file;
    this.details = details;
  }

  /** 返回每一处问题写成一行的样子 */
  get problems(): string[] {
    return this.details.map(problemLine);
  }
}

function problemLine({ field, message }: JsonProblem): string {
  return field ? `${field}: ${message}` : message;
}

/** 返回 zod 的类型名在报错里的说法, 不认识的原样返回 */
function typeName(expected: string): string {
  switch (expected) {
    case "string":
      return t("common.json.type.string");
    case "number":
      return t("common.json.type.number");
    case "boolean":
      return t("common.json.type.boolean");
    case "array":
      return t("common.json.type.list");
    case "object":
    case "record":
      return t("common.json.type.object");
    default:
      return expected;
  }
}

// 把 zod 报错的路径拼成可读的位置
function where(path: PropertyKey[]): string {
  return path
    .map((key) =>
      typeof key === "number" ? t("common.json.item", { number: key + 1 }) : String(key),
    )
    .join(" ");
}

function what(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case "invalid_type":
      return issue.input === undefined
        ? t("common.json.required")
        : t("common.json.shouldBe", { type: typeName(issue.expected) });
    case "too_small":
      return issue.origin === "string" ? t("common.json.empty") : issue.message;
    case "unrecognized_keys":
      return t("common.json.unknownField", { keys: issue.keys.join(", ") });
    case "invalid_key":
      return issue.issues[0]?.message ?? issue.message;
    default:
      return issue.message;
  }
}

function describe(issue: z.core.$ZodIssue): JsonProblem {
  const field = where(issue.path);
  return { ...(field && { field }), message: what(issue) };
}

/** 读出 JSON 文件并按 schema 校验, 不对就抛错 */
export function readJson<S extends z.ZodType>(file: string, schema: S): z.output<S> {
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
    throw new JsonFileError(file, [
      { message: missing ? t("common.json.fileNotFound") : String(error) },
    ]);
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new JsonFileError(file, [
      { message: t("common.json.invalidJson", { message: (error as Error).message }) },
    ]);
  }

  const result = schema.safeParse(data, { reportInput: true });
  if (!result.success) {
    throw new JsonFileError(file, result.error.issues.map(describe));
  }
  return result.data;
}

/** 按 schema 校验后写入 JSON 文件, 不对就抛错 */
export function writeJson<S extends z.ZodType>(file: string, schema: S, data: z.input<S>): void {
  const result = schema.safeParse(data, { reportInput: true });
  if (!result.success) {
    throw new JsonFileError(file, result.error.issues.map(describe));
  }
  writeFileAtomic.sync(file, `${JSON.stringify(result.data, null, 2)}\n`);
}
