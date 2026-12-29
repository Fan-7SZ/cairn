import {
  type GateItem,
  gateName,
  insertGate,
  moveGate,
  removeGate,
  renameGate,
} from "../domain/gates.ts";
import { cairnPaths } from "../store/paths.ts";
import { readGateTemplate, writeGateTemplate } from "../store/schemas/gates.ts";
import type { Ctx } from "./context.ts";

// 检查点模板的用例: 列出、添加、改名、删除、移动, 只影响以后新建的版本

type Root = Pick<Ctx, "root">;

/** 列出模板里的检查点名称 */
export function listTemplateGates({ root }: Root): string[] {
  return readGateTemplate(cairnPaths(root).gateTemplate);
}

/** 读出模板, 改完写回, 返回改完的名称; 模板只有名称, 当成都没勾的来改 */
function changeTemplate(ctx: Root, change: (gates: GateItem[]) => GateItem[]): string[] {
  const gates = listTemplateGates(ctx).map((item) => ({ item, check: false }));
  const names = change(gates).map(({ item }) => item);
  writeGateTemplate(cairnPaths(ctx.root).gateTemplate, names);
  return names;
}

/** 往模板末尾加一项 */
export function addTemplateGate(ctx: Root, name: string): string[] {
  return changeTemplate(ctx, (gates) => insertGate(gates, gateName(name)));
}

/** 改模板里第 no 项的名称 */
export function renameTemplateGate(ctx: Root, no: number, name: string): string[] {
  return changeTemplate(ctx, (gates) => renameGate(gates, no, gateName(name)));
}

/** 删掉模板里第 no 项 */
export function removeTemplateGate(ctx: Root, no: number): string[] {
  return changeTemplate(ctx, (gates) => removeGate(gates, no));
}

/** 把模板里第 no 项移到第 to 个 */
export function moveTemplateGate(ctx: Root, no: number, to: number): string[] {
  return changeTemplate(ctx, (gates) => moveGate(gates, no, to));
}
