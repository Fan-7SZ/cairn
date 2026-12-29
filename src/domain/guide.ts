// 说明文件里 cairn 一节的查找、比较、替换和删除

/** 标记 cairn 一节的开头 */
export const GUIDE_START = "<!-- cairn:start -->";
/** 标记 cairn 一节的结尾 */
export const GUIDE_END = "<!-- cairn:end -->";

/** 描述 cairn 一节的起止行号 */
export type GuideRange = { start: number; end: number };

/** 描述找 cairn 一节的结果 */
export type GuideSection =
  | ({ kind: "found" } & GuideRange)
  | { kind: "none" }
  | { kind: "unclosed" };

function isMarker(line: string, marker: string): boolean {
  return line.trimEnd() === marker;
}

/** 在说明文件全文里找 cairn 一节 */
export function findGuideSection(text: string): GuideSection {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => isMarker(line, GUIDE_START));
  if (start === -1) return { kind: "none" };
  const offset = lines.slice(start + 1).findIndex((line) => isMarker(line, GUIDE_END));
  if (offset === -1) return { kind: "unclosed" };
  return { kind: "found", start, end: start + 1 + offset };
}

/** 把模板按行切开 */
function templateLines(template: string): string[] {
  return (template.endsWith("\n") ? template.slice(0, -1) : template).split("\n");
}

/** 比较 cairn 一节和模板是否一样 */
export function sameGuideSection(text: string, range: GuideRange, template: string): boolean {
  const section = text.split("\n").slice(range.start, range.end + 1);
  return section.join("\n") === templateLines(template).join("\n");
}

/** 把 cairn 一节换成模板 */
export function replaceGuideSection(text: string, range: GuideRange, template: string): string {
  const lines = text.split("\n");
  return [
    ...lines.slice(0, range.start),
    ...templateLines(template),
    ...lines.slice(range.end + 1),
  ].join("\n");
}

/** 删掉 cairn 一节, 两行标记也删, 别的行不动 */
export function removeGuideSection(text: string, range: GuideRange): string {
  const lines = text.split("\n");
  return [...lines.slice(0, range.start), ...lines.slice(range.end + 1)].join("\n");
}

/** 返回要追加到说明文件末尾的文字 */
export function guideAppendix(original: string, template: string): string {
  const gap = original === "" ? "" : original.endsWith("\n") ? "\n" : "\n\n";
  return gap + template;
}
