import { Command, Option } from "commander";
import { CARD_TYPES, type CardType } from "../../domain/card.ts";
import { addCard, cardDetail } from "../../services/cards.ts";
import { planEpic } from "../../services/epics.ts";
import { POOL_STATES, type PoolFilter, poolGroups } from "../../services/pool.ts";
import { t } from "../../utils/i18n.ts";
import { openProject } from "../context.ts";
import { askTitle, askType } from "../prompts/card.ts";
import { confirmNewEpic } from "../prompts/epic.ts";
import { blockedLine, linkedLine } from "../render/relations.ts";
import { success, warning } from "../render/shared/badge.ts";
import { page } from "./shared/pager.ts";
import { isInteractive } from "./shared/tty.ts";

// pool 命令: 管理待办池里的卡片

type PoolAddOptions = {
  type?: CardType;
  epic?: string;
  epicDesc?: string;
  desc?: string;
  link: string[];
  blockedBy: string[];
};

/** 建出 pool 命令 */
export function poolCommand(home: string, card: Command): Command {
  const command = new Command("pool");

  command.description(t("pool.help.description"));

  /** 按分组列出待办池里的卡片 */
  command
    .command("ls")
    .description(t("pool.help.list"))
    .addOption(new Option("-t, --type <type>", t("pool.help.filterType")).choices(CARD_TYPES))
    .option("-e, --epic <epic>", t("pool.help.filterEpic"))
    .addOption(new Option("-s, --state <state>", t("pool.help.filterState")).choices(POOL_STATES))
    .option("-i, --in <version>", t("pool.help.filterVersion"))
    .option("-a, --all", t("pool.help.all"))
    .action(async (options: PoolFilter) => {
      using project = openProject(home);
      const { renderPool } = await import("../render/views/pool.tsx");
      await page(renderPool(poolGroups(project, options), process.stdout.columns), { chop: true });
    });

  /** 把一张卡片直接加进待办池 */
  command
    .command("add")
    .description(t("pool.help.add"))
    .argument("[title]", t("pool.help.title"))
    .addOption(new Option("-t, --type <type>", t("pool.help.type")).choices(CARD_TYPES))
    .option("-e, --epic <epic>", t("pool.help.epic"))
    .option("--epic-desc <description>", t("pool.help.epicDescription"))
    .option("-d, --desc <description>", t("pool.help.oneLineDescription"))
    .option(
      "-l, --link <id>",
      t("pool.help.link"),
      (value: string, previous: string[]) => [...previous, value],
      [],
    )
    .option(
      "-b, --blocked-by <id>",
      t("pool.help.blockedBy"),
      (value: string, previous: string[]) => [...previous, value],
      [],
    )
    .action(async (titleArg: string | undefined, options: PoolAddOptions) => {
      const interactive = isInteractive();
      // 缺标题或类型要问, 没有终端问不了 (不是判断 agent, 是问不了)
      if (!interactive && (titleArg === undefined || options.type === undefined)) {
        throw new Error(t("pool.addNeedsTerminal"));
      }
      if (options.epicDesc !== undefined && options.epic === undefined) {
        throw new Error(t("pool.epicDescriptionNeedsEpic"));
      }

      using project = openProject(home);
      // 先把缺的必填项问齐, 再查分组、写盘
      const title = titleArg ?? (await askTitle(t("pool.titleQuestion")));
      const type = options.type ?? (await askType());
      const epic =
        options.epic === undefined ? null : planEpic(project.db, options.epic, interactive);
      if (epic?.kind === "new-name") await confirmNewEpic(epic.name);

      const card = addCard(project, { ...options, title, type, state: "pool", epic });
      console.log(success(t("pool.added", { id: card.id })));
      console.log(`  ${card.json}`);
      for (const by of card.relations.blockedBy) console.log(blockedLine("Card", card.id, by));
      for (const to of card.relations.links) console.log(linkedLine("Card", card.id, to));
    });

  /** 从待办池视角显示一张卡片的详情 */
  command
    .command("show")
    .description(t("pool.help.show"))
    .argument("<card>", t("pool.help.cardId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const view = cardDetail(project, id);
      const { renderCard } = await import("../render/views/card.tsx");
      const out = [renderCard(view, process.stdout.columns)];
      if (view.row.state === "inbox") {
        out.push("", warning(t("pool.stillInBox", { id: view.row.id })));
      }
      await page(out.join("\n"));
    });

  /** 从待办池选一张卡进版本或者产品层, 转接到card pick逻辑 */
  command
    .command("pick")
    .description(t("pool.help.pick"))
    .argument("[args...]")
    .helpOption(false)
    .allowUnknownOption()
    .action(async (args: string[]) => {
      // 用挂在同一棵命令树上的 card, program 的权限检查才会按 card pick 查
      await card.parseAsync(["pick", ...args], { from: "user" });
    });

  return command;
}
