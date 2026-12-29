import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getColumns } from "@clack/core";
import { Argument, Command, Option } from "commander";
import { ASSIGNEES, type Assignee } from "../../domain/assignee.ts";
import { TASK_STATES, type TaskState } from "../../domain/task.ts";
import { addCheckRecord } from "../../services/check-records.ts";
import {
  addTask,
  assignTask,
  blockTask,
  changeTaskMaterials,
  changeTaskVerification,
  commitBackTask,
  commitEditTask,
  dropTask,
  finishTask,
  linkTask,
  listTaskMaterials,
  listTaskVerification,
  prepareBackTask,
  prepareEditTask,
  removeTask,
  setTask,
  startTask,
  taskBoard,
  taskDetail,
  unblockTask,
  unlinkTask,
  verifyTask,
  writeTaskImplementation,
} from "../../services/tasks.ts";
import { t } from "../../utils/i18n.ts";
import { openProject } from "../context.ts";
import { askBackTo, askReason } from "../prompts/back.ts";
import { savedLine } from "../render/edit.ts";
import {
  blockedLine,
  linkedLine,
  releasedLines,
  startedLines,
  unblockedLine,
  unlinkedLine,
} from "../render/relations.ts";
import { hint, success } from "../render/shared/badge.ts";
import { updatedLine } from "../render/shared/updated.ts";
import { taskAssigned, taskMoved } from "../render/task.ts";
import {
  addCheckResultOptions,
  type CheckResultOptions,
  toAssignment,
} from "./shared/check-result.ts";
import { addItemCommands, addMaterialCommands } from "./shared/list-command.ts";
import { page } from "./shared/pager.ts";
import { isInteractive, isPlainOutput } from "./shared/tty.ts";

// task 命令: 管理 Task

/** 列出看板默认显示的三列 */
const OPEN_COLUMNS: readonly TaskState[] = ["todo", "doing", "verifying"];

type AssignOptions = CheckResultOptions & { worktree?: string };

type AddOptions = { desc?: string; link: string[]; blockedBy: string[] };

/** 读出 <file> 参数给的全文 */
function readInput(file: string): string {
  if (file === "-") return readFileSync(0, "utf8");
  const path = resolve(file);
  if (!existsSync(path)) throw new Error(t("task.fileNotFound", { path }));
  return readFileSync(path, "utf8");
}

