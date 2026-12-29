import { select, text } from "@clack/prompts";
import type { BackOption } from "../../domain/card.ts";
import { t } from "../../utils/i18n.ts";
import { orExit } from "./common.ts";

// card back、task back 缺参数时的提问

/** 拼出退到哪的选项 */
export function backToSelect<S extends string>(options: readonly BackOption<S>[]) {
  return {
    options: options.map((o) =>
      o.allowed
        ? { value: o.state, label: o.state }
        : { value: o.state, label: o.state, disabled: true, hint: t("common.back.useCardDelay") },
    ),
    initialValue: options.find((o) => o.allowed)?.state,
  };
}

/** 问退到哪 */
export async function askBackTo<S extends string>(
  id: string,
  options: readonly BackOption<S>[],
): Promise<S> {
  // clack 的选项类型对泛型推不出来, 按 string 问; 回答一定是选项里的某个 state
  const answer = orExit(
    await select<string>({
      message: t("common.back.question", { id }),
      ...backToSelect<string>(options),
    }),
  );
  return answer as S;
}

/** 问原因, 不能为空 */
export async function askReason(): Promise<string> {
  const answer = orExit(
    await text({
      message: t("common.back.reason"),
      validate: (v) => (v?.trim() ? undefined : t("common.prompt.required")),
    }),
  );
  return answer.trim();
}
