import { t } from "../utils/i18n.ts";
import { assertPosition, range } from "./items.ts";

// 检查点清单的增删改

/** 描述一个检查点 */
export type GateItem = { item: string; check: boolean };

/** 去掉检查点名称首尾的空白, 空的就抛错 */
export function gateName(name: string): string {
  const item = name.trim();
  if (item === "") throw new Error(t("version.gate.nameEmpty"));
  return item;
}

/** 检查序号在清单范围内, 不在就抛错 */
function assertIndex(gates: readonly GateItem[], no: number): void {
  if (!Number.isInteger(no) || no < 1 || no > gates.length) {
    throw new Error(
      t("version.gate.notFound", { number: no, range: range(gates.length), total: gates.length }),
    );
  }
}

/** 在第 at 个插入一项没勾的检查点 */
export function insertGate(
  gates: readonly GateItem[],
  item: string,
  at = gates.length + 1,
): GateItem[] {
  assertPosition(at, gates.length + 1);
  return gates.toSpliced(at - 1, 0, { item, check: false });
}

/** 删第 no 项, 后面的往前补 */
export function removeGate(gates: readonly GateItem[], no: number): GateItem[] {
  assertIndex(gates, no);
  return gates.toSpliced(no - 1, 1);
}

/** 把第 no 项移到第 to 个, 其他项的先后不变 */
export function moveGate(gates: readonly GateItem[], no: number, to: number): GateItem[] {
  assertIndex(gates, no);
  assertPosition(to, gates.length);
  const moving = gates[no - 1];
  return gates.toSpliced(no - 1, 1).toSpliced(to - 1, 0, moving);
}

/** 改第 no 项的名称, 勾选不变 */
export function renameGate(gates: readonly GateItem[], no: number, item: string): GateItem[] {
  assertIndex(gates, no);
  return gates.with(no - 1, { ...gates[no - 1], item });
}

/** 改第 no 项的勾选 */
export function setCheck(gates: readonly GateItem[], no: number, check: boolean): GateItem[] {
  assertIndex(gates, no);
  return gates.with(no - 1, { ...gates[no - 1], check });
}
