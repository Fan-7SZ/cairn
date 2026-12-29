import { Command, Option } from "commander";
import { CARD_TYPES, type CardType } from "../../domain/card.ts";
import { acceptCards, commitTriage, inboxCards, inboxGroups } from "../../services/box.ts";
import { addCard, cardDetail } from "../../services/cards.ts";
import { planEpic } from "../../services/epics.ts";
import { t } from "../../utils/i18n.ts";
import { openProject } from "../context.ts";
import { confirmNewEpic } from "../prompts/epic.ts";
import { blockedLine, linkedLine } from "../render/relations.ts";
import { success, warning } from "../render/shared/badge.ts";
import { resultHeading, resultLine } from "../render/shared/result.ts";
import type { TriageCandidate } from "../render/views/box.tsx";
import { page } from "./shared/pager.ts";
import { isInteractive } from "./shared/tty.ts";

// box 命令: 管理收件箱里的卡片

type AddOptions = {
  type?: CardType;
  epic?: string;
  epicDesc?: string;
  desc?: string;
  link: string[];
  blockedBy: string[];
};

/** 建出 box 命令 */
export function boxCommand(home: string): Command {
  const command = new Command("box");

  command.description(t("box.help.description"));

  /** 列出收件箱里的全部卡片 */
  command
    .command("ls")
    .description(t("box.help.list"))
    .action(async () => {
      using project = openProject(home);
      const { renderBox } = await import("../render/views/box.tsx");
      await page(renderBox(inboxGroups(project), process.stdout.columns), { chop: true });
    });

  /** 登记一张卡片进收件箱 */
  command
    .command("add")
    .description(t("box.help.add"))
    .argument("<title>", t("box.help.title"))
    .addOption(new Option("-t, --type <type>", t("box.help.type")).choices(CARD_TYPES))
    .option("-e, --epic <epic>", t("box.help.epic"))
    .option("--epic-desc <description>", t("box.help.epicDescription"))
    .option("-d, --desc <description>", t("box.help.oneLineDescription"))
    .option(
      "-l, --link <id>",
      t("box.help.link"),
      (value: string, previous: string[]) => [...previous, value],
      [],
    )
    .option(
      "-b, --blocked-by <id>",
      t("box.help.blockedBy"),
      (value: string, previous: string[]) => [...previous, value],
      [],
    )
    .action(async (title: string, options: AddOptions) => {
      const interactive = isInteractive();
      if (options.epicDesc !== undefined && options.epic === undefined) {
        throw new Error(t("box.epicDescriptionNeedsEpic"));
      }

      using project = openProject(home);
      const epic =
        options.epic === undefined ? null : planEpic(project.db, options.epic, interactive);
      if (epic?.kind === "new-name") await confirmNewEpic(epic.name);

      const card = addCard(project, { ...options, title, epic });
      console.log(success(t("box.added", { id: card.id })));
      console.log(`  ${card.json}`);
      for (const by of card.relations.blockedBy) console.log(blockedLine("Card", card.id, by));
      for (const to of card.relations.links) console.log(linkedLine("Card", card.id, to));
    });

  /** 逐张过目收件箱里的卡片, 把挑中的移进待办池 */
  command
    .command("triage")
    .description(t("box.help.triage"))
    .action(async () => {
      if (!isInteractive()) {
        throw new Error(t("box.triageNeedsTerminal"));
      }
      using project = openProject(home);
      const candidates: TriageCandidate[] = inboxCards(project);
      const { askTriage, emptyBox } = await import("../render/views/box.tsx");
      if (candidates.length === 0) {
        console.log(emptyBox());
        return;
      }
      const picked = await askTriage(candidates);
      if (picked.length === 0) {
        console.log(t("box.nothingChanged"));
        return;
      }
      commitTriage(project, picked);
      for (const c of picked) {
        console.log(success(t("box.movedToPool", { id: c.id })));
      }
    });

  /** 从收件箱视角显示一张卡片的详情 */
  command
    .command("show")
    .description(t("box.help.show"))
    .argument("<card>", t("box.help.cardId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const view = cardDetail(project, id);
      const { renderCard } = await import("../render/views/card.tsx");
      const out = [renderCard(view, process.stdout.columns)];
      if (view.row.state !== "inbox") {
        out.push("", warning(t("box.notInBox", { id: view.row.id })));
      }
      await page(out.join("\n"));
    });

  /** 把卡片从收件箱接收进待办池 */
  command
    .command("accept")
    .description(t("box.help.accept"))
    .argument("<cards...>", t("box.help.cardIds"))
    .action(async (ids: string[]) => {
      using project = openProject(home);
      const accepted = acceptCards(project, ids);
      const out = resultHeading();
      for (const card of accepted) {
        out.push(resultLine(`${card.id} ${card.title}`, t("box.acceptResult"), true));
      }
      await page(out.join("\n"));
    });

  return command;
}
