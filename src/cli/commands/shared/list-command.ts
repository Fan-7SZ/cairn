import type { Command } from "commander";
import type { ItemChange, ItemList } from "../../../domain/items.ts";
import type { MaterialChange, MaterialList } from "../../../domain/materials.ts";
import type { Ctx } from "../../../services/context.ts";
import { t } from "../../../utils/i18n.ts";
import { openProject } from "../../context.ts";
import { page } from "./pager.ts";

// 注册列表命令的 ls、add、modify、rm、mv 子命令: 资料一套, 验收标准、验证方式、怎样算达成一套

/** 描述一条列表命令 */
type ListCommandConfig<List, Change> = {
  name: string;
  description: string;
  /** 对象参数的占位 */
  owner?: string;
  ownerDescription?: string;
  list(ctx: Ctx, owner: string): List;
  change(ctx: Ctx, owner: string, change: Change): List;
  /** 返回空列表提示里的命令 */
  addHint(owner: string): string;
};

/** 描述两种列表共用的改动 */
type SharedChange = { kind: "rm"; no: string } | { kind: "mv"; no: string; to: number };

/** 描述建子命令要用的东西 */
type ListGroup<Change> = {
  /** 建一个子命令 */
  sub(name: string, description: string): Command;
  /** 按 toChange 拼出子命令的 action */
  act<Options>(
    toChange: (args: string[], options: Options) => Change | undefined,
  ): (...raw: unknown[]) => Promise<void>;
};

/** 把命令行参数转成正整数, 不是就抛错 */
export function positiveInt(flag: string, value: string, placeholder: string): number {
  if (!/^[1-9]\d*$/.test(value)) {
    throw new Error(t("common.list.positiveInteger", { flag, placeholder }));
  }
  return Number(value);
}

/** 注册一条列表命令: ls、rm、mv 在这里, add、modify 由 addOwn 注册 */
function addListCommands<List extends { owner?: string }, Change>(
  parent: Command,
  home: string,
  config: ListCommandConfig<List, Change | SharedChange>,
  render: (list: List, addHint: string) => Promise<string>,
  addOwn: (group: ListGroup<Change | SharedChange>) => void,
): void {
  const { owner } = config;
  const group = parent.command(config.name).description(config.description);

  const { sub, act }: ListGroup<Change | SharedChange> = {
    sub(name, description) {
      const command = group.command(name).description(description);
      return owner === undefined ? command : command.argument(owner, config.ownerDescription);
    },
    act:
      <Options>(
        toChange: (args: string[], options: Options) => Change | SharedChange | undefined,
      ) =>
      async (...raw) => {
        const command = raw.at(-1) as Command;
        const [ownerArg, ...args]: string[] =
          owner === undefined ? ["", ...command.processedArgs] : command.processedArgs;
        const change = toChange(args, command.opts() as Options);
        using ctx = openProject(home);
        const result =
          change === undefined ? config.list(ctx, ownerArg) : config.change(ctx, ownerArg, change);
        await page(await render(result, config.addHint(result.owner ?? ownerArg)));
      },
  };

  sub("ls", t("common.list.help.list")).action(act(() => undefined));

  addOwn({ sub, act });

  sub("rm", t("common.list.help.remove"))
    .argument("<no>", t("common.list.help.itemNumber"))
    .action(act(([no]) => ({ kind: "rm", no })));

  sub("mv", t("common.list.help.move"))
    .argument("<no>", t("common.list.help.itemNumber"))
    .option("--to <position>", t("common.list.help.position"))
    .action(
      act(([no], { to }: { to?: string }) => {
        if (to === undefined) {
          const shape = owner === undefined ? "<no>" : `${owner} <no>`;
          throw new Error(t("common.list.moveNeedsTo", { shape }));
        }
        return { kind: "mv", no, to: positiveInt("--to", to, "<position>") };
      }),
    );
}

// ---------- 资料 ----------

type MaterialOptions = { desc?: string; tag?: string };

/** 注册资料的列表命令 */
export function addMaterialCommands(
  parent: Command,
  home: string,
  config: ListCommandConfig<MaterialList, MaterialChange>,
): void {
  const render = async ({ items }: MaterialList, addHint: string) => {
    const { renderMaterials } = await import("../../render/views/items.tsx");
    return renderMaterials(items, addHint, process.stdout.columns);
  };

  addListCommands(parent, home, config, render, ({ sub, act }) => {
    sub("add", t("common.list.help.add"))
      .argument("<source>", t("common.material.help.source"))
      .option("-d, --desc <description>", t("common.material.help.description"))
      .option("--tag <tag>", t("common.list.help.tag"))
      .action(
        act(([source], { desc, tag }: MaterialOptions) => ({
          kind: "add",
          source,
          description: desc,
          tag,
        })),
      );

    sub("modify", t("common.material.help.modify"))
      .argument("<no>", t("common.list.help.itemNumber"))
      .argument("[source]", t("common.material.help.newSource"))
      .option("-d, --desc <description>", t("common.material.help.modifyDescription"))
      .option("--tag <tag>", t("common.list.help.modifyTag"))
      .action(
        act(([no, source], { desc, tag }: MaterialOptions) => {
          if (source === undefined && desc === undefined && tag === undefined) {
            throw new Error(t("common.material.modifyNeedsChange"));
          }
          return { kind: "modify", no, source, description: desc, tag };
        }),
      );
  });
}

// ---------- 验收标准、验证方式、怎样算达成 ----------

type ItemOptions = { tag?: string };

/** 把 modify 的参数拼成一次修改, 不能就抛错 */
function modifyChange(no: string, text: string | undefined, tag: string | undefined): ItemChange {
  if (text !== undefined) return { kind: "modify", no, text, tag };
  if (tag !== undefined) return { kind: "modify", no, tag };
  throw new Error(t("common.list.modifyNeedsChange"));
}

/** 注册验收标准、验证方式、怎样算达成的列表命令 */
export function addItemCommands(
  parent: Command,
  home: string,
  config: ListCommandConfig<ItemList, ItemChange>,
): void {
  const render = async ({ items }: ItemList, addHint: string) => {
    const { renderItems } = await import("../../render/views/items.tsx");
    return renderItems(items, addHint, process.stdout.columns);
  };

  addListCommands(parent, home, config, render, ({ sub, act }) => {
    sub("add", t("common.list.help.add"))
      .argument("<content>", t("common.list.help.content"))
      .option("--tag <tag>", t("common.list.help.tag"))
      .action(act(([text], { tag }: ItemOptions) => ({ kind: "add", text, tag })));

    sub("modify", t("common.list.help.modify"))
      .argument("<no>", t("common.list.help.itemNumber"))
      .argument("[content]", t("common.list.help.newContent"))
      .option("--tag <tag>", t("common.list.help.modifyTag"))
      .action(act(([no, text], { tag }: ItemOptions) => modifyChange(no, text, tag)));
  });
}
