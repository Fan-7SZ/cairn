import pc from "picocolors";
import stringWidth from "string-width";
import { type InitResult, listPlaced, type Placed } from "../../services/init.ts";
import { t } from "../../utils/i18n.ts";
import { padDisplay } from "./shared/text.ts";

// init 结束时的输出

/** 列出每个状态词的颜色 */
const PLACED_COLOR: Record<Placed, (text: string) => string> = {
  create: pc.green,
  append: pc.green,
  skip: pc.yellow,
};

/** 返回状态词的显示名 */
function placedName(placed: Placed): string {
  switch (placed) {
    case "create":
      return t("init.placed.create");
    case "append":
      return t("init.placed.append");
    case "skip":
      return t("init.placed.skip");
  }
}

/** 拼出结果列表的一行, 状态词补齐到三个里最宽的那个 */
function placedLine(placed: Placed, path: string): string {
  const name = placedName(placed);
  const width = Math.max(
    stringWidth(placedName("create")),
    stringWidth(placedName("append")),
    stringWidth(placedName("skip")),
  );
  const padding = padDisplay(name, width).slice(name.length);
  return `${PLACED_COLOR[placed](name)}${padding}  ${path}`;
}

/** 拼出 init 的结果列表 */
export function renderInitResult(result: InitResult): string {
  return listPlaced(result)
    .map(({ placed, path }) => placedLine(placed, path))
    .join("\n");
}

/** 拼出 init 结束时的 Next 段 */
export function renderInitNext(withSync: boolean): string {
  const or = t("init.next.or");
  const rows: [prefix: string, command: string, note: string][] = [
    ["", "cairn project material add <source>", t("init.next.material")],
    ["", 'cairn box add "<title>"', t("init.next.box")],
    [or, "cairn project edit", t("init.next.edit")],
  ];
  if (withSync) {
    rows.push(["", "cairn skill sync", t("init.next.sync")]);
  }
  const width = Math.max(...rows.map(([prefix, command]) => stringWidth(prefix + command)));
  return [
    t("init.next.heading"),
    ...rows.map(([prefix, command, note]) => {
      const padding = padDisplay(prefix + command, width).slice(prefix.length + command.length);
      return `${prefix}${pc.bold(command)}${padding}   ${note}`;
    }),
  ].join("\n");
}
