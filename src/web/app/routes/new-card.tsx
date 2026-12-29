import { homedir } from "node:os";
import type { ActionFunctionArgs, LoaderFunctionArgs } from "react-router";
import { addCard, addCardInNewEpic } from "#core/services/cards.ts";
import { openProjectAt, type ProjectContext } from "#core/services/context.ts";
import { epicHeads, planEpic } from "#core/services/epics.ts";
import type { FilledCard } from "../components/card-dialogs.tsx";
import { withProject, withProjectRoot } from "../load.server.ts";
import { submitResult } from "../submit.server.ts";

/** 读出新建卡片的弹框里能选的分组 */
export function loader(args: LoaderFunctionArgs) {
  return withProject(args, ({ db }) => ({
    epics: epicHeads(db).map(({ id, name }) => ({ id, name })),
  }));
}

/** 返回填了的文字, 空着、只有空格的是 undefined */
function filled(text: string): string | undefined {
  return text.trim() === "" ? undefined : text;
}

/** 按弹框里填的新建卡片 */
function createFrom(project: ProjectContext, { epic, ...card }: FilledCard) {
  const input = {
    title: card.title,
    type: card.type ?? undefined,
    state: card.state,
    desc: filled(card.description),
    link: [],
    blockedBy: [],
  };
  switch (epic.kind) {
    case "none":
      return addCard(project, { ...input, epic: null });
    case "found":
      return addCard(project, { ...input, epic: planEpic(project.db, epic.id, false) });
    case "new":
      return addCardInNewEpic(project, input, {
        name: epic.name.trim(),
        desc: epic.description.trim() || undefined,
      });
  }
}

/** 新建一张卡片 */
export function action(args: ActionFunctionArgs) {
  return withProjectRoot(args, async (root) => {
    const card: FilledCard = await args.request.json();
    // 库打不开也当成结果: 弹框开在侧栏上, 抛出去会连侧栏一起换成错误页
    return submitResult(() => {
      using project = openProjectAt(root, homedir());
      return { kind: "done", value: createFrom(project, card) };
    }, root);
  });
}