/** 建出 task 命令 */
export function taskCommand(home: string): Command {
  const command = new Command("task");

  command.description(t("task.help.description"));

  /** 显示跨卡片的 Task 看板 */
  command
    .command("ls")
    .description(t("task.help.list"))
    .addOption(new Option("-s, --state <state>", t("task.help.onlyState")).choices(TASK_STATES))
    .option("-i, --in <version>", t("task.help.onlyVersion"))
    .option("-a, --all", t("task.help.all"))
    .action(async (options: { state?: TaskState; in?: string; all?: boolean }) => {
      using project = openProject(home);
      const states: readonly TaskState[] =
        options.state !== undefined ? [options.state] : options.all ? TASK_STATES : OPEN_COLUMNS;
      const board = taskBoard(project, states, options.in);
      const { renderTaskBoard, renderTaskSections } = await import("../render/views/task.tsx");
      if (await isPlainOutput()) {
        await page(renderTaskSections(board));
      } else {
        await page(renderTaskBoard(board, getColumns(process.stdout)), { chop: true });
      }
    });

  /** 显示一个 Task 的详情 */
  command
    .command("show")
    .description(t("task.help.show"))
    .argument("<task>", t("task.help.taskId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const { renderTask } = await import("../render/views/task.tsx");
      await page(renderTask(taskDetail(project, id), process.stdout.columns));
    });

  /** 给卡片新建一个 Task */
  command
    .command("add")
    .description(t("task.help.add"))
    .argument("<card>", t("task.help.cardId"))
    .argument("<title>", t("task.help.title"))
    .option("-d, --desc <description>", t("task.help.oneLineDescription"))
    .option(
      "-l, --link <id>",
      t("task.help.linkOption"),
      (value: string, previous: string[]) => [...previous, value],
      [],
    )
    .option(
      "-b, --blocked-by <id>",
      t("task.help.blockedBy"),
      (value: string, previous: string[]) => [...previous, value],
      [],
    )
    .action(async (cardId: string, title: string, options: AddOptions) => {
      using project = openProject(home);
      const added = addTask(project, cardId, { title, ...options });
      const out = [
        success(t("task.added", { id: added.id, card: added.cardId })),
        `  ${added.handoff}`,
        ...added.relations.blockedBy.map((by) => blockedLine("Task", added.id, by)),
        ...added.relations.links.map((to) => linkedLine("Task", added.id, to)),
      ];
      await page(out.join("\n"));
    });

  /** 开始实现一个 Task */
  command
    .command("start")
    .description(t("task.help.start"))
    .argument("<task>", t("task.help.taskId"))
    .action(async (id: string) => {
      using project = openProject(home);
      await page(taskMoved(startTask(project, id)));
    });

  /** 标记 Task 是谁在做 */
  addCheckResultOptions(
    command
      .command("assign")
      .description(t("task.help.assign"))
      .argument("<task>", t("task.help.taskId"))
      .addArgument(new Argument("<who>", t("task.help.who")).choices(ASSIGNEES))
      .option("--worktree <path>", t("task.help.worktree")),
  ).action(async (id: string, who: Assignee, options: AssignOptions) => {
    if (who === "user" && options.worktree !== undefined) {
      throw new Error(t("task.worktreeNeedsAgent"));
    }
    const assignment = { ...toAssignment(who, options), worktree: options.worktree ?? null };
    using project = openProject(home);
    const r = assignTask(project, id, assignment);
    await page(taskAssigned(r.id, r.state, assignment));
  });

  /** 把 Task 推进验证中, 列出验证方式 */
  command
    .command("verify")
    .description(t("task.help.verify"))
    .argument("<task>", t("task.help.taskId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const { renderVerification } = await import("../render/views/task.tsx");
      const v = verifyTask(project, id);
      const moved =
        v.move === null ? success(t("task.alreadyVerifying", { id: v.id })) : taskMoved(v.move);
      await page([moved, renderVerification(v, process.stdout.columns)].join("\n"));
    });

  /** 把 Task 标成完成 */
  command
    .command("done")
    .description(t("task.help.done"))
    .argument("<task>", t("task.help.taskId"))
    .requiredOption("-m, --message <conclusion>", t("task.help.conclusion"))
    .action(async (id: string, options: { message: string }) => {
      using project = openProject(home);
      const { move, cardId, cardFinished } = finishTask(project, id, options.message);
      const out = [taskMoved(move)];
      if (cardFinished) {
        out.push(t("task.allFinished", { card: cardId }));
      }
      await page(out.join("\n"));
    });

  /** 把 Task 退回前面的状态 */
  command
    .command("back")
    .description(t("task.help.back"))
    .argument("<task>", t("task.help.taskId"))
    .option("-m, --message <reason>", t("task.help.reason"))
    .addOption(new Option("--to <state>", t("task.help.backTo")).choices(["doing", "todo"]))
    .action(async (id: string, options: { message?: string; to?: TaskState }) => {
      // 原因要问, 没有终端问不了; 去处不给时照旧取第一项 (agent 验证没过就是 task back <task> -m)
      if (!isInteractive() && options.message === undefined) {
        throw new Error(t("task.backNeedsReason"));
      }
      using project = openProject(home);
      const prep = prepareBackTask(project, id, options.to);
      const allowed = prep.options.filter((o) => o.allowed);
      // 只有一个去处 (实现中、完成 → 待开始) 或问不了时直接取第一项; 验证中才问
      const to =
        options.to ??
        (allowed.length > 1 && isInteractive()
          ? await askBackTo(prep.row.id, prep.options)
          : allowed[0].state);
      const message = options.message ?? (await askReason());
      const { move, started } = commitBackTask(project, prep.row, to, message);
      console.log(taskMoved(move));
      for (const line of startedLines(move.id, started)) console.log(line);
    });

  /** 废弃一个已经开工的 Task */
  command
    .command("drop")
    .description(t("task.help.drop"))
    .argument("<task>", t("task.help.taskId"))
    .requiredOption("-m, --message <reason>", t("task.help.reason"))
    .action(async (id: string, options: { message: string }) => {
      using project = openProject(home);
      const { move, released } = dropTask(project, id, options.message);
      const out = [taskMoved(move), hint(t("task.withdrawCode")), ...releasedLines(released)];
      await page(out.join("\n"));
    });

  /** 删除一个待开始的 Task */
  command
    .command("rm")
    .description(t("task.help.remove"))
    .argument("<task>", t("task.help.removeTaskId"))
    .action(async (id: string) => {
      using project = openProject(home);
      const { id: removed, released } = removeTask(project, id);
      const out = [success(t("task.removed", { id: removed })), ...releasedLines(released)];
      await page(out.join("\n"));
    });

  /** 给 Task 加依赖 */
  command
    .command("block")
    .description(t("task.help.block"))
    .argument("<task>", t("task.help.taskId"))
    .requiredOption("--by <id>", t("task.help.blocker"))
    .action(async (id: string, options: { by: string }) => {
      using project = openProject(home);
      const r = blockTask(project, id, options.by);
      await page(blockedLine("Task", r.id, r.by));
    });

  /** 删依赖 */
  command
    .command("unblock")
    .description(t("task.help.unblock"))
    .argument("<task>", t("task.help.taskId"))
    .requiredOption("--by <id>", t("task.help.blocker"))
    .action(async (id: string, options: { by: string }) => {
      using project = openProject(home);
      const r = unblockTask(project, id, options.by);
      await page(unblockedLine("Task", r.id, r.by));
    });

  /** 给 Task 加关联 */
  command
    .command("link")
    .description(t("task.help.link"))
    .argument("<task>", t("task.help.taskId"))
    .argument("<id>", t("task.help.id"))
    .action(async (id: string, target: string) => {
      using project = openProject(home);
      const r = linkTask(project, id, target);
      await page(linkedLine("Task", r.id, r.target));
    });

  /** 删关联 */
  command
    .command("unlink")
    .description(t("task.help.unlink"))
    .argument("<task>", t("task.help.taskId"))
    .argument("<id>", t("task.help.id"))
    .action(async (id: string, target: string) => {
      using project = openProject(home);
      const r = unlinkTask(project, id, target);
      await page(unlinkedLine("Task", r.id, r.target));
    });

  /** 修改 Task 的标题和描述 */
  command
    .command("set")
    .description(t("task.help.set"))
    .argument("<task>", t("task.help.taskId"))
    .option("-n, --name <title>", t("task.help.newTitle"))
    .option("-d, --desc <description>", t("task.help.newDescription"))
    .action(async (id: string, options: { name?: string; desc?: string }) => {
      if (options.name === undefined && options.desc === undefined) {
        throw new Error(t("task.setNeedsChange"));
      }
      if (options.name?.trim() === "") throw new Error(t("task.emptyTitle"));
      using project = openProject(home);
      const change = { title: options.name, description: options.desc };
      const r = setTask(project, id, change);
      await page(updatedLine(t("task.subject", { id: r.id }), change, r.task));
    });

  /** 管理 Task 的 materials 和验证方式 */
  addMaterialCommands(command, home, {
    name: "material",
    description: t("task.help.materials"),
    owner: "<task>",
    ownerDescription: t("task.help.taskId"),
    list: listTaskMaterials,
    change: changeTaskMaterials,
    addHint: (id) => `task material add ${id}`,
  });

  addItemCommands(command, home, {
    name: "verification",
    description: t("task.help.verification"),
    owner: "<task>",
    ownerDescription: t("task.help.taskId"),
    list: listTaskVerification,
    change: changeTaskVerification,
    addHint: (id) => `task verification add ${id}`,
  });

  /** 把文件或标准输入整份写成 Task 的实施文档 */
  command
    .command("impl")
    .description(t("task.help.impl"))
    .argument("<task>", t("task.help.taskId"))
    .argument("<file>", t("task.help.implFile"))
    .action(async (id: string, file: string) => {
      // 先读输入、后查 Task: 文件不存在而且 Task 已结束时, 先报文件不存在
      const text = readInput(file);
      using project = openProject(home);
      const r = writeTaskImplementation(project, id, text);
      await page(
        [success(t("task.implementationWritten", { id: r.id })), `  ${r.path}`].join("\n"),
      );
    });

  /** 把文件或标准输入写成 Task 新的一轮核对记录 */
  command
    .command("check")
    .description(t("task.help.check"))
    .argument("<task>", t("task.help.taskId"))
    .argument("<file>", t("task.help.checkFile"))
    .action(async (id: string, file: string) => {
      // 先读输入、后查 Task, 同 task impl
      const text = readInput(file);
      using project = openProject(home);
      const r = addCheckRecord(project, "task", id, text);
      await page([success(t("task.checkRecordWritten", { id: r.id })), `  ${r.path}`].join("\n"));
    });

  /** 开看板编辑 task.json 的全部字段 */
  command
    .command("edit")
    .description(t("task.help.edit"))
    .argument("<task>", t("task.help.taskId"))
    .action(async (id: string) => {
      if (!isInteractive()) throw new Error(t("task.editNeedsTerminal"));
      using project = openProject(home);
      const target = prepareEditTask(project, id);
      const { askTaskEdit } = await import("../render/views/task.tsx");
      const task = await askTaskEdit(target);
      if (task === null) return;
      console.log(savedLine(commitEditTask(project, target.id, task)));
    });

  return command;
}
