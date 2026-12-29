import { assertPosition, moveItem, parseItemNo, removeItem } from "./items.ts";

// 资料的增删改

/** 描述资料列表的一项 */
export type Material = { source: string; description?: string; tag?: string };

/** 描述资料命令的结果 */
export type MaterialList = { owner?: string; items: Material[] };

/** 描述一项资料里要改的字段 */
export type MaterialPatch = Partial<Material>;

/** 描述资料列表的一次改动 */
export type MaterialChange =
  | ({ kind: "add" } & Material)
  | ({ kind: "modify"; no: string } & MaterialPatch)
  | { kind: "rm"; no: string }
  | { kind: "mv"; no: string; to: number };

/** 拼出一项资料, 描述、tag 是空的就不写那个键 */
export function makeMaterial({ source, description, tag }: Material): Material {
  return {
    source,
    ...(description?.trim() ? { description } : {}),
    ...(tag?.trim() ? { tag } : {}),
  };
}

/** 修改一项资料, 没给的字段保留原值 */
export function modifyMaterial(material: Material, patch: MaterialPatch): Material {
  return makeMaterial({
    source: patch.source ?? material.source,
    description: patch.description ?? material.description,
    tag: patch.tag ?? material.tag,
  });
}

/** 按一次改动修改资料列表, 序号或位置越界就抛错 */
export function applyMaterialChange(materials: Material[], change: MaterialChange): Material[] {
  if (change.kind === "add") {
    return [...materials, makeMaterial(change)];
  }
  const no = parseItemNo(change.no, materials.length);
  switch (change.kind) {
    case "modify":
      return materials.with(no - 1, modifyMaterial(materials[no - 1], change));
    case "rm":
      return removeItem(materials, no);
    case "mv":
      assertPosition(change.to, materials.length);
      return moveItem(materials, no, change.to);
  }
}
