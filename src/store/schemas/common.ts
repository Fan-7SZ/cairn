import { z } from "zod";
import type { Material } from "../../domain/materials.ts";
import { t } from "../../utils/i18n.ts";

// 几个 JSON 文件共用的字段类型

/** 描述必填的一句话 */
export const Text = z.string().trim().min(1);

/** 描述列表的一项 */
export const ItemSchema = z.union([Text, z.strictObject({ tag: Text, text: Text })], {
  error: () => t("common.json.invalidItem"),
});

const MaterialObject = z.strictObject({
  source: Text,
  description: Text.optional(),
  tag: Text.optional(),
});

/** 描述资料列表的一项 */
// 先整项判断再交给 MaterialObject: 哪个字段写错都只报这一句, 位置在这一项上
export const MaterialSchema = z
  .custom<Material>((value) => MaterialObject.safeParse(value).success, {
    error: () => t("common.json.invalidMaterial"),
  })
  .pipe(MaterialObject);
