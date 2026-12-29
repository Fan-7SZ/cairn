import { Argument, Command, Option } from "commander";
import { ASSIGNEES, type Assignee } from "../../domain/assignee.ts";
import { CARD_STATES, type CardState } from "../../domain/card.ts";
import {
  assignCard,
  blockCard,
  cardDetail,
  changeCardAcceptance,
  changeCardMaterials,
  commitBackCard,
  commitEditCard,
  commitPick,
  type DropReason,
  delayCard,
  devCard,
  dropCard,
  finishCard,
  linkCard,
  listCardAcceptance,
  listCardMaterials,
  type PickPrep,
  type PickTarget,
  prepareBackCard,
  prepareEditCard,
  preparePick,
  readyCard,
  refineCard,
  removeCard,
  setCard,
  unblockCard,
  unlinkCard,
  validateCard,
} from "../../services/cards.ts";
import type { Ctx } from "../../services/context.ts";
import { nextVersionId } from "../../services/versions.ts";
import { t } from "../../utils/i18n.ts";
import { openProject } from "../context.ts";
import { askBackTo, askReason } from "../prompts/back.ts";
import { askGoal, askPickVersion, askVersionType } from "../prompts/version.ts";
import { cardAssigned, cardMoved } from "../render/card.ts";
import { savedLine } from "../render/edit.ts";
import {
  blockedLine,
  linkedLine,
  releasedLines,
  unblockedLine,
  unlinkedLine,
} from "../render/relations.ts";
import { success } from "../render/shared/badge.ts";
import { updatedLine } from "../render/shared/updated.ts";
import { taskMoved } from "../render/task.ts";
import { renderCreatedVersion } from "../render/version.ts";
import {
  addCheckResultOptions,
  type CheckResultOptions,
  toAssignment,
} from "./shared/check-result.ts";
import { addItemCommands, addMaterialCommands } from "./shared/list-command.ts";
import { page } from "./shared/pager.ts";
import { isInteractive } from "./shared/tty.ts";

// card 命令: 操作一张卡片

type PickOptions = { in?: string; product?: boolean };

/** 把 -m、--dup 整理成废弃原因, 都没给就抛错 */
function dropReason({ message, dup }: { message?: string; dup?: string }): DropReason {
  if (dup !== undefined) return { message, dup };
  if (message !== undefined) return { message };
  throw new Error(t("card.dropNeedsReason"));
}

/** 定下挑卡的去处: 给了 -i、--product 就照给的, 没给就问; 选了新建接着问类型和目标 */
async function pickTarget(ctx: Ctx, prep: PickPrep, options: PickOptions): Promise<PickTarget> {
  if (options.product) return { kind: "product" };
  if (prep.target !== undefined) return { kind: "existing", id: prep.target };
  const choice = await askPickVersion(prep.options);
  if (choice.kind !== "new") return choice;
  const type = await askVersionType(prep.row.type);
  return { kind: "new", type, goal: await askGoal(nextVersionId(ctx)) };
}

