import { Command } from "commander";
import {
  addEpic,
  attachCards,
  detachCards,
  listEpicSummaries,
  removeEpic,
  requireEpicName,
  updateEpic,
} from "../../services/epics.ts";
import { t } from "../../utils/i18n.ts";
import { openProject } from "../context.ts";
import { success } from "../render/shared/badge.ts";
import { page } from "./shared/pager.ts";

// epic 命令: 管理分组

type SetOptions = { name?: string; desc?: string };

/** 建出 epic 命令 */
export function epicCommand(home: string): Command {
  const command = new Command("epic");

  command.description(t("epic.help.description"));

  /** 新建一个分组 */
  command
    .command("add")
    .description(t("epic.help.add"))
    .argument("<name>", t("epic.help.name"))
    .option("-d, --desc <description>", t("epic.help.oneLineDescription"))
    .action(async (name: string, options: { desc?: string }) => {
      using project = openProject(home);
      const id = addEpic(project, name, options.desc);
      await page(success(t("epic.created", { id, name })));
    });

  /** 修改分组的名称或描述 */
  command
    .command("set")
    .description(t("epic.help.set"))
    .argument("<epic>", t("epic.help.epic"))
    .option("-n, --name <name>", t("epic.help.newName"))
    .option("-d, --desc <description>", t("epic.help.newDescription"))
    .action(async (ref: string, options: SetOptions) => {
      if (options.name === undefined && options.desc === undefined) {
        throw new Error(t("epic.setNeedsChange"));
      }
      if (options.name !== undefined) requireEpicName(options.name);
      using project = openProject(home);
      const id = updateEpic(project, ref, options);
      const changes: string[] = [];
      if (options.name !== undefined) changes.push(`name → ${options.name}`);
      if (options.desc !== undefined) changes.push(`description → ${options.desc}`);
      await page(success(t("epic.updated", { id, changes: changes.join(", ") })));
    });

  /** 列出全部分组 */
  command
    .command("ls")
    .description(t("epic.help.list"))
    .action(async () => {
      using project = openProject(home);
      const { renderEpicList } = await import("../render/views/epic.tsx");
      await page(renderEpicList(listEpicSummaries(project), process.stdout.columns), {
        chop: true,
      });
    });

  /** 把卡片加进分组 */
  command
    .command("attach")
    .description(t("epic.help.attach"))
    .argument("<epic>", t("epic.help.epic"))
    .argument("<cards...>", t("epic.help.cardIds"))
    .action(async (ref: string, ids: string[]) => {
      using project = openProject(home);
      const { epicId, cards } = attachCards(project, ref, ids);
      const out = cards.map((card) =>
        success(
          card.from === null
            ? t("epic.attached", { card: card.id, epic: epicId })
            : t("epic.attachedFrom", { card: card.id, epic: epicId, from: card.from }),
        ),
      );
      await page(out.join("\n"));
    });

  /** 把卡片移出分组 */
  command
    .command("detach")
    .description(t("epic.help.detach"))
    .argument("<epic>", t("epic.help.epic"))
    .argument("<cards...>", t("epic.help.cardIds"))
    .action(async (ref: string, ids: string[]) => {
      using project = openProject(home);
      const { epicId, cards } = detachCards(project, ref, ids);
      await page(
        cards.map((id) => success(t("epic.detached", { card: id, epic: epicId }))).join("\n"),
      );
    });

  /** 删除一个分组 */
  command
    .command("rm")
    .description(t("epic.help.remove"))
    .argument("<epic>", t("epic.help.epic"))
    .action(async (ref: string) => {
      using project = openProject(home);
      const epic = removeEpic(project, ref);
      await page(success(t("epic.removed", { id: epic.id, name: epic.name })));
    });

  return command;
}
