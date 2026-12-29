import { describe, expect, it } from "vitest";
import { refusalText } from "../src/cli/render/errors.ts";
import { type Refusal, RefusedError } from "../src/services/errors.ts";
import { t } from "../src/utils/i18n.ts";

// 用例层拒绝时的种类和数据 (services/errors.ts) 与终端上的整句 (cli/render/errors.ts)
// 每种一条: message 只有事实部分 (common.refusalFact), 不带命令名和选项写法; 整句是 common.refusal

const cases: [Refusal, string, string][] = [
  [
    { kind: "spikeUsePick", card: "C9", step: "refining" },
    t("common.refusalFact.spikeUsePick", { card: "C9", step: "refining" }),
    t("common.refusal.spikeUsePick", { card: "C9", step: "refining" }),
  ],
  [
    { kind: "spikeUsePick", card: "C9", step: "ready" },
    t("common.refusalFact.spikeUsePick", { card: "C9", step: "ready" }),
    t("common.refusal.spikeUsePick", { card: "C9", step: "ready" }),
  ],
  [
    { kind: "unverifyVersionFirst", number: "0.2.0" },
    t("common.refusalFact.unverifyVersionFirst", { number: "0.2.0" }),
    t("common.refusal.unverifyVersionFirst", { number: "0.2.0" }),
  ],
  [
    { kind: "reassignVersionFirst", number: "V2", checker: "agent" },
    t("common.refusalFact.versionCheckedByAgent", { number: "V2" }),
    t("common.refusal.versionCheckedByAgent", { number: "V2" }),
  ],
  [
    { kind: "reassignVersionFirst", number: "V2", checker: "subagent" },
    t("common.refusalFact.versionCheckedBySubagent", { number: "V2" }),
    t("common.refusal.versionCheckedBySubagent", { number: "V2" }),
  ],
  [
    { kind: "verifyVersionFirst", number: "0.1.1" },
    t("common.refusalFact.verifyVersionFirst", { number: "0.1.1" }),
    t("common.refusal.verifyVersionFirst", { number: "0.1.1" }),
  ],
  [
    { kind: "validateCardFirst", card: "C7" },
    t("common.refusalFact.validateCardFirst", { card: "C7" }),
    t("common.refusal.validateCardFirst", { card: "C7" }),
  ],
  [
    { kind: "useCardRm", card: "C1" },
    t("common.refusalFact.useCardRm", { card: "C1" }),
    t("common.refusal.useCardRm", { card: "C1" }),
  ],
  [
    { kind: "useCardDelayOrDrop", card: "C5", state: "developing" },
    t("common.refusalFact.cannotRemoveCard", { card: "C5", state: "developing" }),
    t("common.refusal.useCardDelayOrDrop", { card: "C5", state: "developing" }),
  ],
  [
    { kind: "useCardDrop", card: "C4", state: "pool" },
    t("common.refusalFact.cannotRemoveCard", { card: "C4", state: "pool" }),
    t("common.refusal.useCardDrop", { card: "C4", state: "pool" }),
  ],
  [
    { kind: "useCardDelay", card: "C3", state: "discussing", allowed: [] },
    t("common.refusalFact.useCardDelay", { card: "C3", state: "discussing" }),
    t("common.refusal.useCardDelay", { card: "C3", state: "discussing" }),
  ],
  [
    {
      kind: "useCardDelay",
      card: "C5",
      state: "validating",
      allowed: ["developing", "discussing"],
    },
    t("common.refusalFact.useCardDelayAllowed", {
      card: "C5",
      state: "validating",
      allowed: "developing | discussing",
    }),
    t("common.refusal.useCardDelayAllowed", {
      card: "C5",
      state: "validating",
      allowed: "developing | discussing",
    }),
  ],
  [
    { kind: "devCardFirst", card: "C5", state: "discussing", step: "start" },
    t("common.refusalFact.devCardFirst", {
      card: "C5",
      state: "discussing",
      can: t("task.can.start"),
    }),
    t("common.refusal.devCardFirstDiscussing", {
      card: "C5",
      state: "discussing",
      can: t("task.can.start"),
    }),
  ],
  // verify、finish 换动词, 括号只在技术讨论时加
  [
    { kind: "devCardFirst", card: "C5", state: "ready", step: "start" },
    t("common.refusalFact.devCardFirst", { card: "C5", state: "ready", can: t("task.can.start") }),
    t("common.refusal.devCardFirst", { card: "C5", state: "ready", can: t("task.can.start") }),
  ],
  [
    { kind: "devCardFirst", card: "C5", state: "discussing", step: "assign" },
    t("common.refusalFact.devCardFirst", {
      card: "C5",
      state: "discussing",
      can: t("task.can.assign"),
    }),
    t("common.refusal.devCardFirstDiscussing", {
      card: "C5",
      state: "discussing",
      can: t("task.can.assign"),
    }),
  ],
  [
    { kind: "devCardFirst", card: "C5", state: "discussing", step: "verify" },
    t("common.refusalFact.devCardFirst", {
      card: "C5",
      state: "discussing",
      can: t("task.can.verify"),
    }),
    t("common.refusal.devCardFirstDiscussing", {
      card: "C5",
      state: "discussing",
      can: t("task.can.verify"),
    }),
  ],
  [
    { kind: "devCardFirst", card: "C5", state: "ready", step: "verify" },
    t("common.refusalFact.devCardFirst", { card: "C5", state: "ready", can: t("task.can.verify") }),
    t("common.refusal.devCardFirst", { card: "C5", state: "ready", can: t("task.can.verify") }),
  ],
  [
    { kind: "devCardFirst", card: "C5", state: "discussing", step: "finish" },
    t("common.refusalFact.devCardFirst", {
      card: "C5",
      state: "discussing",
      can: t("task.can.finish"),
    }),
    t("common.refusal.devCardFirstDiscussing", {
      card: "C5",
      state: "discussing",
      can: t("task.can.finish"),
    }),
  ],
  [
    { kind: "devCardFirst", card: "C5", state: "refining", step: "finish" },
    t("common.refusalFact.devCardFirst", {
      card: "C5",
      state: "refining",
      can: t("task.can.finish"),
    }),
    t("common.refusal.devCardFirst", { card: "C5", state: "refining", can: t("task.can.finish") }),
  ],
  [
    { kind: "verifyTaskFirst", task: "T3" },
    t("common.refusalFact.verifyTaskFirst", { task: "T3" }),
    t("common.refusal.verifyTaskFirst", { task: "T3" }),
  ],
  [
    { kind: "backCardFirst", card: "C5" },
    t("common.refusalFact.backCardFirst", { card: "C5" }),
    t("common.refusal.backCardFirst", { card: "C5" }),
  ],
  [
    { kind: "useTaskRm", task: "T6", state: "todo", allowed: ["doing", "verifying"] },
    t("common.refusalFact.useTaskRm", { task: "T6", state: "todo", allowed: "doing | verifying" }),
    t("common.refusal.useTaskRm", { task: "T6", state: "todo", allowed: "doing | verifying" }),
  ],
  [
    { kind: "useTaskDrop", task: "T3", state: "doing", allowed: ["todo"] },
    t("common.refusalFact.useTaskDrop", { task: "T3", state: "doing", allowed: "todo" }),
    t("common.refusal.useTaskDrop", { task: "T3", state: "doing", allowed: "todo" }),
  ],
  [
    { kind: "onlyMaterialAdd", label: "Card", id: "C5", state: "done" },
    t("common.refusalFact.onlyMaterialAdd", {
      object: t("common.object.card"),
      id: "C5",
      state: "done",
    }),
    t("common.refusal.onlyMaterialAdd", {
      object: t("common.object.card"),
      id: "C5",
      state: "done",
      command: "card material add",
    }),
  ],
  [
    { kind: "onlyMaterialAdd", label: "Card", id: "C5", state: "dropped" },
    t("common.refusalFact.onlyMaterialAdd", {
      object: t("common.object.card"),
      id: "C5",
      state: "dropped",
    }),
    t("common.refusal.onlyMaterialAdd", {
      object: t("common.object.card"),
      id: "C5",
      state: "dropped",
      command: "card material add",
    }),
  ],
  [
    { kind: "onlyMaterialAdd", label: "Task", id: "T7", state: "done" },
    t("common.refusalFact.onlyMaterialAdd", {
      object: t("common.object.task"),
      id: "T7",
      state: "done",
    }),
    t("common.refusal.onlyMaterialAdd", {
      object: t("common.object.task"),
      id: "T7",
      state: "done",
      command: "task material add",
    }),
  ],
  [
    { kind: "onlyMaterialAdd", label: "Task", id: "T7", state: "dropped" },
    t("common.refusalFact.onlyMaterialAdd", {
      object: t("common.object.task"),
      id: "T7",
      state: "dropped",
    }),
    t("common.refusal.onlyMaterialAdd", {
      object: t("common.object.task"),
      id: "T7",
      state: "dropped",
      command: "task material add",
    }),
  ],
];

describe("RefusedError and refusalText", () => {
  it.each(cases)("%o", (refusal, fact, sentence) => {
    const error = new RefusedError(refusal);
    expect(error.refusal).toEqual(refusal);
    expect(error.message).toBe(fact);
    expect(refusalText(refusal)).toBe(sentence);
  });
});