/** 建出 card 命令 */
export function cardCommand(home: string): Command {
  const command = new Command("card");

  command.description(t("card.help.description"));

  /** 显示一张卡片的详情 */
  command
    .command("show")
    .description(t("card.help.show"))
    .argument("<card>", t("card.help.cardId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const { renderCard } = await import("../render/views/card.tsx");
      await page(renderCard(cardDetail(project, id), process.stdout.columns));
    });

  /** 开始梳理一张卡片 */
  command
    .command("refine")
    .description(t("card.help.refine"))
    .argument("<card>", t("card.help.cardId"))
    .action(async (id: string) => {
      using project = openProject(home);
      await page(cardMoved(refineCard(project, id)));
    });

  /** 把卡片标成可以开工 */
  command
    .command("ready")
    .description(t("card.help.ready"))
    .argument("<card>", t("card.help.cardId"))
    .action(async (id: string) => {
      using project = openProject(home);
      await page(cardMoved(readyCard(project, id)));
    });

  /** 把卡片挑进版本或产品层 */
  command
    .command("pick")
    .description(t("card.help.pick"))
    .argument("<card>", t("card.help.cardId"))
    .option("-i, --in <version>", t("card.help.targetVersion"))
    .addOption(new Option("--product", t("card.help.product")).conflicts("in"))
    .action(async (id: string, options: PickOptions) => {
      // 不给 -i / --product 要问去处, 没有终端问不了 (不是判断 agent, 是问不了)
      if (!isInteractive() && options.in === undefined && !options.product) {
        throw new Error(t("card.pickNeedsTarget"));
      }
      using project = openProject(home);
      const prep = preparePick(project, id, options);
      const target = await pickTarget(project, prep, options);
      const { move, version, created } = commitPick(project, prep.row, target);
      if (created !== undefined && version !== undefined && target.kind === "new") {
        console.log(renderCreatedVersion(version, target.type, created));
      }
      console.log(
        cardMoved(
          move,
          version === undefined
            ? ` ${t("card.moveNote.productLayer")}`
            : ` ${t("card.moveNote.version", { version })}`,
        ),
      );
    });

  /** 把卡片推进开发中 */
  command
    .command("dev")
    .description(t("card.help.dev"))
    .argument("<card>", t("card.help.cardId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const { renderDevStarted } = await import("../render/views/card.tsx");
      const { move, handoffs } = devCard(project, id);
      await page([cardMoved(move), renderDevStarted(handoffs, process.stdout.columns)].join("\n"));
    });

  /** 把卡片推进确认中, 显示确认的依据 */
  command
    .command("validate")
    .description(t("card.help.validate"))
    .argument("<card>", t("card.help.cardId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const { renderValidation } = await import("../render/views/card.tsx");
      const v = validateCard(project, id);
      const moved =
        v.move === null ? success(t("card.alreadyValidating", { id: v.id })) : cardMoved(v.move);
      await page([moved, renderValidation(v, process.stdout.columns)].join("\n"));
    });

  /** 标记卡片是谁在核 */
  addCheckResultOptions(
    command
      .command("assign")
      .description(t("card.help.assign"))
      .argument("<card>", t("card.help.cardId"))
      .addArgument(new Argument("<who>", t("card.help.who")).choices(ASSIGNEES)),
  ).action(async (id: string, who: Assignee, options: CheckResultOptions) => {
    const assignment = toAssignment(who, options);
    using project = openProject(home);
    const r = assignCard(project, id, assignment);
    await page(cardAssigned(r.id, assignment));
  });

  /** 把卡片标成完成 */
  command
    .command("done")
    .description(t("card.help.done"))
    .argument("<card>", t("card.help.cardId"))
    .requiredOption("-m, --message <conclusion>", t("card.help.conclusion"))
    .option("--build <build>", t("card.help.build"))
    .action(async (id: string, options: { message: string; build?: string }) => {
      using project = openProject(home);
      const { move, sealed } = finishCard(project, id, options);
      await page(cardMoved(move, sealed ? ` ${t("card.moveNote.sealed")}` : ""));
    });

  /** 把卡片退回前面的状态 */
  command
    .command("back")
    .description(t("card.help.back"))
    .argument("<card>", t("card.help.cardId"))
    .option("-m, --message <reason>", t("card.help.reason"))
    .addOption(new Option("--to <state>", t("card.help.backTo")).choices(CARD_STATES))
    .action(async (id: string, options: { message?: string; to?: CardState }) => {
      // 缺了要问, 没有终端问不了 (不是判断 agent, 是问不了)
      if (!isInteractive() && (options.to === undefined || options.message === undefined)) {
        throw new Error(t("card.backNeedsTarget"));
      }
      using project = openProject(home);
      const prep = prepareBackCard(project, id, options.to);
      const to = options.to ?? (await askBackTo(prep.row.id, prep.options));
      const message = options.message ?? (await askReason());
      console.log(cardMoved(commitBackCard(project, prep.row, to, message)));
    });

  /** 推迟一张卡片 */
  command
    .command("delay")
    .description(t("card.help.delay"))
    .argument("<card>", t("card.help.cardId"))
    .requiredOption("-m, --message <reason>", t("card.help.reason"))
    .action(async (id: string, options: { message: string }) => {
      using project = openProject(home);
      const { move, outOf } = delayCard(project, id, options.message);
      await page(
        cardMoved(move, outOf === null ? "" : ` ${t("card.moveNote.outOf", { version: outOf })}`),
      );
    });

  /** 废弃一张卡片 */
  command
    .command("drop")
    .description(t("card.help.drop"))
    .argument("<card>", t("card.help.cardId"))
    .option("-m, --message <reason>", t("card.help.reason"))
    .option("--dup <card>", t("card.help.duplicate"))
    .action(async (id: string, options: { message?: string; dup?: string }) => {
      const reason = dropReason(options);
      using project = openProject(home);
      const { move, dup, tasks, released } = dropCard(project, id, reason);
      const note = dup === undefined ? "" : ` ${t("card.moveNote.duplicateOf", { card: dup })}`;
      const out = [cardMoved(move, note)];
      for (const t of tasks) out.push(taskMoved(t));
      out.push(...releasedLines(released));
      await page(out.join("\n"));
    });

  /** 删除收件箱里的一张卡片 */
  command
    .command("rm")
    .description(t("card.help.remove"))
    .argument("<card>", t("card.help.removeCardId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const { id: removed, released } = removeCard(project, id);
      const out = [success(t("card.removed", { id: removed })), ...releasedLines(released)];
      await page(out.join("\n"));
    });

  /** 给卡片加依赖 */
  command
    .command("block")
    .description(t("card.help.block"))
    .argument("<card>", t("card.help.cardId"))
    .requiredOption("--by <id>", t("card.help.blocker"))
    .action(async (id: string, options: { by: string }) => {
      using project = openProject(home);
      const r = blockCard(project, id, options.by);
      await page(blockedLine("Card", r.id, r.by));
    });

  /** 删依赖 */
  command
    .command("unblock")
    .description(t("card.help.unblock"))
    .argument("<card>", t("card.help.cardId"))
    .requiredOption("--by <id>", t("card.help.blocker"))
    .action(async (id: string, options: { by: string }) => {
      using project = openProject(home);
      const r = unblockCard(project, id, options.by);
      await page(unblockedLine("Card", r.id, r.by));
    });

  /** 给卡片加关联 */
  command
    .command("link")
    .description(t("card.help.link"))
    .argument("<card>", t("card.help.cardId"))
    .argument("<id>", t("card.help.id"))
    .action(async (id: string, target: string) => {
      using project = openProject(home);
      const r = linkCard(project, id, target);
      await page(linkedLine("Card", r.id, r.target));
    });

  /** 删关联 */
  command
    .command("unlink")
    .description(t("card.help.unlink"))
    .argument("<card>", t("card.help.cardId"))
    .argument("<id>", t("card.help.id"))
    .action(async (id: string, target: string) => {
      using project = openProject(home);
      const r = unlinkCard(project, id, target);
      await page(unlinkedLine("Card", r.id, r.target));
    });

  /** 修改卡片的标题和描述 */
  command
    .command("set")
    .description(t("card.help.set"))
    .argument("<card>", t("card.help.cardId"))
    .option("-n, --name <title>", t("card.help.newTitle"))
    .option("-d, --desc <description>", t("card.help.newDescription"))
    .action(async (id: string, options: { name?: string; desc?: string }) => {
      if (options.name === undefined && options.desc === undefined) {
        throw new Error(t("card.setNeedsChange"));
      }
      if (options.name?.trim() === "") throw new Error(t("card.emptyTitle"));
      using project = openProject(home);
      const change = { title: options.name, description: options.desc };
      const r = setCard(project, id, change);
      await page(updatedLine(t("card.subject", { id: r.id }), change, r.card));
    });

  /** 管理卡片的 materials 和验收标准 */
  addMaterialCommands(command, home, {
    name: "material",
    description: t("card.help.materials"),
    owner: "<card>",
    ownerDescription: t("card.help.cardId"),
    list: listCardMaterials,
    change: changeCardMaterials,
    addHint: (id) => `card material add ${id}`,
  });

  addItemCommands(command, home, {
    name: "acceptance",
    description: t("card.help.acceptance"),
    owner: "<card>",
    ownerDescription: t("card.help.cardId"),
    list: listCardAcceptance,
    change: changeCardAcceptance,
    addHint: (id) => `card acceptance add ${id}`,
  });

  /** 开看板编辑 card.json 的全部字段 */
  command
    .command("edit")
    .description(t("card.help.edit"))
    .argument("<card>", t("card.help.cardId"))
    .action(async (id: string) => {
      if (!isInteractive()) throw new Error(t("card.editNeedsTerminal"));
      using project = openProject(home);
      const target = prepareEditCard(project, id);
      const { askCardEdit } = await import("../render/views/card.tsx");
      const card = await askCardEdit(target);
      if (card === null) return;
      console.log(savedLine(commitEditCard(project, target.id, card)));
    });

  return command;
}
