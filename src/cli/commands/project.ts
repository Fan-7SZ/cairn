import { Command } from "commander";
import {
  changeMaterials,
  commitEditProject,
  prepareEditProject,
  projectInfo,
  setProject,
} from "../../services/project.ts";
import { t } from "../../utils/i18n.ts";
import { openProject } from "../context.ts";
import { savedLine } from "../render/edit.ts";
import { updatedLine } from "../render/shared/updated.ts";
import { addMaterialCommands } from "./shared/list-command.ts";
import { page } from "./shared/pager.ts";
import { isInteractive } from "./shared/tty.ts";

// project 命令: 管理项目描述
// project show
// project set
// project edit

/** 建出 project 命令 */
export function projectCommand(home: string): Command {
  const command = new Command("project");

  command.description(t("project.help.description"));
  /** 显示项目描述 */
  command
    .command("show")
    .description(t("project.help.show"))
    .action(async () => {
      using project = openProject(home);
      const { renderProject } = await import("../render/views/project.tsx");
      await page(renderProject(projectInfo(project), process.stdout.columns));
    });

  /** 修改项目的名称和描述 */
  command
    .command("set")
    .description(t("project.help.set"))
    .option("-n, --name <title>", t("project.help.newTitle"))
    .option("-d, --desc <description>", t("project.help.newDescription"))
    .action(async (options: { name?: string; desc?: string }) => {
      if (options.name === undefined && options.desc === undefined) {
        throw new Error(t("project.setNeedsChange"));
      }
      if (options.name?.trim() === "") throw new Error(t("project.emptyTitle"));
      if (options.desc?.trim() === "") throw new Error(t("project.emptyDescription"));
      using project = openProject(home);
      const change = { title: options.name, description: options.desc };
      await page(updatedLine(t("project.subject"), change, setProject(project, change)));
    });

  /** 管理产品层文档 */
  addMaterialCommands(command, home, {
    name: "material",
    description: t("project.help.materials"),
    list: (ctx) => ({ items: projectInfo(ctx).materials }),
    change: (ctx, _owner, change) => changeMaterials(ctx, change),
    addHint: () => "project material add",
  });

  /** 开看板编辑 project.json */
  command
    .command("edit")
    .description(t("project.help.edit"))
    .action(async () => {
      if (!isInteractive()) throw new Error(t("project.editNeedsTerminal"));
      using project = openProject(home);
      const target = prepareEditProject(project);
      const { askProjectEdit } = await import("../render/views/project.tsx");
      const edit = await askProjectEdit(target);
      if (edit === null) return;
      console.log(savedLine(commitEditProject(project, edit)));
    });

  return command;
}
