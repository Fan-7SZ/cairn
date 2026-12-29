import { select, text } from "@clack/prompts";
import { CARD_TYPES, type CardType, cardTypeName } from "../../domain/card.ts";
import { currentLanguage, t } from "../../utils/i18n.ts";
import { orCancel } from "./common.ts";

// 加卡片时问缺的必填项

/** 问一句话, 不能为空 */
export async function askTitle(message: string): Promise<string> {
  const answer = orCancel(
    await text({
      message,
      validate: (v) => (v?.trim() ? undefined : t("common.prompt.required")),
    }),
  );
  return answer.trim();
}

/** 问类型, 四选一 */
export async function askType(): Promise<CardType> {
  return orCancel(
    await select<CardType>({
      message: t("card.typeQuestion"),
      options: CARD_TYPES.map((value) => ({
        value,
        label: cardTypeName(value, currentLanguage()),
      })),
    }),
  );
}
