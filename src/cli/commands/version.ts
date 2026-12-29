import { Argument, Command, Option } from "commander";
import { ASSIGNEES, type Assignee } from "../../domain/assignee.ts";
import { parseVersionType } from "../../domain/version.ts";
import {
  addVersionGate,
  assignVersion,
  changeVersionCriteria,
  changeVersionMaterials,
  checkVersionGate,
  commitEditVersion,
  commitRelease,
  createNewVersion,
  deleteVersion,
  type GatesEdit,
  gatesToCheck,
  listVersionCriteria,
  listVersionGates,
  listVersionMaterials,
  listVersionSummaries,
  mergeVersion,
  moveVersionGate,
  nextVersionId,
  prepareEditVersion,
  prepareRelease,
  type ReleaseInput,
  type ReleaseRecord,
  releaseSummary,
  removeVersionGate,
  renameVersionGate,
  reviewView,
  setVersion,
  uncheckedGates,
  unverifyVersion,
  verifyVersion,
  versionDetail,
} from "../../services/versions.ts";
import { t } from "../../utils/i18n.ts";
import { openProject } from "../context.ts";
import {
  askGateCheck,
  askGoal,
  askStartNumber,
  askVersionType,
  confirmRelease,
  confirmUncheckedGates,
} from "../prompts/version.ts";
import { savedLine } from "../render/edit.ts";
import { success } from "../render/shared/badge.ts";
import {
  gatesEdited,
  renderCreatedVersion,
  renderReleased,
  renderVersionRecord,
  versionAssigned,
} from "../render/version.ts";
import {
  addCheckResultOptions,
  type CheckResultOptions,
  toAssignment,
} from "./shared/check-result.ts";
import { addItemCommands, addMaterialCommands, positiveInt } from "./shared/list-command.ts";
import { page } from "./shared/pager.ts";
import { isInteractive } from "./shared/tty.ts";

// version 命令: 管理版本

/** 把检查点序号转成正整数, 不是就抛错 */
function gateNo(value: string, shape: string): number {
  if (!/^[1-9]\d*$/.test(value)) throw new Error(t("version.gate.notPositive", { shape }));
  return Number(value);
}

