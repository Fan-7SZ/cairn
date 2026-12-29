import type { Meta, StoryObj } from "@storybook/react-vite";
import { action } from "storybook/actions";
import { screen } from "storybook/test";
import type { CardType } from "#core/domain/card.ts";
import { t } from "#core/utils/i18n.ts";
import { Page, PageColumns, PageDetail, PageList } from "../ui/page.tsx";
import { PageHeader, PageHeaderTitle } from "../ui/page-header.tsx";
import { StoryRouter } from "../ui/story.tsx";
import { type CurrentCard, InboxCard } from "./inbox-card.tsx";
import { EmptyInbox, type InboxGroup, InboxList } from "./inbox-list.tsx";

export default { title: "页面/收件箱", parameters: { layout: "fullscreen" } } satisfies Meta;

const groups: InboxGroup[] = [
  {
    epic: { id: "E1", name: "数据与规则核心" },
    cards: [
      { id: "C12", title: "导入时跳过重复的记录", type: "story" },
      {
        id: "C15",
        title:
          "从旧版本升级上来的项目，打开时先把缺的字段补齐，再把补了哪些写进升级记录，读不出来的单独列出来等人看",
        type: "debt",
      },
    ],
  },
  { epic: null, cards: [{ id: "C18", title: "导出的文件打不开", type: null }] },
];

/** 摆右边的一张 */
function currentCard(type: CardType | null): CurrentCard {
  return {
    id: type === null ? "C18" : "C12",
    type,
    title: type === null ? "导出的文件打不开" : "导入时跳过重复的记录",
    description: "同一份文件导入两次，记录会多出一倍。按编号认出已经有的，跳过它们。",
    materials: [],
    epic: type === null ? null : { id: "E1", name: "数据与规则核心" },
    epics: [{ id: "E1", name: "数据与规则核心" }],
    blockedBy: [],
    dependents: [],
    links: [{ kind: "card", id: "C3", title: "导入", state: "done" }],
    access: { can: "all" },
  };
}

/** 摆左右两栏, 右边是 card */
function Columns({ card }: { card: CurrentCard }) {
  return (
    <StoryRouter path={`/abcdef01/inbox/${card.id}`}>
      <PageColumns detailWidth={50} onDetailWidthChange={action("onDetailWidthChange")}>
        <PageList>
          <PageHeader>
            <PageHeaderTitle>{t("web.page.inbox")}</PageHeaderTitle>
          </PageHeader>
          <InboxList groups={groups} current={card.id} />
        </PageList>
        <PageDetail current={card.id}>
          <InboxCard card={card} onAccept={action("onAccept")} onRemove={action("onRemove")} />
        </PageDetail>
      </PageColumns>
    </StoryRouter>
  );
}

export const Typed: StoryObj = {
  name: "选中的有类型",
  render: () => <Columns card={currentCard("story")} />,
};

export const Untyped: StoryObj = {
  name: "选中的没有类型，还没选",
  render: () => <Columns card={currentCard(null)} />,
};

export const Chosen: StoryObj = {
  name: "选中的没有类型，选好了",
  render: () => <Columns card={currentCard(null)} />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("combobox"));
    // 标签页在后台时菜单出得慢, 多等一会儿
    const option = await screen.findByRole("option", { name: "Bug" }, { timeout: 10_000 });
    await userEvent.click(option);
  },
};

export const Empty: StoryObj = {
  name: "没有卡片",
  render: () => (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{t("web.page.inbox")}</PageHeaderTitle>
      </PageHeader>
      <EmptyInbox onNewCard={action("onNewCard")} />
    </Page>
  ),
};
