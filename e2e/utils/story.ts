import type { CardState } from "../../src/domain/card.ts";
import type { Cairn } from "./cairn.ts";

// 用命令行造一张走到某一步的 Story, 不是要测的那几步不在网页上点

/** 列出能造到的状态, 照先后排 */
const STATES = [
  "inbox",
  "pool",
  "refining",
  "ready",
  "discussing",
  "developing",
  "validating",
  "done",
] as const satisfies readonly CardState[];

/** 描述造好的卡片; 技术讨论起才有 Task */
export type Story = { card: string; task: string };

/** 取出命令打出的编号 */
function idIn(output: string, kind: "C" | "T"): string {
  const id = output.match(new RegExp(`\\b${kind}\\d+\\b`))?.[0];
  if (id === undefined) throw new Error(`No ${kind} ID in: ${output}`);
  return id;
}

/** 造一张走到 state 的 Story, 进了版本的带一个 Task: 开发中时待开始, 确认中起已完成; 造到技术讨论及以后要给 version */
export async function addStory(
  { run }: Cairn,
  {
    title,
    state,
    version = "",
  }: { title: string; state: (typeof STATES)[number]; version?: string },
): Promise<Story> {
  const reached = (each: (typeof STATES)[number]) => STATES.indexOf(state) >= STATES.indexOf(each);
  const card = idIn(await run(["box", "add", title, "-t", "story"]), "C");
  let task = "";
  if (reached("pool")) await run(["box", "accept", card]);
  if (reached("refining")) await run(["card", "refine", card]);
  if (reached("ready")) await run(["card", "ready", card]);
  if (reached("discussing")) {
    await run(["card", "pick", card, "-i", version]);
    task = idIn(await run(["task", "add", card, `${title} task`]), "T");
  }
  if (reached("developing")) await run(["card", "dev", card]);
  if (reached("validating")) {
    await finishTask({ run }, task);
    await run(["card", "validate", card]);
  }
  if (reached("done")) await run(["card", "done", card, "-m", "Accepted"]);
  return { card, task };
}

/** 把一个待开始的 Task 推到完成 */
export async function finishTask(cairn: Pick<Cairn, "run">, task: string): Promise<void> {
  await startVerifying(cairn, task);
  await cairn.run(["task", "done", task, "-m", "Verified"]);
}

/** 把一个待开始的 Task 推到验证中, 带上实施文档 */
export async function startVerifying({ run }: Pick<Cairn, "run">, task: string): Promise<void> {
  await run(["task", "start", task]);
  await run(["task", "impl", task, "-"], "# Implementation\n");
  await run(["task", "verify", task]);
}
