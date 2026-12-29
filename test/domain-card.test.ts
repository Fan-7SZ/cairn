import { afterEach, describe, expect, it } from "vitest";
import {
  CARD_STATES,
  CARD_TYPES,
  cardBackOptions,
  cardStateName,
  cardTypeName,
} from "../src/domain/card.ts";
import { fixedT, initI18n, t } from "../src/utils/i18n.ts";

afterEach(() => {
  initI18n("en");
});

// 卡片类型的显示名: 每种类型一个, 按给的语言取, 和现在的输出语言无关

describe("cardTypeName", () => {
  // 要比的语言和输出语言不一样, 用 fixedT; 顺序照 CARD_TYPES
  const names = (named: ReturnType<typeof fixedT>) => [
    named("card.type.story"),
    named("card.type.bug"),
    named("card.type.debt"),
    named("card.type.spike"),
  ];

  it("names every card type in the language it is given", () => {
    expect(CARD_TYPES.map((type) => cardTypeName(type, "en"))).toEqual(names(fixedT("en")));
    expect(CARD_TYPES.map((type) => cardTypeName(type, "zh-CN"))).toEqual(names(fixedT("zh-CN")));
  });

  it("does not follow the output language", () => {
    initI18n("zh-CN");
    expect(cardTypeName("debt", "en")).toBe(fixedT("en")("card.type.debt"));
    initI18n("en");
    expect(cardTypeName("debt", "zh-CN")).toBe(fixedT("zh-CN")("card.type.debt"));
  });
});

// 卡片状态的显示名: 每个状态一个, 按输出语言取

describe("cardStateName", () => {
  /** 现在的输出语言下每个状态的名字, 顺序照 CARD_STATES */
  const names = () => [
    t("card.state.inbox"),
    t("card.state.pool"),
    t("card.state.refining"),
    t("card.state.ready"),
    t("card.state.exploring"),
    t("card.state.discussing"),
    t("card.state.developing"),
    t("card.state.validating"),
    t("card.state.done"),
    t("card.state.dropped"),
  ];

  it("names every card state", () => {
    expect(CARD_STATES.map(cardStateName)).toEqual(names());
  });

  it("names every card state in Chinese when the output language is Chinese", () => {
    initI18n("zh-CN");
    expect(CARD_STATES.map(cardStateName)).toEqual(names());
  });
});

// card back 不给 --to 时的选项: 主线分版本外 (待办池、梳理中、可以开工) 和版本内 (技术讨论、开发中、确认中) 两段,
// 同一段里更早的阶段能选, 最近的排第一; 版本内的后面接上版本外的三个阶段, 不能选

describe("cardBackOptions", () => {
  it("lists the earlier stages of the same segment, nearest first; cards in a version also get the stages out of it, greyed out", () => {
    expect(cardBackOptions("refining")).toStrictEqual([{ state: "pool", allowed: true }]);
    expect(cardBackOptions("ready")).toStrictEqual([
      { state: "refining", allowed: true },
      { state: "pool", allowed: true },
    ]);
    expect(cardBackOptions("discussing")).toStrictEqual([
      { state: "ready", allowed: false },
      { state: "refining", allowed: false },
      { state: "pool", allowed: false },
    ]);
    expect(cardBackOptions("developing")).toStrictEqual([
      { state: "discussing", allowed: true },
      { state: "ready", allowed: false },
      { state: "refining", allowed: false },
      { state: "pool", allowed: false },
    ]);
    expect(cardBackOptions("validating")).toStrictEqual([
      { state: "developing", allowed: true },
      { state: "discussing", allowed: true },
      { state: "ready", allowed: false },
      { state: "refining", allowed: false },
      { state: "pool", allowed: false },
    ]);
  });

  it("has nothing for states that cannot go back: pool, inbox, exploring, done, dropped", () => {
    for (const state of ["pool", "inbox", "exploring", "done", "dropped"] as const) {
      expect(cardBackOptions(state)).toStrictEqual([]);
    }
  });
});
