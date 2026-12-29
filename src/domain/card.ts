import { fixedT, type Language, t } from "../utils/i18n.ts";

// 卡片的类型、状态和退回规则

export const CARD_TYPES = ["story", "bug", "debt", "spike"] as const;
export type CardType = (typeof CARD_TYPES)[number];

/** 按指定语言返回卡片类型的显示名 */
export function cardTypeName(type: CardType, language: Language): string {
  // 按给的语言取, 不看现在的输出语言: 写进项目的文件要按项目语言
  const named = fixedT(language);
  switch (type) {
    case "story":
      return named("card.type.story");
    case "bug":
      return named("card.type.bug");
    case "debt":
      return named("card.type.debt");
    case "spike":
      return named("card.type.spike");
  }
}

/** 列出卡片的全部状态 */
export const CARD_STATES = [
  "inbox",
  "pool",
  "refining",
  "ready",
  "exploring",
  "discussing",
  "developing",
  "validating",
  "done",
  "dropped",
] as const;
export type CardState = (typeof CARD_STATES)[number];

/** 按输出语言返回卡片状态的显示名 */
export function cardStateName(state: CardState): string {
  switch (state) {
    case "inbox":
      return t("card.state.inbox");
    case "pool":
      return t("card.state.pool");
    case "refining":
      return t("card.state.refining");
    case "ready":
      return t("card.state.ready");
    case "exploring":
      return t("card.state.exploring");
    case "discussing":
      return t("card.state.discussing");
    case "developing":
      return t("card.state.developing");
    case "validating":
      return t("card.state.validating");
    case "done":
      return t("card.state.done");
    case "dropped":
      return t("card.state.dropped");
  }
}

/** 列出卡片的终态 */
export const TERMINAL_STATES: readonly CardState[] = ["done", "dropped"];

/** 列出主线上版本外的状态 */
export const OUT_OF_VERSION: readonly CardState[] = ["pool", "refining", "ready"];

/** 列出主线上版本内的状态 */
export const IN_VERSION: readonly CardState[] = ["discussing", "developing", "validating"];

/** 描述退回时的一个选项 */
export type BackOption<S extends string> = { state: S; allowed: boolean };

/** 列出从 state 退回时的全部选项 */
export function cardBackOptions(state: CardState): BackOption<CardState>[] {
  const segment = [OUT_OF_VERSION, IN_VERSION].find((s) => s.includes(state)) ?? [];
  const earlier = segment.slice(0, segment.indexOf(state)).reverse();
  const outside = IN_VERSION.includes(state) ? OUT_OF_VERSION.toReversed() : [];
  return [
    ...earlier.map((s) => ({ state: s, allowed: true })),
    ...outside.map((s) => ({ state: s, allowed: false })),
  ];
}
