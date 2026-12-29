import type { Meta, StoryObj } from "@storybook/react-vite";
import type { CardBrief } from "#core/services/briefs.ts";
import { StoryRouter } from "../ui/story.tsx";
import { CardSection } from "./card-section.tsx";

export default { title: "页面/版本里的卡片" } satisfies Meta;

const open: CardBrief[] = [
  { id: "C154", title: "网页共用部分", state: "developing", type: "story" },
  { id: "C157", title: "web UI：一个版本", state: "discussing", type: "story" },
];

const ended: CardBrief[] = [
  { id: "C143", title: "web UI 设计", state: "done", type: "spike" },
  {
    id: "C118",
    title:
      "设计系统补齐语义组件，业务视图不再用 Box 自己拼，标题很长放不下的时候在这一行里省略，右边的状态留在原来的位置，不会被挤出去",
    state: "done",
    type: "debt",
  },
  { id: "C110", title: "窄终端", state: "dropped", type: "bug" },
];

/** 摆一节 */
function Cards({ cards, canPick = true }: { cards: CardBrief[]; canPick?: boolean }) {
  return (
    <StoryRouter>
      <CardSection cards={cards} canPick={canPick} />
    </StoryRouter>
  );
}

export const Both: StoryObj = {
  name: "未结束和已结束",
  render: () => <Cards cards={[...open, ...ended]} />,
};

export const OnlyOpen: StoryObj = {
  name: "只有未结束",
  render: () => <Cards cards={open} />,
};

export const OnlyEnded: StoryObj = {
  name: "只有已结束",
  render: () => <Cards cards={ended} />,
};

export const None: StoryObj = {
  name: "暂无，能挑选",
  render: () => <Cards cards={[]} />,
};

export const NoneVerified: StoryObj = {
  name: "暂无，已确认、已发布",
  render: () => <Cards cards={[]} canPick={false} />,
};
