import type { Meta, StoryObj } from "@storybook/react-vite";
import type { ReactNode } from "react";
import { action } from "storybook/actions";
import { fireEvent, screen } from "storybook/test";
import type { Assignment } from "#core/domain/assignee.ts";
import type { CardState } from "#core/domain/card.ts";
import type { VersionState } from "#core/services/unchanged.ts";
import { t } from "#core/utils/i18n.ts";
import { Page } from "../ui/page.tsx";
import { PageHeader, PageHeaderBar, PageHeaderId } from "../ui/page-header.tsx";
import { VersionStateBadge } from "./state-badge.tsx";
import { VersionActions } from "./version-actions.tsx";

export default {
  title: "页面/版本的按钮",
  parameters: { layout: "fullscreen" },
} satisfies Meta;

/** 摆一个版本页头上的一行, 默认有两张结束了的卡片 */
function Header({
  state = "open",
  cards = ["done", "dropped"],
  assignment = null,
  hasOthers = true,
}: {
  state?: VersionState;
  cards?: CardState[];
  assignment?: Assignment | null;
  hasOthers?: boolean;
}) {
  return (
    <PageHeader>
      <PageHeaderBar>
        <PageHeaderId>V2</PageHeaderId>
        <VersionStateBadge state={state} />
        <VersionActions
          view={{ state, assignment, cards: cards.map((each) => ({ state: each })) }}
          hasOthers={hasOthers}
          onStep={action("onStep")}
          onCheck={action("onCheck")}
        />
      </PageHeaderBar>
    </PageHeader>
  );
}

function story(name: string, children: ReactNode): StoryObj {
  return { name, render: () => <Page>{children}</Page> };
}

/** 摆好以后点开 ⋯ 菜单 */
function menuStory(name: string, children: ReactNode): StoryObj {
  return {
    ...story(name, children),
    play: async ({ canvas }) => {
      fireEvent.click(canvas.getByRole("button", { name: t("web.list.more") }));
      await screen.findByRole("menu");
    },
  };
}

export const Cases = story(
  "每种情况：没有卡片，有卡片没结束，都结束了，已确认，已发布",
  <>
    <Header cards={[]} />
    <Header cards={["done", "developing"]} />
    <Header />
    <Header state="verified" />
    <Header state="released" />
  </>,
);

export const Checking = story(
  "按钮跟着核对走：没标过，agent、子 agent 在核，需要人工操作，没通过，通过",
  <>
    <Header />
    <Header assignment={{ assignee: "agent", result: null }} />
    <Header assignment={{ assignee: "subagent", result: null }} />
    <Header assignment={{ assignee: "user", result: null }} />
    <Header assignment={{ assignee: "user", result: "failed" }} />
    <Header assignment={{ assignee: "user", result: "passed" }} />
  </>,
);

export const SeveralOpen = story(
  "几张卡片没结束",
  <Header cards={["done", "developing", "discussing", "validating"]} />,
);

export const MenuNoCards = menuStory("菜单，没有卡片", <Header cards={[]} />);

export const MenuWithCards = menuStory("菜单，有卡片时删除点不了", <Header />);

export const MenuNoOthers = menuStory("菜单，合并到其他版本点不了", <Header hasOthers={false} />);