/** 建出 version 命令 */
export function versionCommand(home: string): Command {
  const command = new Command("version");

  command.description(t("version.help.description"));

  /** 列出版本 */
  command
    .command("ls")
    .description(t("version.help.list"))
    .option("-a, --all", t("version.help.all"))
    .addOption(new Option("-r, --released", t("version.help.released")).conflicts("all"))
    .action(async (options: { all?: boolean; released?: boolean }) => {
      using ctx = openProject(home);
      const { renderVersionList } = await import("../render/views/version.tsx");
      const which = options.released ? "released" : options.all ? "all" : "unreleased";
      await page(renderVersionList(listVersionSummaries(ctx, which), process.stdout.columns));
    });

  /** 显示一个版本的详情 */
  command
    .command("show")
    .description(t("version.help.show"))
    .argument("<version>", t("version.help.versionId"))
    .action(async (ref: string) => {
      using ctx = openProject(home);
      const { renderVersionDetail } = await import("../render/views/version.tsx");
      await page(renderVersionDetail(versionDetail(ctx, ref), process.stdout.columns));
    });

  /** 新建一个版本 */
  command
    .command("new")
    .description(t("version.help.new"))
    .option("-t, --type <type>", t("version.help.type"))
    .option("-g, --goal <goal>", t("version.help.goal"))
    .option(
      "-c, --check <checkpoint>",
      t("version.help.checkpoint"),
      (value: string, previous: string[]) => [...previous, value],
      [],
    )
    .action(async (options: { type?: string; goal?: string; check: string[] }) => {
      if (!isInteractive()) throw new Error(t("version.newNeedsTerminal"));
      const given = options.type === undefined ? undefined : parseVersionType(options.type);
      using ctx = openProject(home);
      const type = given ?? (await askVersionType(null));
      const goal = options.goal ?? (await askGoal(nextVersionId(ctx)));
      const created = createNewVersion(ctx, type, goal, options.check);
      console.log(renderCreatedVersion(created.id, type, created.json));
    });

  /** 删除一个版本 */
  command
    .command("rm")
    .description(t("version.help.remove"))
    .argument("<version>", t("version.help.versionId"))
    .action(async (ref: string) => {
      using ctx = openProject(home);
      await page(success(t("version.removed", { number: deleteVersion(ctx, ref) })));
    });

  /** 把一个版本并进另一个版本 */
  command
    .command("merge")
    .description(t("version.help.merge"))
    .argument("<version>", t("version.help.versionId"))
    .requiredOption("--into <version>", t("version.help.into"))
    .action(async (ref: string, options: { into: string }) => {
      using ctx = openProject(home);
      const { renderMerged } = await import("../render/views/version.tsx");
      await page(renderMerged(mergeVersion(ctx, ref, options.into), process.stdout.columns));
    });

  /** 发布一个版本 */
  command
    .command("release")
    .description(t("version.help.release"))
    .argument("<version>", t("version.help.versionId"))
    .requiredOption("-m, --message <notes>", t("version.help.releaseMessage"))
    .option("--build <build>", t("version.help.releaseBuild"))
    .option("--tag <tag>", t("version.help.releaseTag"))
    .action(async (ref: string, options: Omit<ReleaseInput, "startNumber">) => {
      if (!isInteractive()) throw new Error(t("version.releaseNeedsTerminal"));
      using ctx = openProject(home);
      const { renderReleaseSummary, renderUncheckedGates } = await import(
        "../render/views/version.tsx"
      );
      const prep = prepareRelease(ctx, ref);

      const unchecked = uncheckedGates(ctx, prep.id);
      if (unchecked.length > 0) {
        console.log(renderUncheckedGates(unchecked, process.stdout.columns));
        await confirmUncheckedGates();
      }

      const startNumber = prep.first ? await askStartNumber(prep.number) : undefined;
      const summary = releaseSummary(ctx, { ...prep, number: startNumber ?? prep.number });
      console.log(renderReleaseSummary(summary, process.stdout.columns));
      await confirmRelease(prep.id, summary.number);

      const { number, path } = commitRelease(ctx, prep, { ...options, startNumber });
      console.log(renderReleased(prep.id, number, path, options));
    });

  /** 显示一个版本要达成什么 */
  command
    .command("review")
    .description(t("version.help.review"))
    .argument("<version>", t("version.help.versionId"))
    .action(async (ref: string) => {
      using ctx = openProject(home);
      const { renderReviewView } = await import("../render/views/version.tsx");
      await page(renderReviewView(reviewView(ctx, ref), process.stdout.columns));
    });

  /** 确认版本的目标已经达成 */
  command
    .command("verify")
    .description(t("version.help.verify"))
    .argument("<version>", t("version.help.versionId"))
    .action(async (ref: string) => {
      using ctx = openProject(home);
      const r = verifyVersion(ctx, ref);
      const line = r.changed
        ? t("version.verified", { number: r.id })
        : t("version.alreadyVerified", { number: r.id });
      await page(success(line));
    });

  /** 撤掉版本的确认 */
  command
    .command("unverify")
    .description(t("version.help.unverify"))
    .argument("<version>", t("version.help.versionId"))
    .action(async (ref: string) => {
      using ctx = openProject(home);
      await page(success(t("version.unverified", { number: unverifyVersion(ctx, ref) })));
    });

  /** 标记版本是谁在核 */
  addCheckResultOptions(
    command
      .command("reviewer")
      .description(t("version.help.reviewer"))
      .argument("<version>", t("version.help.versionId"))
      .addArgument(new Argument("<who>", t("version.help.who")).choices(ASSIGNEES)),
  ).action(async (ref: string, who: Assignee, options: CheckResultOptions) => {
    const assignment = toAssignment(who, options);
    using ctx = openProject(home);
    await page(versionAssigned(assignVersion(ctx, ref, assignment), assignment));
  });

  /** 修改版本的类型、目标、构建号或 git 标签 */
  command
    .command("set")
    .description(t("version.help.set"))
    .argument("<version>", t("version.help.versionId"))
    .option("-t, --type <type>", t("version.help.type"))
    .option("-g, --goal <goal>", t("version.help.newGoal"))
    .option("--build <build>", t("version.help.build"))
    .option("--tag <tag>", t("version.help.tag"))
    .action(async (ref: string, options: ReleaseRecord & { type?: string; goal?: string }) => {
      const { type, ...rest } = options;
      if (Object.values(options).every((v) => v === undefined)) {
        throw new Error(t("version.setNeedsChange"));
      }
      const change = type === undefined ? rest : { ...rest, type: parseVersionType(type) };
      using ctx = openProject(home);
      await page(renderVersionRecord(setVersion(ctx, ref, change)));
    });

  /** 管理版本的 materials */
  addMaterialCommands(command, home, {
    name: "material",
    description: t("version.help.materials"),
    owner: "<version>",
    ownerDescription: t("version.help.versionId"),
    list: listVersionMaterials,
    change: changeVersionMaterials,
    addHint: (label) => `version material add ${label}`,
  });

  /** 管理版本的怎样算达成 */
  addItemCommands(command, home, {
    name: "criteria",
    description: t("version.help.criteria"),
    owner: "<version>",
    ownerDescription: t("version.help.versionId"),
    list: listVersionCriteria,
    change: changeVersionCriteria,
    addHint: (label) => `version criteria add ${label}`,
  });

  /** 逐项勾选版本的检查点 */
  command
    .command("check")
    .description(t("version.help.check"))
    .argument("<version>", t("version.help.versionId"))
    .option("--all", t("version.help.checkAll"))
    .action(async (ref: string, options: { all?: boolean }) => {
      // 交互勾选: 答一项写一项; 取消时已答的都已写盘, 停下来打清单, 退出码 0
      if (!isInteractive()) throw new Error(t("version.checkNeedsTerminal"));
      const { renderGateList } = await import("../render/views/version.tsx");
      using ctx = openProject(home);
      const plan = gatesToCheck(ctx, ref, options.all === true);
      if (plan.questions.length === 0) {
        console.log(
          plan.gates.length === 0
            ? renderGateList(plan, process.stdout.columns)
            : t("version.allTicked"),
        );
        return;
      }
      let list: GatesEdit = plan;
      for (const q of plan.questions) {
        const check = await askGateCheck(q);
        if (check === null) break;
        list = checkVersionGate(ctx, plan.label, q.no, check);
      }
      console.log(renderGateList(list, process.stdout.columns));
    });

  /** 管理版本的检查点清单 */
  const gateCommand = command.command("gate").description(t("version.help.gate.description"));

  gateCommand
    .command("ls")
    .description(t("version.help.gate.list"))
    .argument("<version>", t("version.help.versionId"))
    .action(async (ref: string) => {
      using ctx = openProject(home);
      const { renderGateList } = await import("../render/views/version.tsx");
      await page(renderGateList(listVersionGates(ctx, ref), process.stdout.columns));
    });

  gateCommand
    .command("add")
    .description(t("version.help.gate.add"))
    .argument("<version>", t("version.help.versionId"))
    .argument("<checkpoint>", t("version.help.gate.name"))
    .option("--at <position>", t("version.help.gate.at"))
    .action(async (ref: string, name: string, options: { at?: string }) => {
      const at =
        options.at === undefined ? undefined : positiveInt("--at", options.at, "<position>");
      if (name.trim() === "")
        throw new Error(t("version.gate.nameEmptyIn", { shape: "add <version> <checkpoint>" }));
      using ctx = openProject(home);
      const { renderGateList } = await import("../render/views/version.tsx");
      const edit = addVersionGate(ctx, ref, name, at);
      const line = gatesEdited(
        edit.label,
        t("version.gate.added", { at: edit.at, item: edit.item }),
      );
      await page([line, renderGateList(edit, process.stdout.columns)].join("\n"));
    });

  gateCommand
    .command("modify")
    .description(t("version.help.gate.modify"))
    .argument("<version>", t("version.help.versionId"))
    .argument("<no>", t("version.help.gate.number"))
    .argument("<checkpoint>", t("version.help.gate.newName"))
    .action(async (ref: string, rawNo: string, name: string) => {
      const no = gateNo(rawNo, "modify <version> <no> <checkpoint>");
      if (name.trim() === "") {
        throw new Error(
          t("version.gate.nameEmptyIn", { shape: "modify <version> <no> <checkpoint>" }),
        );
      }
      using ctx = openProject(home);
      const { renderGateList } = await import("../render/views/version.tsx");
      const edit = renameVersionGate(ctx, ref, no, name);
      const line = gatesEdited(
        edit.label,
        t("version.gate.renamed", { number: edit.no, from: edit.from, to: edit.to }),
      );
      await page([line, renderGateList(edit, process.stdout.columns)].join("\n"));
    });

  gateCommand
    .command("rm")
    .description(t("version.help.gate.remove"))
    .argument("<version>", t("version.help.versionId"))
    .argument("<no>", t("version.help.gate.number"))
    .action(async (ref: string, rawNo: string) => {
      const no = gateNo(rawNo, "rm <version> <no>");
      using ctx = openProject(home);
      const { renderGateList } = await import("../render/views/version.tsx");
      const edit = removeVersionGate(ctx, ref, no);
      const line = gatesEdited(
        edit.label,
        t("version.gate.removed", { number: edit.no, item: edit.item }),
      );
      await page([line, renderGateList(edit, process.stdout.columns)].join("\n"));
    });

  gateCommand
    .command("mv")
    .description(t("version.help.gate.move"))
    .argument("<version>", t("version.help.versionId"))
    .argument("<no>", t("version.help.gate.number"))
    .option("--to <position>", t("version.help.gate.to"))
    .action(async (ref: string, rawNo: string, options: { to?: string }) => {
      if (options.to === undefined) {
        throw new Error(t("version.gate.moveNeedsTo"));
      }
      const no = gateNo(rawNo, "mv <version> <no> --to <position>");
      const to = positiveInt("--to", options.to, "<position>");
      using ctx = openProject(home);
      const { renderGateList } = await import("../render/views/version.tsx");
      const edit = moveVersionGate(ctx, ref, no, to);
      const line = gatesEdited(
        edit.label,
        t("version.gate.moved", { number: edit.no, to: edit.to }),
      );
      await page([line, renderGateList(edit, process.stdout.columns)].join("\n"));
    });

  /** 开看板编辑 version.json 的全部字段 */
  command
    .command("edit")
    .description(t("version.help.edit"))
    .argument("<version>", t("version.help.versionId"))
    .action(async (ref: string) => {
      if (!isInteractive()) throw new Error(t("version.editNeedsTerminal"));
      using ctx = openProject(home);
      const target = prepareEditVersion(ctx, ref);
      const { askVersionEdit } = await import("../render/views/version.tsx");
      const version = await askVersionEdit(target);
      if (version === null) return;
      console.log(savedLine(commitEditVersion(ctx, target.id, version)));
    });

  return command;
}
